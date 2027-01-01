/** Answering the questions a run has left open, and taking answers back. */
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  confirmReviewItem,
  excludeOffer,
  rejectReviewItems,
  reopenReviewItems,
} from "../../src/db/decisions";
import { updateSpec } from "../../src/db/mutations";
import { selectOffers } from "../../src/db/offers";
import { selectAllPricePoints } from "../../src/db/queries";
import {
  alerts,
  matches,
  pricePoints,
  products,
  reviewItems,
} from "../../src/db/schema";
import { toMinorUnits } from "../../src/lib/price/money";
import { serializeCandidate } from "../../src/lib/review/candidate";
import { parseSpec, serializeSpec, validateSpec } from "../../src/lib/spec";
import { loadProductDetail } from "../../src/lib/view/detail";
import { euroOffer, find, track } from "../helpers/finds";
import { createTempDatabase, type TempDatabase } from "./helpers";

/**
 * The speed rating is an attribute nobody can check. No product is given one
 * any more, but some were stored with one, and only they teach a rule.
 */
const tyreSpec = validateSpec({
  type: "category",
  title: "Winterreifen 205/55 R16",
  category: "Winterreifen",
  requiredAttributes: { size: "205/55 R16", speed_rating: "91H" },
  optionalAttributes: { laufrichtung: "ja" },
  brandAllowlist: ["Continental", "Michelin"],
  quantity: 4,
  priceThreshold: { scope: "total", amount: 480 },
  searchQueries: ["Winterreifen 205/55 R16 Continental"],
  matchRules: { mustInclude: ["205/55"], mustMatchBrand: true },
});

const SEEN = new Date("2027-01-04T06:00:00Z");
const A_WEEK_LATER = new Date("2027-01-11T18:30:00Z");

const ts860 = euroOffer("4x Continental TS860 205/55 R16 91H", 498);
const alpin = euroOffer("4x Michelin Alpin 6 205/55 R16 94V", 450);
/** One tyre or four? */
const unclear = euroOffer("Continental TS870 205/55 R16 91H", 129.9);

let ctx: TempDatabase;
let productId: number;

beforeEach(() => {
  ctx = createTempDatabase();
  productId = track(ctx.db, tyreSpec);
});
afterEach(() => {
  ctx.cleanup();
});

const rows = {
  points: () => selectAllPricePoints(ctx.db, productId),
  matches: () => ctx.db.select().from(matches).all(),
  reviews: () => ctx.db.select().from(reviewItems).all(),
  open: () =>
    ctx.db
      .select()
      .from(reviewItems)
      .where(eq(reviewItems.status, "open"))
      .all(),
};

/** The questions a run leaves that found these offers, in their order. */
function ask(...offers: Parameters<typeof find>[2]): number[] {
  find(ctx.db, productId, offers, SEEN);
  return rows.open().map(({ id }) => id);
}

const storedSpec = () =>
  parseSpec(
    ctx.db.select().from(products).where(eq(products.id, productId)).get()!
      .specJson,
  );

const mustInclude = () => storedSpec().matchRules.mustInclude;

// ---------------------------------------------------------------------------

