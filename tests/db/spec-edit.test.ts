/** Editing a product applies to what has been found already, at once. */
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { writeSetting } from "../../src/db/settings";
import { acceptOffer, excludeOffer } from "../../src/db/decisions";
import { selectOpenJob } from "../../src/db/jobs";
import { updateSpec, updateThreshold } from "../../src/db/mutations";
import { selectOffers } from "../../src/db/offers";
import { selectPriceHistory } from "../../src/db/queries";
import { products, reviewItems } from "../../src/db/schema";
import { toMinorUnits } from "../../src/lib/price/money";
import {
  parseSpec,
  serializeSpec,
  validateSpec,
  type SpecPatch,
} from "../../src/lib/spec";
import { aReading, euroOffer, find, onRecord, track } from "../helpers/finds";
import { createTempDatabase, type TempDatabase } from "./helpers";

const tyres = validateSpec({
  type: "category",
  title: "Winterreifen",
  category: "Winterreifen",
  quantity: 4,
  priceThreshold: { scope: "total", amount: 480 },
  searchQueries: ["Winterreifen 205/55 R16"],
  matchRules: { mustInclude: ["Winterreifen"] },
});

const SEEN = new Date("2027-01-04T06:00:00Z");

const pirelli = euroOffer(
  "Pirelli Sottozero 3 205/55 R16 91H Winterreifen 4er Satz",
  412,
);
const other = euroOffer(
  "Continental TS870 225/45 R17 Winterreifen 4er Satz",
  612,
);

let ctx: TempDatabase;

beforeEach(() => {
  ctx = createTempDatabase();
});
afterEach(() => {
  ctx.cleanup();
});

/** A product with these two offers found, and measured where they fit. */
function trackWithOffers(spec = tyres): number {
  const id = track(ctx.db, spec);
  find(ctx.db, id, [pirelli, other], SEEN);
  return id;
}

const row = (id: number) =>
  ctx.db.select().from(products).where(eq(products.id, id)).get()!;
const storedSpec = (id: number) => parseSpec(row(id).specJson);
const prices = (id: number) =>
  selectPriceHistory(ctx.db, id).map(({ price }) => price / 100);
const questions = () => ctx.db.select().from(reviewItems).all();

const edit = (id: number, patch: SpecPatch) => {
  const result = updateSpec(ctx.db, id, patch);
  if (!result.ok) throw new Error(result.message);
};

// ---------------------------------------------------------------------------

describe("a changed rule", () => {
  it("applies to today's offers and to the history, without a search", () => {
    const id = trackWithOffers();
    expect(prices(id)).toEqual([412, 612]);

    edit(id, { requiredAttributes: { size: "205/55 R16" } });

    expect(prices(id)).toEqual([412]);
    expect(onRecord(ctx.db, id, other.rawTitle)).toMatchObject({
      verdict: "rejected",
      reason: "Größe ist nicht 205/55 R16",
    });
  });

  it("brings everything back when it is taken back", () => {
    const id = trackWithOffers();
    const before = selectOffers(ctx.db, id);

    edit(id, { requiredAttributes: { size: "205/55 R16" } });
    edit(id, { requiredAttributes: {} });

    expect(prices(id)).toEqual([412, 612]);
    expect(selectOffers(ctx.db, id)).toEqual(before);
  });

  it("measures what it lets in from the day it was seen", () => {
    const id = trackWithOffers(
      validateSpec({ ...tyres, requiredAttributes: { size: "225/45 R17" } }),
    );
    expect(prices(id)).toEqual([612]);

    edit(id, { requiredAttributes: {} });

    expect(selectPriceHistory(ctx.db, id)).toMatchObject([
      { price: 61200, timestamp: SEEN },
      { price: 41200, timestamp: SEEN },
    ]);
  });

  it("reaches the prices of a target, and leaves the figures alone", () => {
    // A lower target must not empty the page: an expensive offer is honest
    // about being one.
    const id = trackWithOffers();
    updateThreshold(ctx.db, id, { scope: "total", amount: 99 });
    expect(prices(id)).toEqual([412, 612]);

    // Below 15 % of the target a price is not believed.
    updateThreshold(ctx.db, id, { scope: "total", amount: 3000 });
    expect(prices(id)).toEqual([612]);
  });
});

describe("what the user has said about single offers", () => {
  it("stays, whatever is edited", () => {
    const id = trackWithOffers();
    excludeOffer(ctx.db, id, {
      offerId: onRecord(ctx.db, id, pirelli.rawTitle).id,
    });

    edit(id, { condition: "any", requiredAttributes: { season: "winter" } });

    expect(prices(id)).toEqual([612]);
  });

  it("does not silence a rule that asks for something new", () => {
    const id = trackWithOffers(
      validateSpec({
        ...tyres,
        matchRules: { mustInclude: ["Winterreifen"], mustExclude: ["Pirelli"] },
      }),
    );
    acceptOffer(ctx.db, id, onRecord(ctx.db, id, pirelli.rawTitle).id);
    expect(prices(id)).toEqual([612, 412]);

    edit(id, { requiredAttributes: { size: "225/45 R17" } });
    expect(prices(id)).toEqual([612]);
  });
});

