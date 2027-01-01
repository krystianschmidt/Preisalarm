/**
 * Brings what is on record about a product into step with what is known about
 * it: its specification, the user's answers, what the assistant has read.
 *
 * Called at the end of a search, after an edit, after an answer and when the
 * worker starts. So a changed rule applies at once, without another search, and
 * to the past as well: a price that belonged to the wrong device disappears
 * from the history, and comes back if the rule is taken back.
 *
 * It asks nobody and spends nothing, and doing it twice changes nothing.
 */
import { and, eq, inArray, ne } from "drizzle-orm";

import type { AppDatabase, DbExecutor } from "@/db/index";
import {
  answerKey,
  recordSightings,
  selectOffers,
  type FoundOffer,
} from "@/db/offers";
import {
  offers,
  pricePoints,
  products,
  reviewItems,
  RULED_OUT,
  type PricePointRow,
} from "@/db/schema";
import type { OfferReading } from "@/lib/assistant/reading";
import { decideOffer, type Decision } from "@/lib/match/decide";
import {
  describeRejection,
  describeUncertainty,
  type UncertainReason,
} from "@/lib/match/filter";
import { modelOf } from "@/lib/match/model";
import { serializeUncertainReason } from "@/lib/match/reason";
import { asMinorUnits, fromMinorUnits, toMinorUnits } from "@/lib/price/money";
import type { UsualPrice } from "@/lib/price/usual";
import { parseCandidate, serializeCandidate } from "@/lib/review/candidate";
import {
  anOffer,
  listingKey,
  totalPriceOf,
  type RawOffer,
} from "@/lib/search/offer";

import {
  readStanding,
  situationOf,
  usualPriceFor,
  validReading,
  type Standing,
} from "./situation";

// ---------------------------------------------------------------------------
// Settling
// ---------------------------------------------------------------------------

export interface Settled {
  row: FoundOffer;
  reading: OfferReading | null;
  decision: Decision;
}

export interface Settlement {
  offers: Settled[];
  /** Measurements written. */
  pricePoints: number;
  /** Questions newly asked. */
  questions: number;
}

export function settle(
  tx: DbExecutor,
  standing: Standing,
  now = new Date(),
): Settlement {
  const { product, spec } = standing;
  adoptQuestions(tx, product.id);

  const rows = selectOffers(tx, product.id);
  const usual = usualPriceFor(standing, rows, now);
  const settled = rows.map((row): Settled => {
    const reading = validReading(spec, row);
    const decision = decideOffer(
      situationOf(standing, row.offer, reading, usual),
    );
    storeDecision(tx, row, decision, modelOf(spec, row.offer, reading)?.key);
    return { row, reading, decision };
  });

  const { written, measured } = settlePrices(tx, standing, usual, settled);
  forgetOld(tx, settled, measured, now);

  return {
    offers: settled,
    pricePoints: written,
    questions: settleQuestions(tx, product.id, settled, now),
  };
}

/**
 * The same for every product that is still watched. A new version may have
 * brought other rules, and what it cannot believe should not stand there as the
 * best price until the next search.
 *
 * Returns what went wrong, by product. One that cannot be read does not keep
 * the others from it.
 */
export function settleAll(db: AppDatabase): string[] {
  return db
    .select({ id: products.id, title: products.title })
    .from(products)
    .where(ne(products.status, "done"))
    .all()
    .flatMap(({ id, title }) => {
      try {
        db.transaction(
          (tx) => {
            const standing = readStanding(tx, id);
            if (standing !== null) settle(tx, standing);
          },
          { behavior: "immediate" },
        );
        return [];
      } catch (error) {
        return [
          `${title}: ${error instanceof Error ? error.message : String(error)}`,
        ];
      }
    });
}

/** The rule and its wording, as they stand beside the offer. */
function groundsOf(
  decision: Decision,
  { page }: RawOffer,
): {
  rule: string | null;
  reason: string | null;
} {
  switch (decision.verdict) {
    case "match":
      return { rule: null, reason: null };
    case "listed":
      return decision.doubt === null
        ? { rule: null, reason: null }
        : {
            rule: decision.doubt.rule,
            reason: describeUncertainty(decision.doubt, page),
          };
    case "question":
      return {
        rule: decision.reason.rule,
        reason: describeUncertainty(decision.reason, page),
      };
    case "rejected":
      return {
        rule: decision.reason.rule,
        reason: describeRejection(decision.reason),
      };
    case "excluded":
      return {
        rule: decision.scope,
        reason:
          decision.scope === "offer"
            ? "Von dir ausgeschlossen"
            : "Das Modell hast du ausgeschlossen",
      };
  }
}

