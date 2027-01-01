import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  disregardPricePoint,
  excludeOffer,
  reinstatePricePoint,
  resetOffer,
} from "../../src/db/decisions";
import { updateSpec, updateThreshold } from "../../src/db/mutations";
import { pricePoints, products } from "../../src/db/schema";
import { toMinorUnits } from "../../src/lib/price/money";
import { serializeSpec, validateSpec } from "../../src/lib/spec";
import { loadProductDetail } from "../../src/lib/view/detail";
import { createTempDatabase, type TempDatabase } from "../db/helpers";

const tyreSpec = validateSpec({
  type: "category",
  title: "Winterreifen 205/55 R16",
  category: "Winterreifen",
  requiredAttributes: { size: "205/55 R16" },
  quantity: 4,
  priceThreshold: { scope: "total", amount: 480 },
  searchQueries: ["Winterreifen 205/55 R16 Continental"],
});

/** Every offer of a run carries the moment the run started. */
const LAST_RUN = new Date("2026-12-30T06:00:00").getTime();

let ctx: TempDatabase;
let productId: number;

beforeEach(() => {
  ctx = createTempDatabase();
  productId = ctx.db
    .insert(products)
    .values({
      title: tyreSpec.title,
      type: tyreSpec.type,
      specJson: serializeSpec(tyreSpec),
      thresholdAmount: toMinorUnits(480),
      thresholdScope: "total",
      createdAt: new Date(),
    })
    .returning()
    .get().id;
});
afterEach(() => {
  ctx.cleanup();
});

/** One accepted offer of the run that took place that many days before. */
function measure(
  daysAgo: number,
  merchant: string,
  amount: number,
  overrides: Partial<typeof pricePoints.$inferInsert> = {},
) {
  return ctx.db
    .insert(pricePoints)
    .values({
      productId,
      timestamp: new Date(LAST_RUN - daysAgo * 86_400_000),
      source: merchant,
      url: `https://example.test/${merchant}`,
      price: toMinorUnits(amount),
      rawTitle: "4x Continental TS860 205/55 R16",
      bundleCount: 4,
      ...overrides,
    })
    .returning()
    .get();
}

function lists() {
  const detail = loadProductDetail(ctx.db, productId);
  if (detail === null) throw new Error("product missing");
  return detail.measurements;
}

const merchantsOf = (list: { merchant: string }[]) =>
  list.map(({ merchant }) => merchant);

describe("the latest measurements", () => {
  it("are those of the last run that found something, the cheapest first", () => {
    measure(3, "Verschwunden", 430);
    measure(0, "Teuer", 512);
    measure(0, "Günstig", 459);

    expect(merchantsOf(lists().latest)).toEqual(["Günstig", "Teuer"]);
    expect(merchantsOf(lists().earlier)).toEqual(["Verschwunden"]);
  });

  it("are not repeated for each time an offer was measured", () => {
    measure(3, "Verschwunden", 498);
    measure(2, "Verschwunden", 498);
    measure(1, "Reifen24", 498);
    measure(0, "Reifen24", 498);

    expect(merchantsOf(lists().latest)).toEqual(["Reifen24"]);
    expect(merchantsOf(lists().earlier)).toEqual(["Verschwunden"]);
  });

  it("tell two merchants on the same product page apart", () => {
    const url = "https://example.test/produktseite";
    measure(0, "Reifen24", 498, { url });
    measure(0, "ReifenDirekt", 505, { url });

    expect(merchantsOf(lists().latest)).toEqual(["Reifen24", "ReifenDirekt"]);
  });
});

describe("a measurement", () => {
  it("has the currency it was published in", () => {
    measure(0, "Reifen24", 498, { currency: "CHF" });

    expect(lists().latest[0]?.price?.formatted).toContain("CHF");
  });

  it("says when its price covers another quantity", () => {
    measure(0, "Reifen24", 250, {
      rawTitle: "2x Continental TS860 205/55 R16",
      bundleCount: 2,
    });

    const [pair] = lists().latest;
    expect(pair).toMatchObject({ state: "counts", quantityMismatch: true });
    expect(pair?.price?.unitLabel).toContain("2 Stück");
  });

  it("says why it could not be read, where an earlier version kept it", () => {
    measure(0, "Reifen24", 129, {
      bundleCount: null,
      unresolvedReason: "absent-marker",
    });

    expect(lists().latest).toMatchObject([
      { state: "unreadable", price: null, unreadable: expect.any(String) },
    ]);
  });

  it("is not listed while a rule turns its offer away", () => {
    // It stands among the offers then, with the reason.
    measure(1, "Reifen24", 510);
    measure(0, "Reifen24", 498);
    measure(0, "ReifenDirekt", 505, {
      rawTitle: "4x Michelin Alpin 6 205/55 R16",
    });
    const exclude = (mustExclude: string[]) =>
      updateSpec(ctx.db, productId, ({ matchRules }) => ({
        matchRules: { ...matchRules, mustExclude },
      }));

    expect(exclude(["Continental"])).toEqual({ ok: true });
    expect(merchantsOf(lists().latest)).toEqual(["ReifenDirekt"]);
    expect(lists().earlier).toEqual([]);

    exclude([]);
    expect(merchantsOf(lists().latest)).toEqual(["Reifen24", "ReifenDirekt"]);
  });
});