describe("confirming", () => {
  it("records the price that was withheld, from when it was seen", () => {
    // Stamped with the moment of the answer, a question left open for a week
    // would enter the history as the only offer of a run that never happened.
    const [id] = ask(ts860);
    expect(rows.points()).toHaveLength(0);

    expect(confirmReviewItem(ctx.db, id!, {}, A_WEEK_LATER).ok).toBe(true);

    expect(rows.points()).toMatchObject([
      { price: 49800, bundleCount: 4, timestamp: SEEN, disregardedAt: null },
    ]);
    expect(rows.reviews()).toMatchObject([
      { status: "resolved", decision: "confirmed", decidedAt: A_WEEK_LATER },
    ]);
  });

  it("lets the offer compete within the run that found it", () => {
    const [id, other] = ask(ts860, alpin);
    confirmReviewItem(ctx.db, id!);
    confirmReviewItem(ctx.db, other!, {}, A_WEEK_LATER);

    const detail = loadProductDetail(ctx.db, productId);
    expect(detail?.summary.currentComparisonValue).toBe(450);
    // One run, one moment: the answer did not invent a second measurement.
    expect(detail?.chart.points.map((point) => point.value)).toEqual([450]);
  });

  it("is not asked again", () => {
    const [id] = ask(ts860);
    confirmReviewItem(ctx.db, id!);

    const next = find(ctx.db, productId, [ts860], A_WEEK_LATER);
    expect(next).toMatchObject({ questions: 0, pricePoints: 1 });
  });

  it("does not outlast an objection nobody had raised then", () => {
    const [id] = ask(ts860);
    confirmReviewItem(ctx.db, id!);

    updateSpec(ctx.db, productId, {
      requiredAttributes: { size: "205/55 R17" },
    });
    expect(rows.points()[0]?.disregardedAt).not.toBeNull();
  });
});

describe("confirming when the unit is the thing in doubt", () => {
  it("refuses without a count rather than guessing one", () => {
    const [id] = ask(unclear);

    expect(confirmReviewItem(ctx.db, id!)).toMatchObject({
      ok: false,
      fieldPaths: ["bundleCount"],
    });
    // Nothing written, and the question still open.
    expect(rows.points()).toHaveLength(0);
    expect(rows.matches()).toHaveLength(0);
    expect(rows.open()).toHaveLength(1);
  });

  it("uses the count the user gave, now and in later runs", () => {
    const [id] = ask(unclear);
    expect(confirmReviewItem(ctx.db, id!, { bundleCount: 1 }).ok).toBe(true);
    find(ctx.db, productId, [unclear], A_WEEK_LATER);

    expect(rows.points().map(({ bundleCount }) => bundleCount)).toEqual([1, 1]);
  });

  it("goes by the title where that says it", () => {
    // A stray input must not reinterpret an offer whose unit was never in
    // question.
    const [id] = ask(ts860);
    confirmReviewItem(ctx.db, id!, { bundleCount: 1 });

    expect(rows.points()[0]?.bundleCount).toBe(4);
    expect(rows.matches()[0]?.bundleCount).toBeNull();
  });
});

describe("rejecting", () => {
  it("writes no price, and settles the offer for good", () => {
    const [id] = ask(ts860);
    expect(rejectReviewItems(ctx.db, [id!]).ok).toBe(true);

    expect(rows.reviews()[0]?.decision).toBe("rejected");
    const next = find(ctx.db, productId, [ts860], A_WEEK_LATER);
    expect(next).toMatchObject({ questions: 0, pricePoints: 0 });
  });

  it("takes several at once, and none that was not on the screen", () => {
    const ids = ask(ts860, alpin, unclear);

    expect(rejectReviewItems(ctx.db, ids.slice(0, 2)).ok).toBe(true);
    expect(rows.open().map(({ id }) => id)).toEqual([ids[2]]);

    // Answered meanwhile in another window: the rest still counts.
    expect(rejectReviewItems(ctx.db, ids).ok).toBe(true);
    expect(rows.open()).toEqual([]);
    // Nothing left of what was asked for is worth saying.
    expect(rejectReviewItems(ctx.db, ids).ok).toBe(false);
  });

  it("works for an offer without an address", () => {
    const listing = { ...ts860, url: null };
    const [id] = ask(listing);
    rejectReviewItems(ctx.db, [id!]);

    expect(find(ctx.db, productId, [listing], A_WEEK_LATER).questions).toBe(0);
  });
});