function storeDecision(
  tx: DbExecutor,
  row: FoundOffer,
  decision: Decision,
  modelKey: string | undefined,
): void {
  const next = {
    verdict: decision.verdict,
    ...groundsOf(decision, row.offer),
    bundleCount: "bundleCount" in decision ? decision.bundleCount : null,
    modelKey: modelKey ?? null,
  };
  const changed = (Object.keys(next) as (keyof typeof next)[]).some(
    (field) => next[field] !== row[field],
  );
  if (changed) {
    tx.update(offers).set(next).where(eq(offers.id, row.id)).run();
  }
}

// ---------------------------------------------------------------------------
// The price history
// ---------------------------------------------------------------------------

/** SQLite takes a limited number of values per statement. */
const AT_ONCE = 500;

function inPortions(ids: readonly number[], apply: (ids: number[]) => void) {
  for (let from = 0; from < ids.length; from += AT_ONCE) {
    apply(ids.slice(from, from + AT_ONCE));
  }
}

/** The offer a measurement was made of, as far as it can still be told. */
function offerBehind(
  point: PricePointRow,
  title: string,
  known: Settled | undefined,
): RawOffer {
  const now = known?.row.offer;
  return {
    ...(now ?? anOffer({ rawTitle: title })),
    rawTitle: title,
    page: now?.rawTitle === title ? now.page : null,
    price: fromMinorUnits(asMinorUnits(point.price)),
    // Already part of the price.
    shipping: null,
    currency: point.currency,
    secondHand: point.secondHand ?? now?.secondHand ?? false,
    monthlyRate: false,
    severalPrices: false,
  };
}

/**
 * Writes the measurements that are due, and decides about every earlier one
 * whether it still counts.
 *
 * Each is judged by what it says itself. What stands behind an address changes:
 * the last new item is sold and a used one takes its place, and yesterday's
 * price was right all the same. What the user withdrew stays withdrawn.
 */
function settlePrices(
  tx: DbExecutor,
  standing: Standing,
  usual: UsualPrice,
  settled: readonly Settled[],
): { written: number; measured: ReadonlySet<string> } {
  const { product } = standing;
  const byKey = new Map(settled.map((entry) => [entry.row.key, entry]));

  const history = tx
    .select()
    .from(pricePoints)
    .where(eq(pricePoints.productId, product.id))
    .all();

  const measured = new Set<string>();
  const moments = new Set<string>();
  const verdicts = new Map<string, boolean>();
  const mark: number[] = [];
  const lift: number[] = [];

  for (const point of history) {
    const title = point.rawTitle ?? "";
    const key = listingKey({
      merchant: point.source,
      url: point.url,
      rawTitle: title,
    });
    measured.add(key);
    moments.add(`${key}@${point.timestamp.getTime()}`);

    const ruledOut = point.disregardedReason === RULED_OUT;
    if (point.disregardedAt !== null && !ruledOut) continue;
    // From before titles or counts were kept. There is nothing to judge by.
    if (point.rawTitle === null || point.bundleCount === null) continue;

    const same = JSON.stringify([
      key,
      title,
      point.price,
      point.currency,
      point.secondHand,
    ]);
    let counts = verdicts.get(same);
    if (counts === undefined) {
      const known = byKey.get(key);
      const reading =
        known?.row.offer.rawTitle === title ? known.reading : null;
      const offer = offerBehind(point, title, known);
      counts =
        decideOffer(
          situationOf(
            standing,
            { ...offer, merchant: point.source, url: point.url },
            reading,
            usual,
          ),
        ).verdict === "match";
      verdicts.set(same, counts);
    }

    if (counts && ruledOut) lift.push(point.id);
    if (!counts && !ruledOut) mark.push(point.id);
  }

  inPortions(mark, (ids) => {
    tx.update(pricePoints)
      .set({ disregardedAt: new Date(), disregardedReason: RULED_OUT })
      .where(inArray(pricePoints.id, ids))
      .run();
  });
  inPortions(lift, (ids) => {
    tx.update(pricePoints)
      .set({ disregardedAt: null, disregardedReason: null })
      .where(inArray(pricePoints.id, ids))
      .run();
  });

  let written = 0;
  for (const { row, decision } of settled) {
    const price = totalPriceOf(row.offer);
    if (
      decision.verdict !== "match" ||
      price === null ||
      !row.isCurrent ||
      moments.has(`${row.key}@${row.lastSeen.getTime()}`)
    ) {
      continue;
    }
    const { merchant, url, shipping, secondHand, currency, rawTitle } =
      row.offer;
    tx.insert(pricePoints)
      .values({
        productId: product.id,
        // When it was seen, which is not now when a rule was changed.
        timestamp: row.lastSeen,
        source: merchant,
        url,
        price: toMinorUnits(price),
        shipping: shipping === null ? null : toMinorUnits(shipping),
        secondHand,
        currency: currency ?? product.currency,
        rawTitle,
        bundleCount: decision.bundleCount,
        unresolvedReason: null,
      })
      .run();
    measured.add(row.key);
    written += 1;
  }

  return { written, measured };
}

