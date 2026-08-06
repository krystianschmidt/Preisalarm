/**
 * The write path.
 *
 * Every mutation returns an explicit result rather than signalling only by
 * throwing: a Server Action that throws tends to surface as a silent no-op,
 * and the caller needs something to render.
 */
import { and, eq } from "drizzle-orm";

import { isDiscriminating } from "@/lib/match/filter";
import { toMinorUnits } from "@/lib/price/money";
import { parseCandidate, type ReviewCandidate } from "@/lib/review/candidate";
import { guardSpec } from "@/lib/spec-guard";
import {
  amendMatchRules,
  amendSpec,
  filterInputChanged,
  parseSpec,
  serializeSpec,
  SpecValidationError,
  type PriceThreshold,
  type ProductSpec,
  type SpecPatch,
} from "@/lib/spec";

import type { AppDatabase, DbExecutor } from "./index";
import { upsertMatch } from "./queries";
import {
  matches,
  pricePoints,
  products,
  reviewItems,
  type DisregardReason,
} from "./schema";

export type MutationResult =
  { ok: true } | { ok: false; message: string; fieldPaths: string[] };

const NOT_FOUND: MutationResult = {
  ok: false,
  message: "Produkt nicht gefunden.",
  fieldPaths: [],
};

function failure(error: unknown): MutationResult {
  if (error instanceof SpecValidationError) {
    return { ok: false, message: error.message, fieldPaths: error.fieldPaths };
  }
  return {
    ok: false,
    message: error instanceof Error ? error.message : String(error),
    fieldPaths: [],
  };
}

/** Suspends or resumes scheduled checks. Price history and matches are kept. */
export function setStatus(
  db: AppDatabase,
  productId: number,
  status: "active" | "paused",
): MutationResult {
  const changed = db
    .update(products)
    .set({ status })
    .where(eq(products.id, productId))
    .returning({ id: products.id })
    .all();

  return changed.length > 0 ? { ok: true } : NOT_FOUND;
}

/**
 * Switches notifications without touching tracking. A paused product never
 * alerts regardless of this flag — pausing has to be a complete brake.
 */
export function setAlertsEnabled(
  db: AppDatabase,
  productId: number,
  enabled: boolean,
): MutationResult {
  const changed = db
    .update(products)
    .set({ alertsEnabled: enabled })
    .where(eq(products.id, productId))
    .returning({ id: products.id })
    .all();

  return changed.length > 0 ? { ok: true } : NOT_FOUND;
}

/**
 * Applies a patch to a product's stored specification.
 *
 * Three things happen in one transaction, and the second is the reason this
 * function exists rather than a bare update:
 *
 *  1. **The specification and its lifted columns are written together.** The
 *     threshold lives in `spec_json` *and* in `threshold_amount` /
 *     `threshold_scope`. Writing them separately leaves a window where the spec
 *     says 450 € and the column still says 480 €: the worker reads one, the UI
 *     the other, and both are "right".
 *
 *  2. **Decisions made under the old specification are discarded** when a field
 *     the filter reads has changed. `handleOffer` consults `findDecidedMatch`
 *     *before* it classifies, so an offer accepted while the specification
 *     could decide nothing stays accepted forever — every constraint added
 *     afterwards would be stored, displayed on the detail screen, and never
 *     applied to that offer. No error, no warning; the edit simply does
 *     nothing. Both verdicts go, not only acceptances: an edit can also loosen,
 *     and a kept rejection hides offers the user just asked to see, invisibly
 *     and for the same reason.
 *
 *  3. **The specification question is answered** — but only by an amendment
 *     that actually makes the specification discriminating. Closing it on any
 *     save would empty the queue and refill it on the next run, which teaches
 *     the user that working the queue accomplishes nothing.
 *
 * Learned `mustInclude` tokens survive all of this: they are part of the
 * specification being amended, not of the decisions being discarded.
 */