describe("an answer that cannot be applied", () => {
  it("is refused rather than thrown", () => {
    expect(confirmReviewItem(ctx.db, 999).ok).toBe(false);
    expect(rejectReviewItems(ctx.db, [999]).ok).toBe(false);
    expect(reopenReviewItems(ctx.db, [999]).ok).toBe(false);
  });

  it("does not count twice", () => {
    const [id] = ask(ts860);
    confirmReviewItem(ctx.db, id!);

    expect(confirmReviewItem(ctx.db, id!).ok).toBe(false);
    expect(rows.points()).toHaveLength(1);
  });

  it("says so when the stored offer is unreadable", () => {
    const { id } = ctx.db
      .insert(reviewItems)
      .values({
        productId,
        candidateJson: "{ kaputt",
        question: "?",
        createdAt: SEEN,
      })
      .returning()
      .get();

    expect(confirmReviewItem(ctx.db, id).ok).toBe(false);
  });

  it("is applied to a question from before offers were kept", () => {
    const { id } = ctx.db
      .insert(reviewItems)
      .values({
        productId,
        candidateJson: serializeCandidate({
          title: ts860.rawTitle,
          price: 498,
          currency: "EUR",
          merchant: "Reifen24",
          url: ts860.url,
        }),
        question: "Passt das?",
        createdAt: SEEN,
      })
      .returning()
      .get();

    expect(confirmReviewItem(ctx.db, id).ok).toBe(true);
    expect(rows.points()).toMatchObject([{ price: 49800, timestamp: SEEN }]);
  });
});

describe("generalising an answer into a rule", () => {
  it("adds the word the question was about, and says which", () => {
    const [id] = ask(ts860);
    confirmReviewItem(ctx.db, id!, { learn: true });

    expect(mustInclude()).toEqual(["205/55", "91H"]);
    expect(rows.reviews()[0]?.learnedToken).toBe("91H");
  });

  it("decides the others at once, without asking", () => {
    const more = euroOffer("4x Michelin Alpin 6 205/55 R16 91H", 460);
    const [id] = ask(ts860, alpin, more);
    expect(rows.open()).toHaveLength(3);

    confirmReviewItem(ctx.db, id!, { learn: true });

    expect(rows.open()).toEqual([]);
    expect(
      selectOffers(ctx.db, productId).map(({ verdict }) => verdict),
    ).toEqual(["match", "rejected", "match"]);
  });

  it("changes nothing else about the product", () => {
    // Rebuilt from what an answer knows, the specification would lose every
    // field the answer never saw, and still validate.
    const [id] = ask(ts860);
    confirmReviewItem(ctx.db, id!, { learn: true });

    expect(storedSpec()).toEqual({
      ...tyreSpec,
      matchRules: { ...tyreSpec.matchRules, mustInclude: ["205/55", "91H"] },
    });
  });

  it("happens only when asked for", () => {
    const [id] = ask(ts860);
    confirmReviewItem(ctx.db, id!);

    expect(mustInclude()).toEqual(["205/55"]);
  });

  it("refuses a word this very title lacks", () => {
    // Such a rule would turn away every offer, this one included.
    const [id] = ask(alpin);

    expect(confirmReviewItem(ctx.db, id!, { learn: true }).ok).toBe(false);
    expect(mustInclude()).toEqual(["205/55"]);
    expect(rows.points()).toHaveLength(0);
  });
});

