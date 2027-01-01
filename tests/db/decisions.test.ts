/** What the user decides about single offers and whole models. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  acceptOffer,
  excludeOffer,
  resetOffer,
  setModelExcluded,
} from "../../src/db/decisions";
import { updateSpec } from "../../src/db/mutations";
import { selectPriceHistory } from "../../src/db/queries";
import { reviewItems } from "../../src/db/schema";
import { validateSpec } from "../../src/lib/spec";
import { aReading, euroOffer, find, onRecord, track } from "../helpers/finds";
import { createTempDatabase, type TempDatabase } from "./helpers";

const fridge = validateSpec({
  type: "category",
  title: "Kühlschrank 60 cm",
  category: "Kühlschrank",
  condition: "any",
  priceThreshold: { scope: "total", amount: 400 },
  searchQueries: ["Kühlschrank 60 cm"],
  matchRules: { mustInclude: ["Kühlschrank"], mustExclude: ["Camping"] },
});

const MONDAY = new Date("2027-01-04T06:00:00Z");
const TUESDAY = new Date("2027-01-05T06:00:00Z");

let ctx: TempDatabase;
let productId: number;

beforeEach(() => {
  ctx = createTempDatabase();
  productId = track(ctx.db, fridge);
});
afterEach(() => {
  ctx.cleanup();
});

const prices = (id = productId) =>
  selectPriceHistory(ctx.db, id).map(({ price }) => price / 100);
const recorded = (title: string) => onRecord(ctx.db, productId, title);

describe("„Das ist nicht mein Produkt“", () => {
  const cheap = euroOffer("Norda Kühlschrank KS 60", 199);
  const other = euroOffer("Alpina Kühlschrank AK 60", 349);

  it("takes the offer and all its prices out, and keeps it out", () => {
    find(ctx.db, productId, [cheap, other], MONDAY);
    find(ctx.db, productId, [cheap, other], TUESDAY);
    expect(prices()).toEqual([199, 349, 199, 349]);

    const { id } = recorded(cheap.rawTitle);
    expect(excludeOffer(ctx.db, productId, { offerId: id }).ok).toBe(true);
    expect(prices()).toEqual([349, 349]);
    expect(recorded(cheap.rawTitle)).toMatchObject({
      verdict: "excluded",
      reason: "Von dir ausgeschlossen",
    });

    // The next run sees it again.
    const next = find(
      ctx.db,
      productId,
      [cheap],
      new Date("2027-01-06T06:00:00Z"),
    );
    expect(next.pricePoints).toBe(0);
  });

  it("outlasts every edit of the product", () => {
    find(ctx.db, productId, [cheap], MONDAY);
    excludeOffer(ctx.db, productId, {
      offerId: recorded(cheap.rawTitle).id,
    });

    updateSpec(ctx.db, productId, {
      matchRules: { ...fridge.matchRules, mustExclude: [] },
    });
    expect(recorded(cheap.rawTitle).verdict).toBe("excluded");
  });

  it("can be taken back, with everything it had taken out", () => {
    find(ctx.db, productId, [cheap], MONDAY);
    find(ctx.db, productId, [cheap], TUESDAY);
    const ref = { offerId: recorded(cheap.rawTitle).id };

    excludeOffer(ctx.db, productId, ref);
    expect(resetOffer(ctx.db, productId, ref).ok).toBe(true);

    expect(prices()).toEqual([199, 199]);
    expect(recorded(cheap.rawTitle).verdict).toBe("match");
  });

  it("settles the question that was open about it", () => {
    const vague = euroOffer("Norda Kühlschrank 2er Set oder einzeln", 199, {
      severalPrices: false,
    });
    const id = track(
      ctx.db,
      validateSpec({ ...fridge, requiredAttributes: { breite: "60 cm" } }),
    );
    find(ctx.db, id, [vague], MONDAY);
    expect(ctx.db.select().from(reviewItems).all()).toHaveLength(1);

    excludeOffer(ctx.db, id, {
      offerId: onRecord(ctx.db, id, vague.rawTitle).id,
    });
    expect(ctx.db.select().from(reviewItems).all()).toHaveLength(0);
  });

  it("is refused for an offer of another product", () => {
    const elsewhere = track(ctx.db, fridge);
    find(ctx.db, elsewhere, [cheap], MONDAY);
    const { id } = onRecord(ctx.db, elsewhere, cheap.rawTitle);

    expect(excludeOffer(ctx.db, productId, { offerId: id }).ok).toBe(false);
    expect(prices(elsewhere)).toEqual([199]);
  });
});

describe("„Doch, das passt“", () => {
  const camping = euroOffer("Alpina Camping Kühlschrank 60 cm", 199);
  const accept = (title: string, bundleCount?: number) =>
    acceptOffer(ctx.db, productId, recorded(title).id, bundleCount);

  it("lets an offer in that a rule had turned away, from when it was seen", () => {
    find(ctx.db, productId, [camping], MONDAY);
    expect(recorded(camping.rawTitle)).toMatchObject({
      verdict: "rejected",
      reason: "Enthält „Camping“",
    });

    expect(accept(camping.rawTitle).ok).toBe(true);

    expect(recorded(camping.rawTitle).verdict).toBe("match");
    expect(selectPriceHistory(ctx.db, productId)).toMatchObject([
      { price: 19900, timestamp: MONDAY },
    ]);
    // And tomorrow, without being asked again.
    expect(find(ctx.db, productId, [camping], TUESDAY).pricePoints).toBe(1);
  });

  it("covers what was held against the offer then, not a later rule", () => {
    find(ctx.db, productId, [camping], MONDAY);
    accept(camping.rawTitle);

    updateSpec(ctx.db, productId, {
      matchRules: { ...fridge.matchRules, mustExclude: ["Camping", "Alpina"] },
    });

    expect(recorded(camping.rawTitle)).toMatchObject({
      verdict: "rejected",
      reason: "Enthält „Alpina“",
    });
    expect(prices()).toEqual([]);
  });

  it("overrules the assistant", () => {
    const offer = euroOffer("Norda Kühlschrank KS 60 Blende", 199);
    find(
      ctx.db,
      productId,
      [[offer, aReading({ fits: "no", reason: "Das ist nur die Blende." })]],
      MONDAY,
    );
    expect(recorded(offer.rawTitle)).toMatchObject({
      verdict: "rejected",
      rule: "assistant",
      reason: "Das ist nur die Blende.",
    });

    accept(offer.rawTitle);
    expect(prices()).toEqual([199]);
  });

  it("takes back an earlier „nicht mein Produkt“", () => {
    const offer = euroOffer("Norda Kühlschrank KS 60", 199);
    find(ctx.db, productId, [offer], MONDAY);
    excludeOffer(ctx.db, productId, { offerId: recorded(offer.rawTitle).id });

    expect(accept(offer.rawTitle).ok).toBe(true);
    expect(prices()).toEqual([199]);
  });

  it.each([
    [{ monthlyRate: true }, "Monatsrate"],
    [{ currency: "CHF" }, "Währung"],
  ])("cannot make a price out of %j", (facts, reason) => {
    // The one thing a yes cannot settle: the amount means something else.
    const offer = euroOffer("Norda Kühlschrank KS 60", 199, facts);
    find(ctx.db, productId, [offer], MONDAY);

    const refused = accept(offer.rawTitle);
    expect(refused).toMatchObject({
      ok: false,
      message: expect.stringContaining(reason),
    });
    expect(recorded(offer.rawTitle).verdict).toBe("rejected");
  });

  it("needs the number of pieces where the title leaves it open", () => {
    const tyres = track(
      ctx.db,
      validateSpec({
        type: "category",
        title: "Winterreifen",
        category: "Winterreifen",
        quantity: 4,
        priceThreshold: { scope: "total", amount: 480 },
        searchQueries: ["Winterreifen"],
        matchRules: { mustInclude: ["Winterreifen"], mustExclude: ["Runflat"] },
      }),
    );
    const offer = euroOffer("Continental Winterreifen Runflat", 129);
    find(ctx.db, tyres, [offer], MONDAY);
    const { id } = onRecord(ctx.db, tyres, offer.rawTitle);

    expect(acceptOffer(ctx.db, tyres, id)).toMatchObject({
      ok: false,
      fieldPaths: ["bundleCount"],
    });
    expect(acceptOffer(ctx.db, tyres, id, 1).ok).toBe(true);
    expect(selectPriceHistory(ctx.db, tyres)).toMatchObject([
      { price: 12900, bundleCount: 1 },
    ]);
  });

  it("does not measure an advertisement: it names no price", () => {
    const ad = euroOffer("Camping Kühlschrank", null, {
      origin: "classifieds",
      currency: null,
    });
    find(ctx.db, productId, [ad], MONDAY);

    expect(accept(ad.rawTitle).ok).toBe(true);
    expect(recorded(ad.rawTitle).verdict).toBe("listed");
    expect(prices()).toEqual([]);
  });
});

describe("„Dieses Modell nicht“", () => {
  const cheapShop = euroOffer("Norda Kühlschrank KS60-100", 299);
  const dearShop = euroOffer("NORDA KS60-100 Kühlschrank weiß", 329, {
    merchant: "Küchenhaus",
  });
  const other = euroOffer("Alpina Kühlschrank AK77-200", 349);

  beforeEach(() => {
    find(ctx.db, productId, [cheapShop, dearShop, other], MONDAY);
  });

  const exclude = (excluded: boolean) =>
    setModelExcluded(
      ctx.db,
      productId,
      recorded(cheapShop.rawTitle).modelKey!,
      excluded,
    );

  it("takes every offer of it out, and those still to come", () => {
    expect(exclude(true).ok).toBe(true);
    expect(prices()).toEqual([349]);

    const later = euroOffer("Kühlschrank Norda KS60-100 B-Ware", 249);
    find(ctx.db, productId, [later], TUESDAY);
    expect(recorded(later.rawTitle)).toMatchObject({
      verdict: "excluded",
      reason: "Das Modell hast du ausgeschlossen",
    });
  });

  it("is forgotten without a trace when taken back", () => {
    exclude(true);
    exclude(false);

    expect(prices()).toEqual([299, 329, 349]);
  });

  it("is refused for a model nobody has found", () => {
    expect(setModelExcluded(ctx.db, productId, "XYZ123", true).ok).toBe(false);
  });
});
