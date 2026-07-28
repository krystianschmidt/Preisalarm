/**
 * The few operations whose semantics are specified rather than incidental.
 *
 * Deliberately not a repository layer — that would be speculative before real
 * call sites exist. These three carry behaviour the pipeline depends on and
 * that would be easy to get subtly wrong at each call site.
 */
import { and, eq } from "drizzle-orm";

import type { AppDatabase, DbExecutor } from "./index";
import { alerts, matches, products } from "./schema";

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
