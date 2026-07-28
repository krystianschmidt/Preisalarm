/**
 * The write path.
 *
 * Every mutation returns an explicit result rather than signalling only by
 * throwing: a Server Action that throws tends to surface as a silent no-op,
 * and the caller needs something to render.
 */
import { eq } from "drizzle-orm";

import { toMinorUnits } from "@/lib/price/money";
import {
  amendThreshold,
  parseSpec,
  serializeSpec,
  SpecValidationError,
  type PriceThreshold,
} from "@/lib/spec";

import type { AppDatabase } from "./index";
import { products } from "./schema";

export type MutationResult =
  | { ok: true }
  | { ok: false; message: string; fieldPaths: string[] };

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
 * Replaces the price threshold.
 *
 * The threshold is stored twice — inside `spec_json` and in the lifted
 * `threshold_amount` / `threshold_scope` columns. Writing them separately
 * would leave a window where the spec says 450 € and the column still says
 * 480 €: the worker reads one, the UI reads the other, and both are "right".
 * One transaction removes the window.
 *
 * Pass `null` to remove the threshold; the product stays tracked.
 */
export function updateThreshold(
  db: AppDatabase,
  productId: number,
  next: PriceThreshold | null,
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
      const amended = amendThreshold(parseSpec(row.specJson), next);
      const threshold = amended.priceThreshold;

      tx.update(products)
        .set({
          specJson: serializeSpec(amended),
          thresholdAmount: threshold ? toMinorUnits(threshold.amount) : null,
          thresholdScope: threshold?.scope ?? null,
          currency: threshold?.currency ?? row.currency,
        })
        .where(eq(products.id, productId))
        .run();

      return { ok: true } satisfies MutationResult;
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