export function updateSpec(
  db: AppDatabase,
  productId: number,
  patch: SpecPatch,
): MutationResult {
  try {
    return db.transaction((tx) => {
      const row = tx
        .select()
        .from(products)
        .where(eq(products.id, productId))
        .get();

      if (row === undefined) return NOT_FOUND;

      // Validates what is stored before amending it, so a spec that has gone
      // bad fails here rather than being silently rewritten.
      const before = parseSpec(row.specJson);
      const amended = amendSpec(before, patch);

      // The rules Zod cannot express — an uncheckable required attribute key
      // above all, which would turn every future offer into a question no
      // answer can settle.
      const guarded = guardSpec(amended);
      if (!guarded.ok) {
        return {
          ok: false,
          message: guarded.message,
          fieldPaths: guarded.fieldPaths,
        } satisfies MutationResult;
      }

      const threshold = amended.priceThreshold;

      tx.update(products)
        .set({
          title: amended.title,
          specJson: serializeSpec(amended),
          thresholdAmount: threshold ? toMinorUnits(threshold.amount) : null,
          thresholdScope: threshold?.scope ?? null,
          currency: threshold?.currency ?? row.currency,
        })
        .where(eq(products.id, productId))
        .run();

      if (filterInputChanged(before, amended)) {
        tx.delete(matches).where(eq(matches.productId, productId)).run();

        if (isDiscriminating(amended)) {
          tx.update(reviewItems)
            .set({
              status: "resolved",
              // Not a verdict on the offers: they were never judged, they were
              // unjudgeable. The enum has carried this value since the review
              // queue was built precisely for this moment.
              decision: "spec-amended",
              decidedAt: new Date(),
            })
            .where(
              and(
                eq(reviewItems.productId, productId),
                eq(reviewItems.status, "open"),
                eq(reviewItems.reasonRule, "not-discriminating"),
              ),
            )
            .run();
        }
      }

      return { ok: true } satisfies MutationResult;
    });
  } catch (error) {
    return failure(error);
  }
}

/**
 * Replaces the price threshold.
 *
 * A caller of `updateSpec`, so the specification and its lifted columns have
 * one place where they are kept in step rather than two.
 *
 * It does **not** invalidate the product's recorded decisions, and must not
 * start to: a changed price target says nothing about whether an offer is the
 * product. That falls out of `updateSpec` deciding invalidation from what
 * actually changed rather than from having been called.
 *
 * Pass `null` to remove the threshold; the product stays tracked.
 */
export function updateThreshold(
  db: AppDatabase,
  productId: number,
  next: PriceThreshold | null,
): MutationResult {
  return updateSpec(db, productId, { priceThreshold: next });
}

/**
 * Creates a tracked product from a validated specification.
 *
 * The threshold is written **twice in one transaction** — into `spec_json` and
 * into the lifted `threshold_amount` / `threshold_scope` columns — for the same
 * reason `updateThreshold` does it, but with a sharper failure mode: a product
 * created with only the specification would show a target the interface reads
 * and the worker cannot see, and since it never worked there would be no
 * "it used to be fine" moment to notice.
 *
 * New products start active with alerting on. Both are one click to reverse on
 * the detail screen; a product that arrived dormant would make the first run
 * look broken.
 */
export function createProduct(
  db: AppDatabase,
  spec: ProductSpec,
  now: Date = new Date(),
): MutationResult & { productId?: number } {
  try {
    return db.transaction((tx) => {
      const threshold = spec.priceThreshold;

      const row = tx
        .insert(products)
        .values({
          title: spec.title,
          type: spec.type,
          specJson: serializeSpec(spec),
          thresholdAmount: threshold ? toMinorUnits(threshold.amount) : null,
          thresholdScope: threshold?.scope ?? null,
          ...(threshold?.currency ? { currency: threshold.currency } : {}),
          status: "active",
          alertsEnabled: true,
          createdAt: now,
        })
        .returning({ id: products.id })
        .get();

      return { ok: true, productId: row.id };
    });
  } catch (error) {
    return failure(error);
  }
}

