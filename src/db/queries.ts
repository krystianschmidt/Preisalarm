/**
 * The few operations whose semantics are specified rather than incidental.
 *
 * Deliberately not a repository layer: a plain read stays where it is needed.
 * These carry behaviour that would be easy to get subtly wrong at each call
 * site.
 */
import {
  and,
  asc,
  count,
  eq,
  getTableColumns,
  isNotNull,
  isNull,
  max,
} from "drizzle-orm";

import type { AppDatabase, DbExecutor } from "./index";
import {
  matches,
  pricePoints,
  products,
  runProductOutcomes,
  type ProductRow,
} from "./schema";

interface OfferSighting {
  productId: number;
  url: string;
  source: string | null;
  lastSeen: Date;
}

/**
 * Records that the filter accepted an offer, without ever creating a second
 * row for the same product and URL.
 *
 * Seeing a known offer again refreshes `lastSeen` and leaves the recorded
 * decision intact: a user's answer about this offer outranks anything a later
 * run concludes about it.
 */
export function recordAcceptedOffer(
  db: DbExecutor,
  sighting: OfferSighting,
): void {
  db.insert(matches)
    .values({ ...sighting, decision: "accepted" })
    .onConflictDoUpdate({
      target: [matches.productId, matches.url],
      set: { lastSeen: sighting.lastSeen },
    })
    .run();
}

/**
 * Records what the user answered about an offer.
 *
 * Replaces whatever was on record. The filter may have accepted the same offer
 * on an earlier day, and an answer that only refreshed that row would be shown
 * as given and never take effect.
 */
export function recordAnswer(
  db: DbExecutor,
  answer: OfferSighting & {
    decision: "accepted" | "rejected";
    /**
     * Only a count the *user* supplied. Null means "resolve it the usual way" —
     * never zero, never a default.
     */
    bundleCount: number | null;
  },
): void {
  const { lastSeen, decision, bundleCount } = answer;
  db.insert(matches)
    .values(answer)
    .onConflictDoUpdate({
      target: [matches.productId, matches.url],
      set: { lastSeen, decision, bundleCount },
    })
    .run();
}

/**
 * The decision already on record for one offer of one product, if any — the
 * user's, or an earlier acceptance by the filter.
 *
 * This is what makes a review answer stick. Deduplicating only against *open*
 * review items was sufficient while nothing could be answered; once it can,
 * an answered item leaves no open row, the next run finds nothing to suppress
 * it, and the question returns — so the more diligently the queue is worked
 * through, the faster it refills.
 */
export function findDecidedMatch(
  db: DbExecutor,
  productId: number,
  url: string,
): { decision: "accepted" | "rejected"; bundleCount: number | null } | null {
  const row = db
    .select({
      decision: matches.decision,
      bundleCount: matches.bundleCount,
    })
    .from(matches)
    .where(and(eq(matches.productId, productId), eq(matches.url, url)))
    .get();

  return row ?? null;
}

/**
 * Products the scheduler should check, the longest unsearched first. Paused
 * products are excluded.
 *
 * A run can hit its search ceiling before the last product. In a fixed order
 * that would be the same product every time, and it would never be searched.
 */
export function selectActiveProducts(db: AppDatabase): ProductRow[] {
  return (
    db
      .select(getTableColumns(products))
      .from(products)
      .leftJoin(
        runProductOutcomes,
        eq(runProductOutcomes.productId, products.id),
      )
      .where(eq(products.status, "active"))
      .groupBy(products.id)
      // Null for a product no run has reached, and SQLite sorts null first.
      .orderBy(max(runProductOutcomes.runId), products.id)
      .all()
  );
}

// ---------------------------------------------------------------------------
// Price history
// ---------------------------------------------------------------------------

/**
 * A product's price history, with withdrawn measurements left out.
 *
 * **The single place the disregarded mark is applied.** Three call sites read
 * price history today — the alert decision, the detail view and the product
 * summaries — and every figure a user sees about a price descends from them:
 * current price, lowest price, delta, sparkline, chart, merchant count, and
 * every dashboard aggregate on top.
 *
 * Three is a small number and the wrong one to design for. The fourth reader
 * is the one that forgets the condition, and the failure is silent: nothing
 * errors, two surfaces simply stop agreeing about what a product costs. That
 * is the same argument that put view models in `src/lib/view/` instead of in
 * components.
 *
 * Ascending by timestamp **and then by id**, because the sequence is the
 * history: the alert decision walks its runs backwards and the chart draws them
 * left to right. The secondary key is not cosmetic. One run writes every
 * measurement with the same `now`, and of two equally cheap offers the first
 * one stands for the run — without the key, which one that is would be up to
 * SQLite.
 */
export function selectPriceHistory(db: AppDatabase, productId: number) {
  return db
    .select()
    .from(pricePoints)
    .where(
      and(
        eq(pricePoints.productId, productId),
        isNull(pricePoints.disregardedAt),
      ),
    )
    .orderBy(asc(pricePoints.timestamp), asc(pricePoints.id))
    .all();
}

/**
 * Every measurement, including withdrawn ones.
 *
 * For the offer list alone, which has to keep showing a withdrawn measurement
 * so the correction does not look like a deletion — and so the reversal stays
 * reachable by whoever notices the chart changed, long after any toast.
 *
 * Never for a figure. If a number is computed from this, that number disagrees
 * with every other number on the screen.
 */
export function selectAllPricePoints(db: AppDatabase, productId: number) {
  return db
    .select()
    .from(pricePoints)
    .where(eq(pricePoints.productId, productId))
    .orderBy(asc(pricePoints.timestamp), asc(pricePoints.id))
    .all();
}

/**
 * How many measurements of each product were withdrawn; absent means none.
 *
 * The one thing about them the product list needs: that a product without a
 * price had one until the user took it back.
 */
export function selectWithdrawnCounts(db: AppDatabase): Map<number, number> {
  const rows = db
    .select({ productId: pricePoints.productId, withdrawn: count() })
    .from(pricePoints)
    .where(isNotNull(pricePoints.disregardedAt))
    .groupBy(pricePoints.productId)
    .all();

  return new Map(rows.map((row) => [row.productId, row.withdrawn]));
}