/** How long an offer that is gone and was never measured stays on record. */
const KEPT_MS = 60 * 24 * 60 * 60 * 1000;

function forgetOld(
  tx: DbExecutor,
  settled: readonly Settled[],
  measured: ReadonlySet<string>,
  now: Date,
): void {
  const old = settled
    .filter(
      ({ row }) =>
        !row.isCurrent &&
        !measured.has(row.key) &&
        now.getTime() - row.lastSeen.getTime() > KEPT_MS,
    )
    .map(({ row }) => row.id);
  inPortions(old, (ids) => {
    tx.delete(offers).where(inArray(offers.id, ids)).run();
  });
}

// ---------------------------------------------------------------------------
// Questions
// ---------------------------------------------------------------------------

const openQuestions = (tx: DbExecutor, productId: number) =>
  tx
    .select()
    .from(reviewItems)
    .where(
      and(eq(reviewItems.productId, productId), eq(reviewItems.status, "open")),
    )
    .all()
    .flatMap((item) => {
      const asked = parseCandidate(item.candidateJson);
      return asked === null
        ? []
        : [{ item, asked: { ...asked, rawTitle: asked.title ?? "" } }];
    });

/**
 * Puts the offer behind an open question on record, where only the question is.
 * They were asked before offers were kept, and are answered like any other.
 */
export function adoptQuestions(tx: DbExecutor, productId: number): void {
  const open = openQuestions(tx, productId);
  if (open.length === 0) return;
  const known = new Set(
    selectOffers(tx, productId).map(({ offer }) => answerKey(offer)),
  );

  for (const { item, asked } of open) {
    if (known.has(answerKey(asked))) continue;
    const { rawTitle, price, currency, merchant, url, secondHand } = asked;
    recordSightings(
      tx,
      productId,
      [
        {
          offer: anOffer({
            rawTitle,
            price,
            currency,
            merchant,
            url,
            secondHand,
          }),
          reading: null,
          readFor: null,
        },
      ],
      item.createdAt,
    );
  }
}

/** A question about an offer, as it is stored. */
function questionAbout(row: FoundOffer, reason: UncertainReason) {
  const { rawTitle, currency, merchant, url, secondHand } = row.offer;
  const stored = serializeUncertainReason(reason);
  return {
    candidateJson: serializeCandidate({
      title: rawTitle,
      price: totalPriceOf(row.offer),
      currency,
      merchant,
      url,
      secondHand,
    }),
    // Both, deliberately. `question` is the wording the user was actually
    // shown and must survive later changes to the phrasing; the structured
    // reason is the part code can compare.
    question: describeUncertainty(reason, row.offer.page),
    reasonRule: stored.rule,
    reasonDetail: stored.detail,
  };
}

/**
 * Keeps one open question for every page nobody can decide about, and none
 * besides: one that a changed rule has answered, or whose offer is gone, is not
 * worth anybody's time.
 */
function settleQuestions(
  tx: DbExecutor,
  productId: number,
  settled: readonly Settled[],
  now: Date,
): number {
  const wanted = new Map<string, ReturnType<typeof questionAbout>>();
  for (const { row, decision } of settled) {
    const key = answerKey(row.offer);
    if (row.isCurrent && decision.verdict === "question" && !wanted.has(key)) {
      wanted.set(key, questionAbout(row, decision.reason));
    }
  }

  for (const { item, asked } of openQuestions(tx, productId)) {
    const key = answerKey(asked);
    const next = wanted.get(key);

    if (next === undefined) {
      tx.delete(reviewItems).where(eq(reviewItems.id, item.id)).run();
      continue;
    }
    wanted.delete(key);

    if (
      item.question !== next.question ||
      item.candidateJson !== next.candidateJson ||
      item.reasonRule !== next.reasonRule ||
      item.reasonDetail !== next.reasonDetail
    ) {
      tx.update(reviewItems).set(next).where(eq(reviewItems.id, item.id)).run();
    }
  }

  for (const question of wanted.values()) {
    tx.insert(reviewItems)
      .values({ ...question, productId, status: "open", createdAt: now })
      .run();
  }
  return wanted.size;
}
