/**
 * What the user decides about offers, questions and measurements.
 *
 * Every decision is written down and then applied to everything it touches, in
 * one transaction: the offers, the price history, the open questions. So a page
 * never shows an answer beside figures that know nothing of it.
 *
 * None of this sends a notification. The user is looking at the price, a
 * delivered message cannot be withdrawn, and a second way into alerting would be
 * a second place the rule against repeats has to be right.
 */
import { and, eq, inArray, isNull, ne } from "drizzle-orm";

import { objectionsIn } from "@/lib/match/decide";
import {
  canBeSetAside,
  describeRejection,
  objectionKey,
} from "@/lib/match/filter";
import { modelOf } from "@/lib/match/model";
import { learnableToken, parseUncertainReason } from "@/lib/match/reason";
import { adoptQuestions, settle } from "@/lib/pipeline/settle";
import {
  readStanding,
  situationOf,
  usualPriceFor,
  validReading,
  type Standing,
} from "@/lib/pipeline/situation";
import { refuse, type WriteResult } from "@/lib/refusal";
import { parseCandidate } from "@/lib/review/candidate";
import type { RawOffer } from "@/lib/search/offer";
import { amendMatchRules, serializeSpec } from "@/lib/spec";

import type { AppDatabase, DbExecutor } from "./index";
import {
  answerKey,
  forgetAnswer,
  recordAnswer,
  selectOffers,
  type FoundOffer,
} from "./offers";
import {
  models,
  pricePoints,
  products,
  reviewItems,
  RULED_OUT,
  type DisregardReason,
} from "./schema";

const DONE = { ok: true } as const;
const REVIEW_NOT_FOUND = refuse("Diese Frage gibt es nicht mehr.");
const OFFER_NOT_FOUND = refuse("Dieses Angebot gibt es hier nicht mehr.");
const MEASUREMENT_NOT_FOUND = refuse(
  "Diese Messung gehört nicht zu diesem Produkt.",
);

/** All of it or nothing: a refusal is returned before anything is written. */
function decide(
  db: AppDatabase,
  write: (tx: DbExecutor) => WriteResult,
): WriteResult {
  try {
    return db.transaction(write);
  } catch (error) {
    return refuse(error instanceof Error ? error.message : String(error));
  }
}

/** Applies what was just written to everything it touches. */
function apply(tx: DbExecutor, productId: number): WriteResult {
  const standing = readStanding(tx, productId);
  if (standing !== null) settle(tx, standing);
  return DONE;
}

type Identity = Pick<RawOffer, "url" | "merchant" | "rawTitle">;

/** What a question was asked about, as far as it can be read. */
function askedAbout(item: { candidateJson: string }): Identity | null {
  const asked = parseCandidate(item.candidateJson);
  return (
    asked && {
      url: asked.url,
      merchant: asked.merchant,
      rawTitle: asked.title ?? "",
    }
  );
}

/**
 * Removes answers to earlier questions about the same offer. Taken back later,
 * they would take the newer decision with them.
 */
function dropAnswered(
  tx: DbExecutor,
  productId: number,
  key: string,
  except?: number,
): void {
  const answered = tx
    .select()
    .from(reviewItems)
    .where(
      and(
        eq(reviewItems.productId, productId),
        eq(reviewItems.status, "resolved"),
      ),
    )
    .all();
  for (const item of answered) {
    const offer = askedAbout(item);
    if (item.id !== except && offer !== null && answerKey(offer) === key) {
      tx.delete(reviewItems).where(eq(reviewItems.id, item.id)).run();
    }
  }
}

// ---------------------------------------------------------------------------
// Offers
// ---------------------------------------------------------------------------

/** An offer on the product's page, or the one behind a measurement. */
export type OfferRef = { offerId: number } | { pricePointId: number };

