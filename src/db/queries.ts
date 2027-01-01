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
  gt,
  isNotNull,
  isNull,
  max,
  ne,
} from "drizzle-orm";

import { isDue } from "@/lib/schedule";

import type { AppDatabase } from "./index";
import {
  pricePoints,
  products,
  RULED_OUT,
  runProductOutcomes,
  type ProductRow,
} from "./schema";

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

/**
 * When each product was last searched; absent means never.
 *
 * Answered searches only. A product whose searches all failed is as unsearched
 * as before, and the next planned run tries again.
 */
export function selectLastSearched(db: AppDatabase): Map<number, Date> {
  const rows = db
    .select({
      productId: runProductOutcomes.productId,
      at: max(runProductOutcomes.finishedAt),
    })
    .from(runProductOutcomes)
    .where(gt(runProductOutcomes.searchesUsed, 0))
    .groupBy(runProductOutcomes.productId)
    .all();

  return new Map(
    rows.flatMap(({ productId, at }) =>
      at === null ? [] : [[productId, at] as const],
    ),
  );
}

/** What a planned run searches now, the longest unsearched first. */
export function selectDueProducts(
  db: AppDatabase,
  now: Date,
  timeZone: string,
): ProductRow[] {
  const lastSearched = selectLastSearched(db);
  return selectActiveProducts(db).filter((product) =>
    isDue(
      product.searchInterval,
      lastSearched.get(product.id) ?? null,
      now,
      timeZone,
    ),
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
 * For the list of measurements, which has to keep showing a withdrawn one so
 * the correction does not look like a deletion — and so the reversal stays
 * reachable by whoever notices the chart changed, long after any toast. And for
 * the same list as a file.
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
 * How many measurements of each product the user withdrew; absent means none.
 *
 * The one thing about them the product list needs: that a product without a
 * price had one until the user took it back. What a rule has ruled out is not
 * their doing and has its own explanation.
 */
export function selectWithdrawnCounts(db: AppDatabase): Map<number, number> {
  const rows = db
    .select({ productId: pricePoints.productId, withdrawn: count() })
    .from(pricePoints)
    .where(
      and(
        isNotNull(pricePoints.disregardedAt),
        ne(pricePoints.disregardedReason, RULED_OUT),
      ),
    )
    .groupBy(pricePoints.productId)
    .all();

  return new Map(rows.map((row) => [row.productId, row.withdrawn]));
}
