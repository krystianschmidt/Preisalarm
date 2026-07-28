import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  reopenReviewItem,
  resolveReviewItem,
  type ReviewAnswer,
} from "../../src/db/mutations";
import { findDecidedMatch } from "../../src/db/queries";
import {
  matches,
  pricePoints,
  products,
  reviewItems,
} from "../../src/db/schema";
import {
  asMinorUnits,
  fromMinorUnits,
  toMinorUnits,
} from "../../src/lib/price/money";
import { serializeCandidate } from "../../src/lib/review/candidate";
import { parseSpec, serializeSpec, validateSpec } from "../../src/lib/spec";
import { createTempDatabase, type TempDatabase } from "./helpers";

const tyreSpec = validateSpec({
  type: "category",
  title: "Winterreifen 205/55 R16",
  category: "Winterreifen",
  requiredAttributes: { size: "205/55 R16", season: "winter" },
  optionalAttributes: { load_index: "91" },
  brandAllowlist: ["Continental", "Michelin"],
  quantity: 4,
  condition: "new",
  priceThreshold: { scope: "total", amount: 480 },
  searchQueries: ["Winterreifen 205/55 R16 Continental"],
  matchRules: { mustInclude: ["205/55"], mustMatchBrand: true },
});

const OFFER_URL = "https://example.test/reifen24/ts860";

let ctx: TempDatabase;

beforeEach(() => {
  ctx = createTempDatabase();
});
afterEach(() => {
  ctx.cleanup();
});

function insertProduct() {
  return ctx.db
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
    .get();
}

/** An open question, by default one whose unit the classification resolved. */
function insertReview(
  productId: number,
  candidate: Partial<Parameters<typeof serializeCandidate>[0]> = {},
) {
  return ctx.db
    .insert(reviewItems)
    .values({
      productId,
      candidateJson: serializeCandidate({
        title: "4x Continental TS860 205/55 R16 91H",
        price: 498,
        currency: "EUR",
        merchant: "Reifen24",
        url: OFFER_URL,
        bundleCount: 4,
        ...candidate,
      }),
      question: "Lastindex 91 statt 94 — passt das?",
      reasonRule: "uncheckable-attribute",
      reasonDetail: JSON.stringify({ attribute: "load_index", required: "94" }),
      status: "open",
      createdAt: new Date(),
    })
    .returning()
    .get();
}

const rows = {
  points: () => ctx.db.select().from(pricePoints).all(),
  matches: () => ctx.db.select().from(matches).all(),
  reviews: () => ctx.db.select().from(reviewItems).all(),
};

function reloadSpec(productId: number) {
  const row = ctx.db
    .select()
    .from(products)
    .where(eq(products.id, productId))
    .get();
  return parseSpec(row!.specJson);
}

function answer(overrides: Partial<ReviewAnswer> = {}): ReviewAnswer {
  return { decision: "confirmed", ...overrides };
}

// ---------------------------------------------------------------------------
// Confirming
// ---------------------------------------------------------------------------

describe("confirming a candidate", () => {
  it("records the price point the pipeline withheld", () => {
    // The whole point of answering: an uncertain offer writes no price point,
    // so an answer that only flipped a flag would discard the measurement the
    // user just validated.
    const product = insertProduct();
    const item = insertReview(product.id);

    expect(resolveReviewItem(ctx.db, item.id, answer()).ok).toBe(true);

    const point = rows.points()[0];
    expect(rows.points()).toHaveLength(1);
    expect(fromMinorUnits(asMinorUnits(point!.price))).toBeCloseTo(498);
    expect(point?.bundleCount).toBe(4);
    expect(point?.unresolvedReason).toBeNull();
  });

  it("uses the count the classification resolved, not the answer's", () => {
    // A stray input must not silently reinterpret an offer whose unit was
    // never in question.
    const product = insertProduct();
    const item = insertReview(product.id, { bundleCount: 4 });

    resolveReviewItem(ctx.db, item.id, answer({ bundleCount: 1 }));

    expect(rows.points()[0]?.bundleCount).toBe(4);
  });

  it("records an accepted match so later runs stop asking", () => {
    const product = insertProduct();
    const item = insertReview(product.id);

    resolveReviewItem(ctx.db, item.id, answer());

    expect(findDecidedMatch(ctx.db, product.id, OFFER_URL)).toMatchObject({
      decision: "accepted",
    });
  });

  it("marks the item resolved and says how", () => {
    const product = insertProduct();
    const item = insertReview(product.id);

    resolveReviewItem(ctx.db, item.id, answer());

    const stored = rows.reviews()[0];
    expect(stored?.status).toBe("resolved");
    expect(stored?.decision).toBe("confirmed");
    expect(stored?.decidedAt).not.toBeNull();
    // Recorded so undo can remove exactly this price point.
    expect(stored?.pricePointId).toBe(rows.points()[0]?.id);
  });
});

