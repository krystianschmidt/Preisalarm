/**
 * The few operations whose semantics are specified rather than incidental.
 *
 * Deliberately not a repository layer — that would be speculative before real
 * call sites exist. These three carry behaviour the pipeline depends on and
 * that would be easy to get subtly wrong at each call site.
 */
import { and, asc, eq, isNull } from "drizzle-orm";

import type { AppDatabase, DbExecutor } from "./index";
import { alerts, matches, pricePoints, products } from "./schema";

/**
 * Records that an offer was seen, without ever creating a second row for the
 * same product and URL.
 *
 * The decision is set on insert only. Seeing a known offer again refreshes
 * `lastSeen` and leaves the recorded decision intact — a previously rejected
 * offer must stay rejected, or a daily run re-reviews it forever.
 */
export function upsertMatch(
  db: DbExecutor,
  values: {
    productId: number;
    url: string;
    source: string | null;
    lastSeen: Date;
    decision: "accepted" | "rejected";
    /**
     * Only a count a *user* supplied while answering a review. Null means
     * "resolve it the usual way" — never zero, never a default.
     */
    bundleCount?: number | null;
  },
): void {
  db.insert(matches)
    .values({ ...values, bundleCount: values.bundleCount ?? null })
    .onConflictDoUpdate({
      target: [matches.productId, matches.url],
      // The decision is deliberately absent here: a user's answer about this
      // offer outranks anything a later run concludes about it.
      set: { lastSeen: values.lastSeen },
    })
    .run();
}

/**
 * The decision already on record for one offer of one product, if any.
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

/** Products the scheduler should check. Paused products are excluded. */
export function selectActiveProducts(db: AppDatabase) {
  return db.select().from(products).where(eq(products.status, "active")).all();
}

/**
 * Whether a price point has already been announced.
 *
 * Answered from storage alone — the alert-dedup invariant must not depend on
 * asking an external service what it received.
 */
export function hasAlertForPricePoint(
  db: AppDatabase,
  productId: number,
  pricePointId: number,
): boolean {
  const existing = db
    .select({ id: alerts.id })
    .from(alerts)
    .where(
      and(
        eq(alerts.productId, productId),
        eq(alerts.pricePointId, pricePointId),
      ),
    )
    .get();

  return existing !== undefined;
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
 * history — the alert decision walks it backwards from the newest point and
 * the chart draws it left to right. The secondary key is not cosmetic: one run
 * writes every measurement with the same `now`, so without it "the newest
 * point" is whatever SQLite happens to return last. The alerting layer already
 * ordered this way; the view layer did not, and unifying on the stricter of
 * the two is the only merge that changes no behaviour.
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