function findOffer(
  tx: DbExecutor,
  productId: number,
  ref: OfferRef,
): Identity | null {
  if ("offerId" in ref) {
    const found = selectOffers(tx, productId).find(
      ({ id }) => id === ref.offerId,
    );
    return found?.offer ?? null;
  }
  const point = tx
    .select()
    .from(pricePoints)
    .where(
      and(
        eq(pricePoints.id, ref.pricePointId),
        eq(pricePoints.productId, productId),
      ),
    )
    .get();
  return point === undefined
    ? null
    : {
        url: point.url,
        merchant: point.source,
        rawTitle: point.rawTitle ?? "",
      };
}

const NO = { decision: "rejected", bundleCount: null, settled: null } as const;

/**
 * Says that an offer is not this product, now and in every run that follows.
 *
 * What the rules accept they accept again tomorrow. Withdrawing a single
 * measurement does not end that, and because the withdrawn one no longer counts
 * as announced, the same wrong price was announced once more every day.
 */
export function excludeOffer(
  db: AppDatabase,
  productId: number,
  ref: OfferRef,
  now = new Date(),
): WriteResult {
  return decide(db, (tx) => {
    const offer = findOffer(tx, productId, ref);
    if (offer === null) return OFFER_NOT_FOUND;

    recordAnswer(tx, productId, offer, NO, now);
    dropAnswered(tx, productId, answerKey(offer));
    return apply(tx, productId);
  });
}

/** Leaves an offer to the rules again, whatever was said about it. */
export function resetOffer(
  db: AppDatabase,
  productId: number,
  ref: OfferRef,
): WriteResult {
  return decide(db, (tx) => {
    const offer = findOffer(tx, productId, ref);
    if (offer === null) return OFFER_NOT_FOUND;

    forgetAnswer(tx, productId, answerKey(offer));
    dropAnswered(tx, productId, answerKey(offer));
    return apply(tx, productId);
  });
}

/**
 * Records that an offer is the product, and sets aside what is held against it
 * today. What may be held against it tomorrow is not covered: nobody has seen
 * it yet.
 */
function accept(
  tx: DbExecutor,
  standing: Standing,
  /** All of them: what is usual is held against a price as well. */
  found: readonly FoundOffer[],
  row: FoundOffer,
  bundleCount: number | undefined,
  now: Date,
): WriteResult {
  const { offer } = row;
  const situation = situationOf(
    standing,
    offer,
    validReading(standing.spec, row),
    usualPriceFor(standing, found, now),
  );
  const { rejections, doubts } = objectionsIn(situation);

  const lasting = rejections.find((reason) => !canBeSetAside(reason));
  if (lasting !== undefined) {
    return refuse(
      `${describeRejection(lasting)}. Damit lässt sich der Preis nicht vergleichen.`,
    );
  }

  // Asked for only where the title does not say. It is the better witness while
  // it does, and a stray input must not reinterpret it.
  const unclear =
    offer.price !== null &&
    !offer.severalPrices &&
    situation.resolution.verdict === "unknown";
  if (unclear && bundleCount === undefined) {
    return refuse(
      "Bitte angeben, für wie viele Stück dieser Preis gilt.",
      "bundleCount",
    );
  }

  recordAnswer(
    tx,
    standing.product.id,
    offer,
    {
      decision: "accepted",
      bundleCount: unclear ? (bundleCount ?? null) : null,
      settled: new Set([...rejections, ...doubts].map(objectionKey)),
    },
    now,
  );
  return DONE;
}

/** Takes an offer in that a rule, the assistant or the user had turned away. */
export function acceptOffer(
  db: AppDatabase,
  productId: number,
  offerId: number,
  bundleCount?: number,
  now = new Date(),
): WriteResult {
  return decide(db, (tx) => {
    const standing = readStanding(tx, productId);
    const found = selectOffers(tx, productId);
    const row = found.find(({ id }) => id === offerId);
    if (standing === null || row === undefined) return OFFER_NOT_FOUND;

    const accepted = accept(tx, standing, found, row, bundleCount, now);
    if (!accepted.ok) return accepted;
    dropAnswered(tx, productId, answerKey(row.offer));
    return apply(tx, productId);
  });
}

// ---------------------------------------------------------------------------
// Models
// ---------------------------------------------------------------------------

