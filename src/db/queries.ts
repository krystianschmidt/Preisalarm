/**
 * The few operations whose semantics are specified rather than incidental.
 *
 * Deliberately not a repository layer — that would be speculative before real
 * call sites exist. These three carry behaviour the pipeline depends on and
 * that would be easy to get subtly wrong at each call site.
 */
import { and, eq } from "drizzle-orm";

import type { AppDatabase } from "./index";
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
  db: AppDatabase,
  values: {
    productId: number;
    url: string;
    source: string | null;
    lastSeen: Date;
    decision: "accepted" | "rejected";
  },
): void {
  db.insert(matches)
    .values(values)
    .onConflictDoUpdate({
      target: [matches.productId, matches.url],
      set: { lastSeen: values.lastSeen },
    })
    .run();
}

/** Products the scheduler should check. Paused products are excluded. */
export function selectActiveProducts(db: AppDatabase) {
  return db
    .select()
    .from(products)
    .where(eq(products.status, "active"))
    .all();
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
