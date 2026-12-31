import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  disregardPricePoint,
  excludeOffer,
  readmitOffer,
  reinstatePricePoint,
  updateSpec,
  updateThreshold,
} from "../../src/db/mutations";
import { recordAnswer } from "../../src/db/queries";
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

function offers() {
  const detail = loadProductDetail(ctx.db, productId);
  if (detail === null) throw new Error("product missing");
  return detail.offers;
}

const merchantsOf = (list: { merchant: string }[]) =>
  list.map((offer) => offer.merchant);

describe("what counts as current", () => {
  it("is what the latest measurement found, the cheapest first", () => {
    measure(3, "Verschwunden", 430);
    measure(0, "Teuer", 512);
    measure(0, "Günstig", 459);

    expect(merchantsOf(offers().current)).toEqual(["Günstig", "Teuer"]);
    // An offer nobody has seen for three days is not one to go and buy.
    expect(merchantsOf(offers().earlier)).toEqual(["Verschwunden"]);
  });

  it("does not list an offer again for each time it was measured", () => {
    measure(3, "Verschwunden", 498);
    measure(2, "Verschwunden", 498);
    measure(1, "Reifen24", 498);
    measure(0, "Reifen24", 498);

    expect(merchantsOf(offers().current)).toEqual(["Reifen24"]);
    expect(merchantsOf(offers().earlier)).toEqual(["Verschwunden"]);
  });

  it("tells two merchants on the same product page apart", () => {
    const url = "https://example.test/produktseite";
    measure(0, "Reifen24", 498, { url });
    measure(0, "ReifenDirekt", 505, { url });

    expect(merchantsOf(offers().current)).toEqual(["Reifen24", "ReifenDirekt"]);
  });
});

describe("the state of an offer", () => {
  it("claims no review where none is open", () => {
    // An offer without an address never has a decision on record, and an edit
    // to the specification clears every one there is. Both used to show the
    // offer as „In Review“, with an empty queue behind it.
    measure(0, "Ohne Link", 498, { url: null });
    measure(0, "Mit Link", 505);
    updateSpec(ctx.db, productId, { condition: "any" });

    expect(offers().current.map((offer) => offer.matchState)).toEqual([
      "verified",
      "verified",
    ]);
  });

  it("has the currency it was published in", () => {
    measure(0, "Reifen24", 498, { currency: "CHF" });

    expect(offers().current[0]?.price?.formatted).toContain("CHF");
  });

  it("says when the user turned the offer down", () => {
    const point = measure(0, "Reifen24", 498, {
      url: "https://www.google.de/search?q=Reifen&prds=headlineOfferDocid:7",
    });
    recordAnswer(ctx.db, {
      productId,
      url: point.url!,
      source: "Reifen24",
      lastSeen: new Date(),
      decision: "rejected",
      bundleCount: null,
    });

    expect(offers().current[0]?.matchState).toBe("rejected");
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

    const { earlier } = offers();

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

    expect(offers().current[0]?.figures).toEqual([
      "Bester Preis",
      "Tiefstpreis",
    ]);
    expect(offers().earlier).toEqual([]);
  });

  it("then lists the next lowest one", () => {
    const first = measure(20, "Reifen24", 120);
    const second = measure(19, "Reifen24", 130);
    measure(0, "Reifen24", 498);

    disregardPricePoint(ctx.db, productId, first.id, "wrong-product");

    const lowest = offers().earlier.find((offer) =>
      offer.figures.includes("Tiefstpreis"),
    );
    expect(lowest?.pricePointId).toBe(second.id);
  });

  it("keeps every withdrawn one, with nothing that reads as a price", () => {
    const old = measure(9, "Reifen24", 120);
    const recent = measure(0, "Reifen24", 130);
    measure(0, "ReifenDirekt", 505);
    disregardPricePoint(ctx.db, productId, old.id, "wrong-quantity");
    disregardPricePoint(ctx.db, productId, recent.id, "implausible-price");

    const { current, earlier } = offers();

    // Still beside the offers of its own run, but behind those that count.
    expect(merchantsOf(current)).toEqual(["ReifenDirekt", "Reifen24"]);
    expect(current[1]).toMatchObject({
      pricePointId: recent.id,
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

  it("still shows something when nothing counts any more", () => {
    const only = measure(5, "Reifen24", 120);
    disregardPricePoint(ctx.db, productId, only.id, "wrong-product");

    expect(offers().current.map((offer) => offer.pricePointId)).toEqual([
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
    excludeOffer(ctx.db, productId, newest.id);

    expect(offers().earlier).toEqual([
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
    excludeOffer(ctx.db, productId, newest.id);

    expect(merchantsOf(offers().current)).toEqual(["Reifen24", "Gebraucht"]);
    expect(offers().earlier).toEqual([]);
  });

  it("is told apart from a single withdrawn measurement", () => {
    const point = measure(0, "Reifen24", 498);
    disregardPricePoint(ctx.db, productId, point.id, "wrong-product");

    expect(offers().current[0]?.disregarded?.excluded).toBe(false);
  });

  it("cannot be one without an address", () => {
    measure(0, "Ohne Link", 498, { url: null });

    const [offer] = offers().current;
    expect(offer?.consequence).not.toBeNull();
    expect(offer?.exclusion).toBeNull();
  });
});

describe("what a withdrawal would move", () => {
  it("covers every measurement when the whole offer goes", () => {
    measure(2, "Gebraucht", 199);
    measure(1, "Gebraucht", 199);
    measure(0, "Gebraucht", 199);
    measure(0, "Reifen24", 498);

    const [used] = offers().current;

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

    const [cheapest, dearer, second] = offers().current;

    expect(cheapest?.figures).toEqual(["Bester Preis", "Tiefstpreis"]);
    expect(cheapest?.consequence).toBe(
      "Verwerfen ändert: Bester Preis, Abstand zum Ziel, Tiefstpreis, Preisverlauf.",
    );
    expect(dearer?.consequence).toBe("Verwerfen ändert: Händler.");
    // The merchant still has the cheaper offer.
    expect(second?.consequence).toBe(
      "Verwerfen ändert weder Kennzahlen noch Preisverlauf.",
    );
    expect(offers().earlier[0]?.consequence).toBe(
      "Verwerfen ändert: Preisverlauf, Händler.",
    );
  });

  it("promises no change where another offer costs the same", () => {
    measure(0, "Reifen24", 498);
    measure(0, "ReifenDirekt", 498);

    expect(offers().current.map((offer) => offer.consequence)).toEqual([
      "Verwerfen ändert: Händler.",
      "Verwerfen ändert: Händler.",
    ]);
  });

  it("does not speak of a target the product does not have", () => {
    updateThreshold(ctx.db, productId, null);
    measure(0, "Reifen24", 498);

    expect(offers().current[0]?.consequence).toBe(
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
      (id: number) => excludeOffer(ctx.db, productId, id),
      (id: number) => readmitOffer(ctx.db, productId, id),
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