/** Takes every offer of a model out, or lets them back in. */
export function setModelExcluded(
  db: AppDatabase,
  productId: number,
  modelKey: string,
  excluded: boolean,
): WriteResult {
  return decide(db, (tx) => {
    const standing = readStanding(tx, productId);
    const row = selectOffers(tx, productId).find(
      (offer) => offer.modelKey === modelKey,
    );
    const model =
      standing && row
        ? modelOf(standing.spec, row.offer, validReading(standing.spec, row))
        : null;
    if (model === null) return refuse("Dieses Modell gibt es hier nicht mehr.");

    tx.insert(models)
      .values({ productId, key: modelKey, name: model.name, excluded })
      .onConflictDoUpdate({
        target: [models.productId, models.key],
        set: { excluded },
      })
      .run();
    return apply(tx, productId);
  });
}

// ---------------------------------------------------------------------------
// Questions
// ---------------------------------------------------------------------------

export interface Confirmation {
  /** Required only where the title leaves open what the price covers. */
  bundleCount?: number;
  /**
   * Opt-in: make the word this question was about a required term, so the
   * filter decides offers like this one without asking again. Which word is
   * read from the stored question, never from the caller.
   */
  learn?: boolean;
}

/** Says of the offer behind a question that it is the product. */
export function confirmReviewItem(
  db: AppDatabase,
  reviewItemId: number,
  { bundleCount, learn = false }: Confirmation = {},
  now = new Date(),
): WriteResult {
  return decide(db, (tx) => {
    const item = tx
      .select()
      .from(reviewItems)
      .where(eq(reviewItems.id, reviewItemId))
      .get();
    if (item === undefined) return REVIEW_NOT_FOUND;
    if (item.status === "resolved") {
      return refuse("Diese Frage wurde bereits beantwortet.");
    }
    const { productId } = item;

    const asked = askedAbout(item);
    if (asked === null) {
      return refuse("Das gespeicherte Angebot ist nicht lesbar.");
    }
    const key = answerKey(asked);

    adoptQuestions(tx, productId);
    const standing = readStanding(tx, productId);
    const found = selectOffers(tx, productId);
    const row = found.find(({ offer }) => answerKey(offer) === key);
    if (standing === null || row === undefined) return OFFER_NOT_FOUND;

    const token = learn
      ? learnableToken(
          parseUncertainReason(item.reasonRule, item.reasonDetail),
          row.offer.rawTitle,
        )
      : null;
    if (learn && token === null) {
      return refuse("Aus dieser Antwort lässt sich keine Regel ableiten.");
    }

    const accepted = accept(tx, standing, found, row, bundleCount, now);
    if (!accepted.ok) return accepted;

    // A term that was there already is not this answer's doing, and taking the
    // answer back must not remove it.
    const learnedToken =
      token !== null && !standing.spec.matchRules.mustInclude.includes(token)
        ? token
        : null;
    if (learnedToken !== null) changeRule(tx, standing, { add: learnedToken });

    tx.update(reviewItems)
      .set({
        status: "resolved",
        decision: "confirmed",
        decidedAt: now,
        learnedToken,
      })
      .where(eq(reviewItems.id, reviewItemId))
      .run();
    dropAnswered(tx, productId, key, reviewItemId);
    return apply(tx, productId);
  });
}

function changeRule(
  tx: DbExecutor,
  { product, spec }: Standing,
  change: Parameters<typeof amendMatchRules>[1],
): void {
  tx.update(products)
    .set({ specJson: serializeSpec(amendMatchRules(spec, change)) })
    .where(eq(products.id, product.id))
    .run();
}

/**
 * Says of several offers at once that they are something else. Of those that
 * are given and no other: a question that arrived in the meantime was on no
 * screen.
 */
export function rejectReviewItems(
  db: AppDatabase,
  ids: readonly number[],
  now = new Date(),
): WriteResult {
  return decide(db, (tx) => {
    const open = tx
      .select()
      .from(reviewItems)
      .where(
        and(inArray(reviewItems.id, [...ids]), eq(reviewItems.status, "open")),
      )
      .all();
    if (open.length === 0) return REVIEW_NOT_FOUND;

    for (const item of open) {
      const asked = askedAbout(item);
      if (asked === null) continue;
      recordAnswer(tx, item.productId, asked, NO, now);
      tx.update(reviewItems)
        .set({ status: "resolved", decision: "rejected", decidedAt: now })
        .where(eq(reviewItems.id, item.id))
        .run();
      dropAnswered(tx, item.productId, answerKey(asked), item.id);
    }
    return applyToEach(tx, open);
  });
}