/**
 * Removes a product and everything belonging to it.
 *
 * Relies on the cascading deletes declared in the schema, which only take
 * effect because the shared connection enables `foreign_keys`. Irreversible by
 * design: price history was measured over time and cannot be re-collected, so
 * this is guarded by confirmation rather than by a soft-delete column that
 * every future query would have to remember to filter.
 */
export function deleteProduct(
  db: AppDatabase,
  productId: number,
): MutationResult {
  const removed = db
    .delete(products)
    .where(eq(products.id, productId))
    .returning({ id: products.id })
    .all();

  return removed.length > 0 ? { ok: true } : NOT_FOUND;
}

// ---------------------------------------------------------------------------
// Review answers
// ---------------------------------------------------------------------------

const REVIEW_NOT_FOUND: MutationResult = {
  ok: false,
  message: "Diese Frage gibt es nicht mehr.",
  fieldPaths: [],
};

const ALREADY_ANSWERED: MutationResult = {
  ok: false,
  message: "Diese Frage wurde bereits beantwortet.",
  fieldPaths: [],
};

export interface ReviewAnswer {
  decision: "confirmed" | "rejected";
  /**
   * Required only when the stored candidate has no bundle count — that is, when
   * the price unit was the thing in doubt.
   */
  bundleCount?: number;
  /**
   * Opt-in. A token to add to `matchRules.mustInclude`, so the filter decides
   * offers like this one without asking again.
   */
  learnToken?: string;
}

/**
 * Answers one review question.
 *
 * Everything an answer causes happens here and in one transaction. A
 * confirmation can write a price point, record a match and amend a
 * specification; applied separately, a failure in between leaves the
 * specification teaching the filter a rule while the price it was learned from
 * is missing — and nothing on any screen would show that.
 *
 * No alert is sent. The user is looking at the price, a delivered notification
 * cannot be withdrawn, and a second entry into alerting would be a second place
 * the deduplication rule has to be right. The next scheduled run evaluates the
 * price point this writes.
 */
export function resolveReviewItem(
  db: AppDatabase,
  reviewItemId: number,
  answer: ReviewAnswer,
  now: Date = new Date(),
): MutationResult {
  try {
    return db.transaction((tx) => {
      const item = tx
        .select()
        .from(reviewItems)
        .where(eq(reviewItems.id, reviewItemId))
        .get();

      if (item === undefined) return REVIEW_NOT_FOUND;
      if (item.status === "resolved") return ALREADY_ANSWERED;

      const product = tx
        .select()
        .from(products)
        .where(eq(products.id, item.productId))
        .get();

      if (product === undefined) return NOT_FOUND;

      const candidate = parseCandidate(item.candidateJson);
      if (candidate === null) {
        return {
          ok: false,
          message: "Das gespeicherte Angebot ist nicht lesbar.",
          fieldPaths: [],
        } satisfies MutationResult;
      }

      let pricePointId: number | null = null;
      let learnedToken: string | null = null;

      if (answer.decision === "confirmed") {
        const confirmed = confirmCandidate(tx, {
          product,
          candidate,
          answer,
          now,
        });
        if (!confirmed.ok) return confirmed;

        pricePointId = confirmed.pricePointId;
        learnedToken = confirmed.learnedToken;
      } else if (candidate.url !== null) {
        // Rejection is recorded as a match so later runs skip the offer
        // entirely. Without a URL there is no stable identity to record
        // against, so the answer closes the question and nothing more.
        upsertMatch(tx, {
          productId: product.id,
          url: candidate.url,
          source: candidate.merchant,
          lastSeen: now,
          decision: "rejected",
        });
      }

      tx.update(reviewItems)
        .set({
          status: "resolved",
          decision: answer.decision,
          decidedAt: now,
          pricePointId,
          learnedToken,
        })
        .where(eq(reviewItems.id, reviewItemId))
        .run();

      return { ok: true } satisfies MutationResult;
    });
  } catch (error) {
    return failure(error);
  }
}