describe("taking an answer back", () => {
  it("leaves everything as it was before", () => {
    const [id] = ask(ts860, alpin);
    const before = {
      spec: serializeSpec(storedSpec()),
      open: rows.open(),
      offers: selectOffers(ctx.db, productId),
    };
    confirmReviewItem(ctx.db, id!, { learn: true });

    expect(reopenReviewItems(ctx.db, [id!]).ok).toBe(true);

    // The learned rule too: left behind, it would go on deciding on grounds
    // the user has withdrawn, and the only sign would be missing offers.
    expect(serializeSpec(storedSpec())).toBe(before.spec);
    expect(rows.matches()).toEqual([]);
    expect(selectOffers(ctx.db, productId)).toEqual(before.offers);
    expect(rows.open().map(({ candidateJson }) => candidateJson)).toEqual(
      before.open.map(({ candidateJson }) => candidateJson),
    );
    expect(rows.open()[0]).toMatchObject({
      decision: null,
      decidedAt: null,
      learnedToken: null,
    });
  });

  it("keeps the measurement on record, without counting it", () => {
    // Deleting it would delete the note that a message was sent about it.
    const [id] = ask(ts860);
    confirmReviewItem(ctx.db, id!);
    const [point] = rows.points();
    ctx.db
      .insert(alerts)
      .values({
        productId,
        pricePointId: point!.id,
        sentAt: new Date(),
        channel: "ntfy",
      })
      .run();

    reopenReviewItems(ctx.db, [id!]);

    expect(ctx.db.select().from(alerts).all()).toHaveLength(1);
    expect(rows.points()[0]).toMatchObject({ disregardedReason: "ruled-out" });

    // Answered with yes after all, it is that measurement again and no second.
    confirmReviewItem(ctx.db, id!);
    expect(rows.points()).toMatchObject([
      { id: point!.id, disregardedAt: null },
    ]);
  });

  it("takes back what was rejected together", () => {
    const ids = ask(ts860, alpin);
    rejectReviewItems(ctx.db, ids);

    expect(reopenReviewItems(ctx.db, ids).ok).toBe(true);
    expect(rows.open().map(({ id }) => id)).toEqual(ids);
  });

  it("is all or nothing", () => {
    const ids = ask(ts860, alpin);
    rejectReviewItems(ctx.db, ids.slice(0, 1));

    // The second is still open, so there is nothing to take back.
    expect(reopenReviewItems(ctx.db, ids).ok).toBe(false);
    expect(rows.open()).toHaveLength(1);
  });

  it("leaves a word alone that was a rule before", () => {
    updateSpec(ctx.db, productId, {
      requiredAttributes: { size: "205/55 R16" },
    });
    ctx.db
      .update(products)
      .set({
        specJson: serializeSpec({
          ...tyreSpec,
          requiredAttributes: { size: "205/55 R16", speed_rating: "TS860" },
          matchRules: { ...tyreSpec.matchRules, mustInclude: ["ts860"] },
        }),
      })
      .run();
    const [id] = ask(ts860);
    confirmReviewItem(ctx.db, id!, { learn: true });
    reopenReviewItems(ctx.db, [id!]);

    expect(mustInclude()).toEqual(["ts860"]);
  });

  it("is not offered for a question that a changed product has settled", () => {
    // From before such questions simply disappeared.
    const { id } = ctx.db
      .insert(reviewItems)
      .values({
        productId,
        candidateJson: serializeCandidate({ title: "x" }),
        question: "?",
        status: "resolved",
        decision: "spec-amended",
        createdAt: SEEN,
      })
      .returning()
      .get();

    expect(reopenReviewItems(ctx.db, [id])).toMatchObject({
      ok: false,
      message: expect.stringContaining("Produkt"),
    });
  });

  it("cannot undo a decision that was made later", () => {
    // Confirmed, then excluded on the product's page. The old answer is gone
    // from the list, or taking it back would let the offer in again.
    const [id] = ask(ts860);
    confirmReviewItem(ctx.db, id!);
    const [point] = rows.points();
    excludeOffer(ctx.db, productId, { pricePointId: point!.id });

    expect(rows.reviews()).toEqual([]);
    expect(reopenReviewItems(ctx.db, [id!]).ok).toBe(false);
    expect(rows.matches()).toMatchObject([{ decision: "rejected" }]);
  });
});

describe("history from before a rule", () => {
  it("is judged by it as well, and comes back with it", () => {
    ctx.db
      .insert(pricePoints)
      .values({
        productId,
        timestamp: new Date("2027-01-02T06:00:00Z"),
        source: "Beispielshop",
        url: alpin.url,
        price: toMinorUnits(450),
        rawTitle: alpin.rawTitle,
        bundleCount: 4,
      })
      .run();
    const [id] = ask(ts860);

    confirmReviewItem(ctx.db, id!, { learn: true });
    // „94V“ is not „91H“, on no day.
    expect(rows.points()[0]).toMatchObject({ disregardedReason: "ruled-out" });
  });
});