describe("a measurement that can be wrong must be reachable", () => {
  it("lists the two the chart is stretched between, however old", () => {
    // The chart and „Tiefstpreis“ remember an extreme forever. Listing only
    // the newest measurement per offer left the user looking at a figure with
    // nothing to correct it by.
    const tooLow = measure(20, "Reifen24", 120);
    const tooHigh = measure(12, "Reifen24", 1980);
    measure(1, "Reifen24", 505);
    measure(0, "Reifen24", 498);

    const { earlier } = lists();

    expect(
      earlier.map(({ pricePointId, figures }) => [pricePointId, figures]),
    ).toEqual([
      [tooHigh.id, ["Höchster Punkt im Verlauf"]],
      [tooLow.id, ["Tiefstpreis"]],
    ]);
  });

  it("does not dig one out where the price of today is as low", () => {
    measure(9, "Reifen24", 498);
    measure(5, "Reifen24", 498);
    measure(0, "Reifen24", 498);

    expect(lists().latest[0]?.figures).toEqual(["Bester Preis", "Tiefstpreis"]);
    expect(lists().earlier).toEqual([]);
  });

  it("then lists the next lowest one", () => {
    const first = measure(20, "Reifen24", 120);
    const second = measure(19, "Reifen24", 130);
    measure(0, "Reifen24", 498);

    disregardPricePoint(ctx.db, productId, first.id, "wrong-product");

    const lowest = lists().earlier.find(({ figures }) =>
      figures.includes("Tiefstpreis"),
    );
    expect(lowest?.pricePointId).toBe(second.id);
  });

  it("keeps every withdrawn one, with nothing that reads as a price", () => {
    const old = measure(9, "Reifen24", 120);
    const recent = measure(0, "Reifen24", 130);
    measure(0, "ReifenDirekt", 505);
    disregardPricePoint(ctx.db, productId, old.id, "wrong-quantity");
    disregardPricePoint(ctx.db, productId, recent.id, "implausible-price");

    const { latest, earlier } = lists();

    // Still beside the others of its own run, but behind those that count.
    expect(merchantsOf(latest)).toEqual(["ReifenDirekt", "Reifen24"]);
    expect(latest[1]).toMatchObject({
      pricePointId: recent.id,
      state: "withdrawn",
      price: null,
      figures: [],
      disregarded: { reason: "Preis nicht plausibel" },
    });
    expect(earlier).toEqual([
      expect.objectContaining({
        pricePointId: old.id,
        price: null,
        disregarded: expect.objectContaining({
          reason: "Falsche Menge oder Einheit",
        }),
      }),
    ]);
  });

  it("is still there when nothing counts any more", () => {
    const only = measure(5, "Reifen24", 120);
    disregardPricePoint(ctx.db, productId, only.id, "wrong-product");

    expect(lists().latest.map(({ pricePointId }) => pricePointId)).toEqual([
      only.id,
    ]);
  });
});