/**
 * The confirmation path: a price point, a match, and optionally a rule.
 *
 * Reports back what it created, because the review item records it and undo
 * needs to remove exactly those things and nothing else.
 */
type ConfirmResult =
  | { ok: true; pricePointId: number; learnedToken: string | null }
  | { ok: false; message: string; fieldPaths: string[] };

function confirmCandidate(
  tx: DbExecutor,
  args: {
    product: typeof products.$inferSelect;
    candidate: ReviewCandidate;
    answer: ReviewAnswer;
    now: Date;
  },
): ConfirmResult {
  const { product, candidate, answer, now } = args;

  if (candidate.price === null) {
    return {
      ok: false,
      message: "Das Angebot hat keinen Preis — es kann nicht bestätigt werden.",
      fieldPaths: [],
    };
  }

  // The count the classification resolved wins; the user supplies one only
  // where there was none. Preferring the answer would let a stray input
  // silently reinterpret an offer whose unit was never in question.
  const suppliedCount =
    candidate.bundleCount === null ? answer.bundleCount : undefined;
  const bundleCount = candidate.bundleCount ?? answer.bundleCount;

  if (bundleCount === undefined) {
    return {
      ok: false,
      message: "Bitte angeben, für wie viele Stück dieser Preis gilt.",
      fieldPaths: ["bundleCount"],
    };
  }

  const point = tx
    .insert(pricePoints)
    .values({
      productId: product.id,
      timestamp: now,
      source: candidate.merchant,
      url: candidate.url,
      price: toMinorUnits(candidate.price),
      currency: candidate.currency ?? product.currency,
      rawTitle: candidate.title,
      bundleCount,
      unresolvedReason: null,
    })
    .returning({ id: pricePoints.id })
    .get();

  if (candidate.url !== null) {
    upsertMatch(tx, {
      productId: product.id,
      url: candidate.url,
      source: candidate.merchant,
      lastSeen: now,
      decision: "accepted",
      // Only a count the *user* gave. A resolver-derived one would be
      // re-derived identically next run, and storing it would turn a
      // derivation into configuration.
      bundleCount: suppliedCount ?? null,
    });
  }

  const token = answer.learnToken?.trim();
  if (token !== undefined && token !== "") {
    const amended = amendMatchRules(parseSpec(product.specJson), {
      add: token,
    });

    tx.update(products)
      .set({ specJson: serializeSpec(amended) })
      .where(eq(products.id, product.id))
      .run();

    return { ok: true, pricePointId: point.id, learnedToken: token };
  }

  return { ok: true, pricePointId: point.id, learnedToken: null };
}

/**
 * Takes an answer back, undoing everything it caused.
 *
 * Safe to offer as a plain undo precisely because answering sends no
 * notification — there is nothing delivered that cannot be recalled.
 *
 * Reversal is all-or-nothing for the same reason answering is. A partial
 * reversal that reopened the question but left the learned rule in place would
 * be the worst of the available outcomes: the filter would keep deciding
 * offers on grounds the user withdrew, and the only symptom would be offers
 * that stopped appearing.
 */
