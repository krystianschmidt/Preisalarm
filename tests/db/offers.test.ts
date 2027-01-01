/** What is on record about offers, and what the user has said about them. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  answerKey,
  forgetAnswer,
  recordAnswer,
  recordSightings,
  retireUnseen,
  selectAdCounts,
  selectAnswers,
  selectOffers,
  storeFindings,
} from "../../src/db/offers";
import { offers } from "../../src/db/schema";
import type { Answer } from "../../src/lib/match/decide";
import type { OfferOrigin, RawOffer } from "../../src/lib/search/offer";
import { validateSpec } from "../../src/lib/spec";
import { aPage, aReading, euroOffer, find, track } from "../helpers/finds";
import { createTempDatabase, type TempDatabase } from "./helpers";

const headphones = validateSpec({
  type: "concrete",
  title: "Sony WH-1000XM5",
  category: "Kopfhörer",
  condition: "any",
  priceThreshold: { scope: "total", amount: 279 },
  searchQueries: ["Sony WH-1000XM5"],
  matchRules: { mustInclude: ["WH-1000XM5"] },
});

const MONDAY = new Date("2027-01-04T06:00:00Z");
const TUESDAY = new Date("2027-01-05T06:00:00Z");

let ctx: TempDatabase;
let productId: number;

beforeEach(() => {
  ctx = createTempDatabase();
  productId = track(ctx.db, headphones);
});
afterEach(() => {
  ctx.cleanup();
});

const see = (found: RawOffer[], at: Date) =>
  recordSightings(
    ctx.db,
    productId,
    found.map((offer) => ({ offer, reading: null, readFor: null })),
    at,
  );

const onRecord = () => selectOffers(ctx.db, productId);

describe("an offer on record", () => {
  it("is there once, as it was last seen", () => {
    const offer = euroOffer("Sony WH-1000XM5", 299);
    see([offer], MONDAY);
    see(
      [{ ...offer, price: 249, rawTitle: "Sony WH-1000XM5 Aktion" }],
      TUESDAY,
    );

    expect(onRecord()).toMatchObject([
      {
        offer: { price: 249, rawTitle: "Sony WH-1000XM5 Aktion" },
        firstSeen: MONDAY,
        lastSeen: TUESDAY,
        isCurrent: true,
      },
    ]);
  });

  it("is another one at another shop, even behind the same page", () => {
    const offer = euroOffer("Sony WH-1000XM5", 299);
    see([offer, { ...offer, merchant: "TonWerk", price: 289 }], MONDAY);

    expect(onRecord().map(({ offer: { price } }) => price)).toEqual([299, 289]);
  });

  it("takes in what was read about it later", () => {
    const offer = euroOffer("Sony WH-1000XM5", 299);
    see([offer], MONDAY);
    storeFindings(ctx.db, productId, [
      { offer, reading: aReading({ brand: "Sony" }), readFor: "basis" },
    ]);

    expect(onRecord()[0]).toMatchObject({
      reading: { brand: "Sony" },
      readFor: "basis",
      lastSeen: MONDAY,
    });
  });

  it("takes in what its page says, and keeps what was read before", () => {
    const offer = euroOffer("Sony WH-1000XM5", 299);
    see([offer], MONDAY);
    storeFindings(ctx.db, productId, [
      { offer, reading: aReading({ brand: "Sony" }), readFor: "basis" },
    ]);

    const page = aPage({ title: "Sony WH-1000XM5 schwarz, B-Ware" });
    storeFindings(ctx.db, productId, [
      { offer: { ...offer, page }, reading: null, readFor: null },
    ]);

    expect(onRecord()[0]).toMatchObject({
      offer: { page },
      reading: { brand: "Sony" },
      readFor: "basis",
      // Nobody has seen it for sale again.
      lastSeen: MONDAY,
    });
  });

  it("does not keep the others off the page if it cannot be read", () => {
    see([euroOffer("Sony WH-1000XM5", 299)], MONDAY);
    ctx.db
      .insert(offers)
      .values({
        productId,
        key: "kaputt",
        offerJson: "{ kaputt",
        firstSeen: MONDAY,
        lastSeen: MONDAY,
        verdict: "match",
      })
      .run();

    expect(onRecord()).toHaveLength(1);
  });
});

describe("an offer the search no longer brings", () => {
  const shop = euroOffer("Sony WH-1000XM5", 299);
  const ebay = euroOffer("Sony WH-1000XM5 gebraucht", 169, { origin: "ebay" });
  const retire = (origins: OfferOrigin[], at: Date) =>
    retireUnseen(ctx.db, productId, new Set(origins), at);
  const current = () =>
    onRecord().flatMap(({ isCurrent, offer }) =>
      isCurrent ? [offer.origin] : [],
    );

  it("is taken off, unless its source gave no answer", () => {
    see([shop, ebay], MONDAY);

    // On Tuesday only eBay answers, and has nothing any more.
    retire(["ebay"], TUESDAY);
    expect(current()).toEqual(["shopping"]);
  });

  it("is back as soon as it is found again", () => {
    see([shop], MONDAY);
    retire(["shopping"], TUESDAY);
    see([shop], TUESDAY);

    expect(current()).toEqual(["shopping"]);
  });

  it("is not one that this very run has seen", () => {
    // Stored to the second, while the run's own moment has a fraction.
    const now = new Date(TUESDAY.getTime() + 730);
    see([shop], now);
    retire(["shopping"], now);

    expect(current()).toEqual(["shopping"]);
  });
});

describe("advertisements without a price", () => {
  it("are counted per product, while they are still up", () => {
    const other = track(ctx.db, headphones);
    const ad = (title: string) =>
      euroOffer(title, null, { origin: "classifieds", currency: null });
    find(
      ctx.db,
      productId,
      [ad("Sony WH-1000XM5"), ad("Sony WH-1000XM5 in OVP")],
      MONDAY,
    );
    find(ctx.db, other, [euroOffer("Sony WH-1000XM5", 249)], MONDAY);

    expect(selectAdCounts(ctx.db)).toEqual(new Map([[productId, 2]]));

    retireUnseen(ctx.db, productId, new Set(["classifieds"]), TUESDAY);
    expect(selectAdCounts(ctx.db)).toEqual(new Map());
  });
});

describe("what the user has said", () => {
  const offer = euroOffer("Sony WH-1000XM5", 249);
  const NO: Answer = { decision: "rejected", bundleCount: null, settled: null };
  const YES: Answer = {
    decision: "accepted",
    bundleCount: 2,
    settled: new Set(["condition:new"]),
  };
  const said = () => selectAnswers(ctx.db, productId).get(answerKey(offer));

  it("is kept as it was said, and only the last word counts", () => {
    recordAnswer(ctx.db, productId, offer, NO, MONDAY);
    recordAnswer(ctx.db, productId, offer, YES, TUESDAY);

    expect(selectAnswers(ctx.db, productId).size).toBe(1);
    expect(said()).toEqual(YES);
  });

  it("holds for the page, whichever shop stands behind it tomorrow", () => {
    expect(answerKey(offer)).toBe(
      answerKey({ ...offer, merchant: "TonWerk", rawTitle: "Umbenannt" }),
    );
    // Without a page it is the shop's own listing.
    const listing = { ...offer, url: null };
    expect(answerKey(listing)).not.toBe(
      answerKey({ ...listing, merchant: "TonWerk" }),
    );
  });

  it("belongs to the product it was said about", () => {
    const other = track(ctx.db, headphones);
    recordAnswer(ctx.db, productId, offer, NO, MONDAY);

    expect(selectAnswers(ctx.db, other).size).toBe(0);
  });

  it("can be forgotten", () => {
    recordAnswer(ctx.db, productId, offer, NO, MONDAY);
    forgetAnswer(ctx.db, productId, answerKey(offer));

    expect(said()).toBeUndefined();
  });

  it("settles nothing when it can no longer be read", () => {
    // Not „everything": an unreadable note must not silence a rule.
    recordAnswer(ctx.db, productId, offer, YES, MONDAY);
    ctx.sqlite.prepare("UPDATE matches SET settled_json = '{'").run();

    expect(said()?.settled).toEqual(new Set());
  });
});