describe("an excluded offer", () => {
  it("is one entry, however often it was measured", () => {
    measure(3, "Gebraucht", 210);
    measure(2, "Gebraucht", 205);
    const newest = measure(1, "Gebraucht", 199);
    measure(0, "Reifen24", 498);
    excludeOffer(ctx.db, productId, { pricePointId: newest.id });

    expect(lists().earlier).toEqual([
      expect.objectContaining({
        pricePointId: newest.id,
        price: null,
        consequence: null,
        exclusion: null,
        disregarded: expect.objectContaining({
          reason: "Angebot ausgeschlossen",
          excluded: true,
        }),
      }),
    ]);
  });

  it("stays where it was when it was excluded", () => {
    measure(1, "Gebraucht", 205);
    const newest = measure(0, "Gebraucht", 199);
    measure(0, "Reifen24", 498);
    excludeOffer(ctx.db, productId, { pricePointId: newest.id });

    expect(merchantsOf(lists().latest)).toEqual(["Reifen24", "Gebraucht"]);
    expect(lists().earlier).toEqual([]);
  });

  it("is told apart from a single withdrawn measurement", () => {
    const point = measure(0, "Reifen24", 498);
    disregardPricePoint(ctx.db, productId, point.id, "wrong-product");

    expect(lists().latest[0]?.disregarded?.excluded).toBe(false);
  });

  it("is known by merchant and title where it has no address", () => {
    const [url, rawTitle] = [null, "4x Michelin Alpin 6 205/55 R16"];
    measure(1, "Ohne Link", 498, { url });
    const newest = measure(0, "Ohne Link", 495, { url });
    measure(0, "Ohne Link", 505, { url, rawTitle });

    excludeOffer(ctx.db, productId, { pricePointId: newest.id });

    expect(lists().latest).toMatchObject([
      { publishedTitle: rawTitle, state: "counts" },
      { pricePointId: newest.id, state: "withdrawn" },
    ]);
    expect(lists().earlier).toEqual([]);
  });
});

describe("what a withdrawal would move", () => {
  it("covers every measurement when the whole offer goes", () => {
    measure(2, "Gebraucht", 199);
    measure(1, "Gebraucht", 199);
    measure(0, "Gebraucht", 199);
    measure(0, "Reifen24", 498);

    const [used] = lists().latest;

    // The lowest price is held up by the two days before.
    expect(used?.consequence).toBe(
      "Verwerfen ändert: Bester Preis, Abstand zum Ziel, Preisverlauf.",
    );
    expect(used?.exclusion).toBe(
      "Ausschließen ändert: Bester Preis, Abstand zum Ziel, Tiefstpreis, Preisverlauf, Händler.",
    );
  });

  it("is named before it happens", () => {
    measure(1, "Alt", 505);
    measure(0, "Günstig", 459);
    measure(0, "Teuer", 512);
    measure(0, "Günstig", 520, { url: "https://example.test/zweites" });

    const [cheapest, dearer, second] = lists().latest;

    expect(cheapest?.figures).toEqual(["Bester Preis", "Tiefstpreis"]);
    expect(cheapest?.consequence).toBe(
      "Verwerfen ändert: Bester Preis, Abstand zum Ziel, Tiefstpreis, Preisverlauf.",
    );
    expect(dearer?.consequence).toBe("Verwerfen ändert: Händler.");
    // The merchant still has the cheaper offer.
    expect(second?.consequence).toBe(
      "Verwerfen ändert weder Kennzahlen noch Preisverlauf.",
    );
    expect(lists().earlier[0]?.consequence).toBe(
      "Verwerfen ändert: Preisverlauf, Händler.",
    );
  });

  it("promises no change where another offer costs the same", () => {
    measure(0, "Reifen24", 498);
    measure(0, "ReifenDirekt", 498);

    expect(lists().latest.map(({ consequence }) => consequence)).toEqual([
      "Verwerfen ändert: Händler.",
      "Verwerfen ändert: Händler.",
    ]);
  });

  it("does not speak of a target the product does not have", () => {
    updateThreshold(ctx.db, productId, null);
    measure(0, "Reifen24", 498);

    expect(lists().latest[0]?.consequence).toBe(
      "Verwerfen ändert: Bester Preis, Tiefstpreis, Preisverlauf, Händler.",
    );
  });

  it.each([
    [
      "a measurement",
      (id: number) => disregardPricePoint(ctx.db, productId, id, "other"),
      (id: number) => reinstatePricePoint(ctx.db, productId, id),
    ],
    [
      "the whole offer",
      (pricePointId: number) =>
        excludeOffer(ctx.db, productId, { pricePointId }),
      (pricePointId: number) => resetOffer(ctx.db, productId, { pricePointId }),
    ],
  ])("is exactly what moves with %s", (_what, withdraw, takeBack) => {
    measure(1, "Alt", 505);
    const best = measure(0, "Günstig", 459);
    measure(0, "Teuer", 512);
    const figuresOf = () =>
      loadProductDetail(ctx.db, productId)?.keyFigures.map((figure) =>
        figure.kind === "price" ? figure.view?.formatted : figure.value,
      );
    const before = figuresOf();

    withdraw(best.id);
    const after = figuresOf();

    // Best price, delta, lowest price and merchant count; never the target.
    expect(before?.map((value, index) => value !== after?.[index])).toEqual([
      true,
      false,
      true,
      true,
      true,
    ]);

    takeBack(best.id);
    expect(figuresOf()).toEqual(before);
  });
});