/**
 * Takes answers back, undoing everything they caused.
 *
 * All of it, a learned rule included. A question reopened while the rule stayed
 * would leave the filter deciding on grounds the user has withdrawn, and the
 * only symptom would be offers that no longer appear.
 */
export function reopenReviewItems(
  db: AppDatabase,
  ids: readonly number[],
): WriteResult {
  return decide(db, (tx) => {
    const items = tx
      .select()
      .from(reviewItems)
      .where(inArray(reviewItems.id, [...ids]))
      .all();
    if (items.length < new Set(ids).size) return REVIEW_NOT_FOUND;
    if (items.some(({ status }) => status === "open")) {
      return refuse("Diese Frage ist noch offen.");
    }
    if (items.some(({ decision }) => decision === "spec-amended")) {
      return refuse(
        "Diese Frage hat eine Änderung am Produkt erledigt. Zurücknehmen lässt sie sich nur dort.",
      );
    }

    for (const item of items) {
      const asked = askedAbout(item);
      if (asked !== null) forgetAnswer(tx, item.productId, answerKey(asked));

      const standing = readStanding(tx, item.productId);
      if (item.learnedToken !== null && standing !== null) {
        changeRule(tx, standing, { remove: item.learnedToken });
      }

      tx.update(reviewItems)
        .set({
          status: "open",
          decision: null,
          decidedAt: null,
          pricePointId: null,
          learnedToken: null,
        })
        .where(eq(reviewItems.id, item.id))
        .run();
    }
    return applyToEach(tx, items);
  });
}

function applyToEach(
  tx: DbExecutor,
  items: readonly { productId: number }[],
): WriteResult {
  for (const id of new Set(items.map(({ productId }) => productId))) {
    apply(tx, id);
  }
  return DONE;
}

// ---------------------------------------------------------------------------
// Measurements
// ---------------------------------------------------------------------------

/**
 * Withdraws one measurement from everything derived from the price history.
 *
 * **Marked, not deleted.** `alerts.price_point_id` cascades, so removing a
 * measurement that was announced would remove the record that a notification was
 * sent.
 *
 * It says nothing about the offer: „this reading was wrong“ and „never show me
 * this again“ are claims of very different size, and the second is
 * {@link excludeOffer}, the user's to choose.
 */
export function disregardPricePoint(
  db: AppDatabase,
  productId: number,
  pricePointId: number,
  reason: DisregardReason,
): WriteResult {
  return decide(db, (tx) => {
    const changed = tx
      .update(pricePoints)
      // One write, so a mark can never exist without the reason that explains
      // why a figure moved.
      .set({ disregardedAt: new Date(), disregardedReason: reason })
      .where(
        and(
          eq(pricePoints.id, pricePointId),
          eq(pricePoints.productId, productId),
          isNull(pricePoints.disregardedAt),
        ),
      )
      .returning({ id: pricePoints.id })
      .all();
    return changed.length > 0 ? DONE : MEASUREMENT_NOT_FOUND;
  });
}

/** Counts a measurement again that the user had withdrawn. */
export function reinstatePricePoint(
  db: AppDatabase,
  productId: number,
  pricePointId: number,
): WriteResult {
  return decide(db, (tx) => {
    const changed = tx
      .update(pricePoints)
      .set({ disregardedAt: null, disregardedReason: null })
      .where(
        and(
          eq(pricePoints.id, pricePointId),
          eq(pricePoints.productId, productId),
          ne(pricePoints.disregardedReason, RULED_OUT),
        ),
      )
      .returning({ id: pricePoints.id })
      .all();
    // The rules may have changed since.
    return changed.length > 0 ? apply(tx, productId) : MEASUREMENT_NOT_FOUND;
  });
}
