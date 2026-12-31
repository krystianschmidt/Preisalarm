/**
 * The write path.
 *
 * Every mutation returns an explicit result rather than signalling only by
 * throwing: a Server Action that throws tends to surface as a silent no-op,
 * and the caller needs something to render.
 */
import { and, eq, inArray, isNull, type SQL } from "drizzle-orm";

import { isDiscriminating, type UncertainReason } from "@/lib/match/filter";
import { learnableToken, parseUncertainReason } from "@/lib/match/reason";
import { offerKey } from "@/lib/offer-key";
import { toMinorUnits } from "@/lib/price/money";
import { refuse, type Refusal } from "@/lib/refusal";
import { parseCandidate, type ReviewCandidate } from "@/lib/review/candidate";
import type { SearchInterval } from "@/lib/schedule";
import { guardSpec } from "@/lib/spec-guard";
import {
  amendMatchRules,
  amendSpec,
  filterInputChanged,
  parseSpec,
  serializeSpec,
  SpecValidationError,
  type ProductSpec,
  type SpecPatch,
} from "@/lib/spec";

import type { AppDatabase, DbExecutor } from "./index";
import { requestJob } from "./jobs";
import {
  forgetDecision,
  forgetDecisions,
  recordAnswer,
  selectActiveProducts,
} from "./queries";
import {
  alerts,
  OFFER_EXCLUDED,
  pricePoints,
  products,
  reviewItems,
  type DisregardReason,
  type ProductRow,
} from "./schema";

export type MutationResult = { ok: true } | Refusal;

const NOT_FOUND = refuse("Produkt nicht gefunden.");