describe("confirming when the unit is the thing in doubt", () => {
  it("refuses without a count rather than guessing one", () => {
    const product = insertProduct();
    const item = insertReview(product.id, { bundleCount: null });

    const result = resolveReviewItem(ctx.db, item.id, answer());

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.fieldPaths).toContain("bundleCount");
    // Nothing written, and the question still open.
    expect(rows.points()).toHaveLength(0);
    expect(rows.matches()).toHaveLength(0);
    expect(rows.reviews()[0]?.status).toBe("open");
  });

  it("uses the count the user supplied", () => {
    const product = insertProduct();
    const item = insertReview(product.id, { bundleCount: null, price: 129.9 });

    expect(
      resolveReviewItem(ctx.db, item.id, answer({ bundleCount: 1 })).ok,
    ).toBe(true);

    expect(rows.points()[0]?.bundleCount).toBe(1);
  });

  it("keeps a user-supplied count on the match, so later runs agree", () => {
    // The unit was unresolvable and will be unresolvable again next run;
    // without this the offer could never be recorded a second time.
    const product = insertProduct();
    const item = insertReview(product.id, { bundleCount: null });

    resolveReviewItem(ctx.db, item.id, answer({ bundleCount: 1 }));

    expect(findDecidedMatch(ctx.db, product.id, OFFER_URL)?.bundleCount).toBe(
      1,
    );
  });

  it("does not store a resolver-derived count on the match", () => {
    // It would be re-derived identically next run. Storing it would turn a
    // derivation into configuration.
    const product = insertProduct();
    const item = insertReview(product.id, { bundleCount: 4 });

    resolveReviewItem(ctx.db, item.id, answer());

    expect(
      findDecidedMatch(ctx.db, product.id, OFFER_URL)?.bundleCount,
    ).toBeNull();
  });

  it("refuses an offer with no price at all", () => {
    const product = insertProduct();
    const item = insertReview(product.id, { price: null });

    expect(resolveReviewItem(ctx.db, item.id, answer()).ok).toBe(false);
    expect(rows.points()).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Rejecting
// ---------------------------------------------------------------------------

describe("rejecting a candidate", () => {
  it("records the rejection and writes no price point", () => {
    const product = insertProduct();
    const item = insertReview(product.id);

    expect(
      resolveReviewItem(ctx.db, item.id, { decision: "rejected" }).ok,
    ).toBe(true);

    expect(rows.points()).toHaveLength(0);
    expect(findDecidedMatch(ctx.db, product.id, OFFER_URL)).toMatchObject({
      decision: "rejected",
    });
    expect(rows.reviews()[0]?.decision).toBe("rejected");
  });

  it("closes the question even when the offer has no URL", () => {
    // No stable identity to record against, so the answer closes the question
    // and nothing more — rather than failing and leaving it open forever.
    const product = insertProduct();
    const item = insertReview(product.id, { url: null });

    expect(
      resolveReviewItem(ctx.db, item.id, { decision: "rejected" }).ok,
    ).toBe(true);

    expect(rows.matches()).toHaveLength(0);
    expect(rows.reviews()[0]?.status).toBe("resolved");
  });
});

// ---------------------------------------------------------------------------
// Guards
// ---------------------------------------------------------------------------

describe("answers that cannot be applied", () => {
  it("reports a missing item rather than throwing", () => {
    expect(resolveReviewItem(ctx.db, 999, answer()).ok).toBe(false);
  });

  it("refuses to answer the same question twice", () => {
    const product = insertProduct();
    const item = insertReview(product.id);

    resolveReviewItem(ctx.db, item.id, answer());
    const second = resolveReviewItem(ctx.db, item.id, answer());

    expect(second.ok).toBe(false);
    // The second answer must not have written a second price point.
    expect(rows.points()).toHaveLength(1);
  });

  it("reports an unreadable candidate rather than throwing", () => {
    const product = insertProduct();
    const item = ctx.db
      .insert(reviewItems)
      .values({
        productId: product.id,
        candidateJson: "{ kaputt",
        question: "?",
        status: "open",
        createdAt: new Date(),
      })
      .returning()
      .get();

    expect(resolveReviewItem(ctx.db, item.id, answer()).ok).toBe(false);
  });

  it("answers an item stored without a structured reason", () => {
    // Rows written before the reason columns existed are still answerable.
    const product = insertProduct();
    const item = ctx.db
      .insert(reviewItems)
      .values({
        productId: product.id,
        candidateJson: serializeCandidate({
          title: "4x Continental TS860 205/55 R16",
          price: 498,
          currency: "EUR",
          merchant: "Reifen24",
          url: OFFER_URL,
          bundleCount: 4,
        }),
        question: "Passt das?",
        status: "open",
        createdAt: new Date(),
      })
      .returning()
      .get();

    expect(resolveReviewItem(ctx.db, item.id, answer()).ok).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Learning a rule
// ---------------------------------------------------------------------------

describe("generalising an answer into a rule", () => {
  it("adds the token to the specification", () => {
    const product = insertProduct();
    const item = insertReview(product.id);

    resolveReviewItem(ctx.db, item.id, answer({ learnToken: "91H" }));

    expect(reloadSpec(product.id).matchRules.mustInclude).toContain("91H");
  });

  it("leaves the specification alone when not asked to generalise", () => {
    const product = insertProduct();
    const item = insertReview(product.id);

    resolveReviewItem(ctx.db, item.id, answer());

    expect(reloadSpec(product.id).matchRules.mustInclude).toEqual(["205/55"]);
  });

  it("preserves everything the answer never saw", () => {
    // The answer knows about a token in a title and nothing else. A spec
    // rebuilt from what it knows would drop all of this and still validate.
    const product = insertProduct();
    const item = insertReview(product.id);

    resolveReviewItem(ctx.db, item.id, answer({ learnToken: "91H" }));
    const spec = reloadSpec(product.id);

    expect(spec.searchQueries).toEqual(tyreSpec.searchQueries);
    expect(spec.requiredAttributes).toEqual(tyreSpec.requiredAttributes);
    expect(spec.optionalAttributes).toEqual(tyreSpec.optionalAttributes);
    expect(spec.brandAllowlist).toEqual(tyreSpec.brandAllowlist);
    expect(spec.priceThreshold).toEqual(tyreSpec.priceThreshold);
    expect(spec.matchRules.mustMatchBrand).toBe(true);
    expect(spec.quantity).toBe(4);
  });

  it("records the token so undo knows what to remove", () => {
    const product = insertProduct();
    const item = insertReview(product.id);

    resolveReviewItem(ctx.db, item.id, answer({ learnToken: "91H" }));

    expect(rows.reviews()[0]?.learnedToken).toBe("91H");
  });

  it("ignores a blank token", () => {
    const product = insertProduct();
    const item = insertReview(product.id);

    resolveReviewItem(ctx.db, item.id, answer({ learnToken: "   " }));

    expect(reloadSpec(product.id).matchRules.mustInclude).toEqual(["205/55"]);
    expect(rows.reviews()[0]?.learnedToken).toBeNull();
  });

  it("does not duplicate a rule the specification already has", () => {
    const product = insertProduct();
    const item = insertReview(product.id);

    resolveReviewItem(ctx.db, item.id, answer({ learnToken: "205/55" }));

    expect(reloadSpec(product.id).matchRules.mustInclude).toEqual(["205/55"]);
  });

  it("does not recompute existing price points against the new rule", () => {
    // History records what was measured, not what today's rules think of it.
    const product = insertProduct();
    ctx.db
      .insert(pricePoints)
      .values({
        productId: product.id,
        timestamp: new Date(),
        price: toMinorUnits(512.4),
        rawTitle: "4x Continental TS860 205/55 R16",
        bundleCount: 4,
      })
      .run();

    const item = insertReview(product.id);
    resolveReviewItem(
      ctx.db,
      item.id,
      answer({ learnToken: "NICHT-ENTHALTEN" }),
    );

    // Two: the pre-existing one, untouched, plus the confirmation's.
    expect(rows.points()).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// Undo
// ---------------------------------------------------------------------------

describe("taking an answer back", () => {
  it("removes the price point the confirmation wrote", () => {
    const product = insertProduct();
    const item = insertReview(product.id);
    resolveReviewItem(ctx.db, item.id, answer());

    expect(reopenReviewItem(ctx.db, item.id).ok).toBe(true);

    expect(rows.points()).toHaveLength(0);
  });

  it("removes the learned rule, not only the question", () => {
    // A spec left holding a rule from a withdrawn answer would keep deciding
    // offers on grounds the user retracted — and the only symptom would be
    // offers that quietly stopped appearing.
    const product = insertProduct();
    const item = insertReview(product.id);
    resolveReviewItem(ctx.db, item.id, answer({ learnToken: "91H" }));

    reopenReviewItem(ctx.db, item.id);

    expect(reloadSpec(product.id).matchRules.mustInclude).toEqual(["205/55"]);
  });

  it("removes the decision so the next run classifies afresh", () => {
    const product = insertProduct();
    const item = insertReview(product.id);
    resolveReviewItem(ctx.db, item.id, { decision: "rejected" });

    reopenReviewItem(ctx.db, item.id);

    expect(findDecidedMatch(ctx.db, product.id, OFFER_URL)).toBeNull();
  });

  it("reopens the question and clears every trace of the answer", () => {
    const product = insertProduct();
    const item = insertReview(product.id);
    resolveReviewItem(ctx.db, item.id, answer({ learnToken: "91H" }));

    reopenReviewItem(ctx.db, item.id);

    const stored = rows.reviews()[0];
    expect(stored?.status).toBe("open");
    expect(stored?.decision).toBeNull();
    expect(stored?.decidedAt).toBeNull();
    expect(stored?.pricePointId).toBeNull();
    expect(stored?.learnedToken).toBeNull();
  });

  it("leaves the product exactly as it was before the answer", () => {
    const product = insertProduct();
    const before = serializeSpec(reloadSpec(product.id));
    const item = insertReview(product.id);

    resolveReviewItem(ctx.db, item.id, answer({ learnToken: "91H" }));
    reopenReviewItem(ctx.db, item.id);

    expect(serializeSpec(reloadSpec(product.id))).toBe(before);
    expect(rows.points()).toHaveLength(0);
    expect(rows.matches()).toHaveLength(0);
  });

  it("refuses to reopen a question that is already open", () => {
    const product = insertProduct();
    const item = insertReview(product.id);

    expect(reopenReviewItem(ctx.db, item.id).ok).toBe(false);
  });

  it("can be answered again after being taken back", () => {
    const product = insertProduct();
    const item = insertReview(product.id);

    resolveReviewItem(ctx.db, item.id, answer());
    reopenReviewItem(ctx.db, item.id);

    expect(
      resolveReviewItem(ctx.db, item.id, { decision: "rejected" }).ok,
    ).toBe(true);
  });
});