export function reopenReviewItem(
  db: AppDatabase,
  reviewItemId: number,
): MutationResult {
  try {
    return db.transaction((tx) => {
      const item = tx
        .select()
        .from(reviewItems)
        .where(eq(reviewItems.id, reviewItemId))
        .get();

      if (item === undefined) return REVIEW_NOT_FOUND;
      if (item.status === "open") {
        return {
          ok: false,
          message: "Diese Frage ist noch offen.",
          fieldPaths: [],
        } satisfies MutationResult;
      }

      const candidate = parseCandidate(item.candidateJson);
      if (candidate?.url != null) {
        // The decision goes, not the row's history: an offer with no decision
        // is one the next run classifies again from scratch.
        tx.delete(matches)
          .where(
            and(
              eq(matches.productId, item.productId),
              eq(matches.url, candidate.url),
            ),
          )
          .run();
      }

      if (item.learnedToken !== null) {
        const product = tx
          .select()
          .from(products)
          .where(eq(products.id, item.productId))
          .get();

        if (product !== undefined) {
          const amended = amendMatchRules(parseSpec(product.specJson), {
            remove: item.learnedToken,
          });

          tx.update(products)
            .set({ specJson: serializeSpec(amended) })
            .where(eq(products.id, item.productId))
            .run();
        }
      }

      // Before deleting the price point, not after: the item still references
      // it, and that foreign key is immediate — deleting first fails the whole
      // transaction. Found by testing undo rather than by reading the schema.
      tx.update(reviewItems)
        .set({
          status: "open",
          decision: null,
          decidedAt: null,
          pricePointId: null,
          learnedToken: null,
        })
        .where(eq(reviewItems.id, reviewItemId))
        .run();

      if (item.pricePointId !== null) {
        tx.delete(pricePoints)
          .where(eq(pricePoints.id, item.pricePointId))
          .run();
      }

      return { ok: true } satisfies MutationResult;
    });
  } catch (error) {
    return failure(error);
  }
}

// ---------------------------------------------------------------------------
// Correcting a recorded measurement
// ---------------------------------------------------------------------------

const MEASUREMENT_NOT_FOUND: MutationResult = {
  ok: false,
  message: "Diese Messung gehört nicht zu diesem Produkt.",
  fieldPaths: [],
};

/**
 * Withdraws one measurement from everything derived from price history.
 *
 * **Marked, not deleted.** `alerts.price_point_id` is `NOT NULL ON DELETE
 * CASCADE`, so removing a measurement that triggered an alert would remove the
 * record that a notification was sent — and `review_items.price_point_id` has
 * no `ON DELETE` clause at all, so a delete would additionally have to clear
 * that column first or fail.
 *
 * The product id is part of the condition rather than merely checked. A stale
 * screen must not be able to mark a measurement that has since moved to a
 * different product's history, and expressing it as a condition means the
 * refusal and the write cannot disagree about which row they meant.
 *
 * **Nothing else is touched.** Not the specification, not the match decisions,
 * not the review items, not any alert. In particular this writes no rejected
 * match: "this reading was wrong" and "never show me this offer again" are
 * claims of very different size, and making the second on the user's behalf
 * would hide offers with no visible trace.
 */
export function disregardPricePoint(
  db: AppDatabase,
  productId: number,
  pricePointId: number,
  reason: DisregardReason,
): MutationResult {
  try {
    const changed = db
      .update(pricePoints)
      // One write, so a mark can never exist without the reason that explains
      // why a figure moved.
      .set({ disregardedAt: new Date(), disregardedReason: reason })
      .where(
        and(
          eq(pricePoints.id, pricePointId),
          eq(pricePoints.productId, productId),
        ),
      )
      .returning({ id: pricePoints.id })
      .all();

    return changed.length > 0 ? { ok: true } : MEASUREMENT_NOT_FOUND;
  } catch (error) {
    return failure(error);
  }
}

/**
 * Counts a withdrawn measurement again.
 *
 * Clears both columns together: a reason left behind on a measurement that
 * counts would be a correction nobody can account for, and the next reader to
 * display it would describe a state that no longer exists.
 */
export function reinstatePricePoint(
  db: AppDatabase,
  productId: number,
  pricePointId: number,
): MutationResult {
  try {
    const changed = db
      .update(pricePoints)
      .set({ disregardedAt: null, disregardedReason: null })
      .where(
        and(
          eq(pricePoints.id, pricePointId),
          eq(pricePoints.productId, productId),
        ),
      )
      .returning({ id: pricePoints.id })
      .all();

    return changed.length > 0 ? { ok: true } : MEASUREMENT_NOT_FOUND;
  } catch (error) {
    return failure(error);
  }
}