describe("open questions", () => {
  const vague = validateSpec({ ...tyres, matchRules: {} });

  it("disappear once the product says enough to decide", () => {
    const id = trackWithOffers(vague);
    expect(questions().map(({ reasonRule }) => reasonRule)).toEqual([
      "not-discriminating",
      "not-discriminating",
    ]);

    edit(id, { requiredAttributes: { size: "205/55 R16" } });

    expect(questions()).toEqual([]);
    expect(prices(id)).toEqual([412]);
  });

  it("stay the same ones while nothing decides them", () => {
    const id = trackWithOffers(vague);
    const before = questions();

    edit(id, { quantity: 2 });

    expect(questions()).toEqual(before);
  });

  it("change their wording with what is asked for", () => {
    const listing = euroOffer("Continental Winterreifen 4er Satz", 399);
    const id = track(
      ctx.db,
      validateSpec({ ...tyres, requiredAttributes: { size: "205/55 R16" } }),
    );
    find(ctx.db, id, [listing], SEEN);
    const [before] = questions();

    edit(id, { requiredAttributes: { size: "225/45 R17" } });

    expect(questions()).toMatchObject([
      { id: before!.id, question: expect.stringContaining("225/45 R17") },
    ]);
  });
});

describe("what the assistant has read", () => {
  const read = aReading({ fits: "no", reason: "Kein Runflat." });
  const on = {
    enabled: true,
    level: "thrifty",
    monthlyLimit: 2,
  } as const;

  beforeEach(() => {
    process.env["ANTHROPIC_API_KEY"] = "test-key";
  });
  afterEach(() => {
    delete process.env["ANTHROPIC_API_KEY"];
  });

  it("counts as long as it was read for this product", () => {
    const id = track(ctx.db, tyres);
    find(ctx.db, id, [[pirelli, read]], SEEN);
    expect(prices(id)).toEqual([]);

    // A word the rules check: nothing has to be read again.
    edit(id, {
      matchRules: { ...tyres.matchRules, mustExclude: ["Sommerreifen"] },
    });
    expect(prices(id)).toEqual([]);
    expect(selectOpenJob(ctx.db, { kind: "read", productId: id })).toBeNull();
  });

  it("is asked for again when the product is described differently", () => {
    writeSetting(ctx.db, "assistant", on);
    const id = track(ctx.db, tyres);
    find(ctx.db, id, [[pirelli, read]], SEEN);

    edit(id, { notes: "Runflat ist nicht nötig." });

    // Until then the rules decide alone.
    expect(prices(id)).toEqual([412]);
    expect(
      selectOpenJob(ctx.db, { kind: "read", productId: id }),
    ).not.toBeNull();
  });

  it("is not asked for while the assistant is off", () => {
    const id = track(ctx.db, tyres);
    edit(id, { notes: "Runflat ist nicht nötig." });

    expect(selectOpenJob(ctx.db, { kind: "read", productId: id })).toBeNull();
  });
});

describe("a refused edit changes nothing at all", () => {
  it.each<[string, SpecPatch]>([
    [
      "requiredAttributes.farbe",
      { requiredAttributes: { farbe: "schwarz" }, condition: "any" },
    ],
    ["quantity", { quantity: 0 }],
  ])("%s", (field, patch) => {
    const id = trackWithOffers();
    const before = row(id);

    const result = updateSpec(ctx.db, id, patch);

    expect(result).toMatchObject({ ok: false, fieldPaths: [field] });
    expect(row(id)).toEqual(before);
    expect(prices(id)).toEqual([412, 612]);
  });

  it("reports a missing product rather than throwing", () => {
    expect(updateSpec(ctx.db, 9999, { condition: "any" }).ok).toBe(false);
  });

  it("does not repair a stored specification that has gone bad", () => {
    const id = track(ctx.db, tyres);
    ctx.db.update(products).set({ specJson: "{}" }).run();

    expect(updateSpec(ctx.db, id, { condition: "any" }).ok).toBe(false);
    expect(row(id).specJson).toBe("{}");
  });
});

describe("the lifted columns stay in step", () => {
  it.each<[string, SpecPatch, number | null, string | null]>([
    ["an edit beside the target", { condition: "any" }, 480, "total"],
    [
      "a new target",
      { priceThreshold: { scope: "per_unit", amount: 110 } },
      110,
      "per_unit",
    ],
    ["no target any more", { priceThreshold: null }, null, null],
  ])("after %s", (_name, patch, amount, scope) => {
    const id = track(ctx.db, tyres);
    edit(id, patch);

    expect(row(id)).toMatchObject({
      thresholdAmount: amount === null ? null : toMinorUnits(amount),
      thresholdScope: scope,
    });
    expect(storedSpec(id).priceThreshold?.amount).toBe(amount ?? undefined);
  });

  it("carry a new title onto the product", () => {
    // The list and the detail header read it there.
    const id = track(ctx.db, tyres);
    edit(id, { title: "Winterreifen 205/55 R16" });

    expect(row(id).title).toBe("Winterreifen 205/55 R16");
  });

  it("read an amount without a currency in the product's own", () => {
    const francs = validateSpec({
      ...tyres,
      priceThreshold: { scope: "total", amount: 480, currency: "CHF" },
    });
    const id = track(ctx.db, francs);
    updateThreshold(ctx.db, id, { scope: "total", amount: 400 });

    expect(storedSpec(id).priceThreshold?.currency).toBe("CHF");
    expect(row(id).currency).toBe("CHF");
  });
});

describe("a patch that depends on what is stored", () => {
  it("is given the stored specification", () => {
    const id = track(ctx.db, tyres);

    updateSpec(ctx.db, id, ({ quality }) => ({
      quality: { ...quality, priority: "quality" },
    }));

    expect(storedSpec(id)).toEqual({
      ...tyres,
      quality: { priority: "quality" },
    });
    expect(serializeSpec(storedSpec(id))).toBe(row(id).specJson);
  });
});