function failure(error: unknown): Refusal {
  if (error instanceof SpecValidationError) {
    return refuse(error.message, ...error.fieldPaths);
  }
  return refuse(error instanceof Error ? error.message : String(error));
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

/** Which of the planned runs search this product. */
export function setSearchInterval(
  db: AppDatabase,
  productId: number,
  searchInterval: SearchInterval,
): MutationResult {
  const changed = db
    .update(products)
    .set({ searchInterval })
    .where(eq(products.id, productId))
    .returning({ id: products.id })
    .all();

  return changed.length > 0 ? { ok: true } : NOT_FOUND;
}

/** Asks the worker to search this product now, whatever its plan says. */
export function requestSearch(
  db: AppDatabase,
  productId: number,
): MutationResult {
  const product = db
    .select({ status: products.status })
    .from(products)
    .where(eq(products.id, productId))
    .get();

  if (product === undefined) return NOT_FOUND;
  if (product.status !== "active") {
    return refuse("Das Produkt ist pausiert. Setze es fort, um zu suchen.");
  }
  requestJob(db, { kind: "search", productId });
  return { ok: true };
}

export function requestSearchOfAll(db: AppDatabase): MutationResult {
  if (selectActiveProducts(db).length === 0) {
    return refuse("Es gibt kein aktives Produkt.");
  }
  requestJob(db, { kind: "search", productId: null });
  return { ok: true };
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
 *     the filter reads has changed. They answered a question this specification
 *     may no longer ask, or may ask differently. Kept, a rejection would hide an
 *     offer the user just asked to see, and an acceptance would settle a doubt
 *     the user was never shown — both invisibly. An excluded offer stays out.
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
      const amended = amendSpec(
        before,
        // An amount that names no currency is meant in the one the product is
        // tracked in, not in the specification's general default.
        patch.priceThreshold
          ? {
              ...patch,
              priceThreshold: {
                currency: row.currency,
                ...patch.priceThreshold,
              },
            }
          : patch,
      );

      // The rules Zod cannot express — an uncheckable required attribute key
      // above all, which would turn every future offer into a question no
      // answer can settle.
      const guarded = guardSpec(amended);
      if (!guarded.ok) return guarded;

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
        forgetDecisions(tx, productId);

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
  next: Exclude<SpecPatch["priceThreshold"], undefined>,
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
): { ok: true; productId: number } | Refusal {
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

      return { ok: true as const, productId: row.id };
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

const REVIEW_NOT_FOUND = refuse("Diese Frage gibt es nicht mehr.");
const ALREADY_ANSWERED = refuse("Diese Frage wurde bereits beantwortet.");

export interface ReviewAnswer {
  decision: "confirmed" | "rejected";
  /**
   * Required only when the stored candidate has no bundle count — that is, when
   * the price unit was the thing in doubt.
   */
  bundleCount?: number;
  /**
   * Opt-in: make the word this question was about a required term, so the
   * filter decides offers like this one without asking again. Which word is
   * read from the stored question, never from the caller.
   */
  learn?: boolean;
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
        return refuse("Das gespeicherte Angebot ist nicht lesbar.");
      }

      let pricePointId: number | null = null;
      let learnedToken: string | null = null;

      if (answer.decision === "confirmed") {
        const confirmed = confirmCandidate(tx, {
          product,
          candidate,
          reason: parseUncertainReason(item.reasonRule, item.reasonDetail),
          answer,
          seenAt: item.createdAt,
          now,
        });
        if (!confirmed.ok) return confirmed;

        pricePointId = confirmed.pricePointId;
        learnedToken = confirmed.learnedToken;
      } else if (candidate.url !== null) {
        // Rejection is recorded as a match so later runs skip the offer
        // entirely. Without a URL there is no stable identity to record
        // against, so the answer closes the question and nothing more.
        recordAnswer(tx, {
          productId: product.id,
          url: candidate.url,
          source: candidate.merchant,
          lastSeen: now,
          decision: "rejected",
          bundleCount: null,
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
    product: ProductRow;
    candidate: ReviewCandidate;
    reason: UncertainReason | null;
    answer: ReviewAnswer;
    /** When the run read this price — not when somebody got round to it. */
    seenAt: Date;
    now: Date;
  },
): ConfirmResult {
  const { product, candidate, reason, answer, seenAt, now } = args;

  if (candidate.price === null) {
    return refuse(
      "Das Angebot hat keinen Preis — es kann nicht bestätigt werden.",
    );
  }

  // The count the classification resolved wins; the user supplies one only
  // where there was none. Preferring the answer would let a stray input
  // silently reinterpret an offer whose unit was never in question.
  const suppliedCount =
    candidate.bundleCount === null ? answer.bundleCount : undefined;
  const bundleCount = candidate.bundleCount ?? answer.bundleCount;

  if (bundleCount === undefined) {
    return refuse(
      "Bitte angeben, für wie viele Stück dieser Preis gilt.",
      "bundleCount",
    );
  }

  const token = answer.learn
    ? learnableToken(reason, candidate.title ?? "")
    : null;
  if (answer.learn && token === null) {
    return refuse("Aus dieser Antwort lässt sich keine Regel ableiten.");
  }

  const point = tx
    .insert(pricePoints)
    .values({
      productId: product.id,
      // The run's own moment, which its other price points carry too. The
      // offer then competes with them instead of posing as a later run, and a
      // question answered a week late does not become today's price.
      timestamp: seenAt,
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
    recordAnswer(tx, {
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

  const spec = parseSpec(product.specJson);
  // A term that was there already is not this answer's doing, and taking the
  // answer back must not remove it.
  if (token === null || spec.matchRules.mustInclude.includes(token)) {
    return { ok: true, pricePointId: point.id, learnedToken: null };
  }

  tx.update(products)
    .set({ specJson: serializeSpec(amendMatchRules(spec, { add: token })) })
    .where(eq(products.id, product.id))
    .run();

  return { ok: true, pricePointId: point.id, learnedToken: token };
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
        return refuse("Diese Frage ist noch offen.");
      }
      if (item.decision === "spec-amended") {
        return refuse(
          "Diese Frage hat eine Änderung am Produkt erledigt. Zurücknehmen lässt sie sich nur dort.",
        );
      }

      const candidate = parseCandidate(item.candidateJson);
      if (candidate?.url != null) {
        forgetDecision(tx, item.productId, candidate.url);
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
        const written = eq(pricePoints.id, item.pricePointId);
        const announced = tx
          .select({ id: alerts.id })
          .from(alerts)
          .where(eq(alerts.pricePointId, item.pricePointId))
          .get();

        // Deleting the measurement would delete the record of a notification
        // that was sent. It stops counting instead.
        if (announced === undefined) {
          tx.delete(pricePoints).where(written).run();
        } else {
          tx.update(pricePoints)
            .set({ disregardedAt: new Date(), disregardedReason: "other" })
            .where(written)
            .run();
        }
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

const MEASUREMENT_NOT_FOUND = refuse(
  "Diese Messung gehört nicht zu diesem Produkt.",
);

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
 * would hide offers with no visible trace. It is {@link excludeOffer}, and the
 * user's to choose.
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

// ---------------------------------------------------------------------------
// Excluding an offer
// ---------------------------------------------------------------------------

/**
 * Says that an offer is not this product, for this run and all that follow.
 *
 * What the filter accepts it accepts again tomorrow. Withdrawing a measurement
 * does not end that, and because the withdrawn one no longer counts as
 * announced, the same wrong price was announced once more every day.
 *
 * The decision and the measurements change together or not at all. A decision
 * alone would leave the figures resting on an offer nobody measures any more.
 */
export function excludeOffer(
  db: AppDatabase,
  productId: number,
  pricePointId: number,
  now: Date = new Date(),
): MutationResult {
  return decideAboutOffer(db, productId, pricePointId, (tx, offer, its) => {
    recordAnswer(tx, { ...offer, lastSeen: now, decision: "rejected" });
    tx.update(pricePoints)
      .set({ disregardedAt: now, disregardedReason: OFFER_EXCLUDED })
      // One withdrawn before keeps the reason it was given.
      .where(and(its, isNull(pricePoints.disregardedAt)))
      .run();
  });
}

/**
 * Lifts an exclusion: the offer is measured again, and what it took out of the
 * history counts again.
 */
export function readmitOffer(
  db: AppDatabase,
  productId: number,
  pricePointId: number,
  now: Date = new Date(),
): MutationResult {
  return decideAboutOffer(db, productId, pricePointId, (tx, offer, its) => {
    recordAnswer(tx, { ...offer, lastSeen: now, decision: "accepted" });
    tx.update(pricePoints)
      .set({ disregardedAt: null, disregardedReason: null })
      .where(and(its, eq(pricePoints.disregardedReason, OFFER_EXCLUDED)))
      .run();
  });
}

/** Finds the offer behind a measurement and applies a decision about it. */
function decideAboutOffer(
  db: AppDatabase,
  productId: number,
  pricePointId: number,
  apply: (
    tx: DbExecutor,
    offer: { productId: number; url: string; source: string | null },
    /** Every measurement of it. */
    its: SQL,
  ) => void,
): MutationResult {
  try {
    return db.transaction((tx) => {
      const points = tx
        .select({
          id: pricePoints.id,
          url: pricePoints.url,
          source: pricePoints.source,
        })
        .from(pricePoints)
        .where(eq(pricePoints.productId, productId))
        .all();

      const chosen = points.find(({ id }) => id === pricePointId);
      if (chosen === undefined) return MEASUREMENT_NOT_FOUND;
      const { url, source } = chosen;
      if (url === null) {
        return refuse(
          "Dieses Angebot hat keinen Link, an dem es sich wiedererkennen ließe.",
        );
      }

      const its = points
        .filter((point) => point.url && offerKey(point.url) === offerKey(url))
        .map(({ id }) => id);

      apply(tx, { productId, url, source }, inArray(pricePoints.id, its));
      return { ok: true } satisfies MutationResult;
    });
  } catch (error) {
    return failure(error);
  }
}
