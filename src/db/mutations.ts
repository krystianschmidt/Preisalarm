/**
 * The write path for products. What the user decides about their offers is in
 * `decisions.ts`.
 *
 * Every mutation returns an explicit result rather than signalling only by
 * throwing: a Server Action that throws tends to surface as a silent no-op,
 * and the caller needs something to render.
 */
import { eq } from "drizzle-orm";

import type { ConfigEnv } from "@/lib/config";
import { countPagesToOpen } from "@/lib/pipeline/look";
import { settle } from "@/lib/pipeline/settle";
import { readStanding } from "@/lib/pipeline/situation";
import { toMinorUnits } from "@/lib/price/money";
import { refuse, type Refusal, type WriteResult } from "@/lib/refusal";
import type { SearchInterval } from "@/lib/schedule";
import { guardSpec } from "@/lib/spec-guard";
import {
  amendSpec,
  assistantBasis,
  verdictsMayChange,
  parseSpec,
  serializeSpec,
  SpecValidationError,
  type ProductSpec,
  type SpecPatch,
} from "@/lib/spec";

import { readAssistant } from "./assistant-usage";
import type { AppDatabase } from "./index";
import { requestJob } from "./jobs";
import { selectOffers } from "./offers";
import { selectActiveProducts } from "./queries";
import { products, type ProductRow, type ProductStatus } from "./schema";

const NOT_FOUND = refuse("Produkt nicht gefunden.");

/** Also what the worker answers when this has changed since it was asked. */
export const WHY_NO_SEARCH: Record<Exclude<ProductStatus, "active">, string> = {
  paused: "Das Produkt ist pausiert. Setze es fort, um zu suchen.",
  done: "Das Produkt ist gekauft. Beobachte es weiter, um zu suchen.",
};

function failure(error: unknown): Refusal {
  if (error instanceof SpecValidationError) {
    return refuse(error.message, ...error.fieldPaths);
  }
  return refuse(error instanceof Error ? error.message : String(error));
}

/** Some of it. What is left out or undefined stays as it is. */
type Change<T> = { [K in keyof T]?: T[K] | undefined };

/**
 * For columns that stand for themselves. What the specification holds as well
 * goes through `updateSpec`.
 */
function setColumns(
  db: AppDatabase,
  productId: number,
  values: Change<Omit<ProductRow, "id" | "specJson">>,
): WriteResult {
  const changed = db
    .update(products)
    .set(values)
    .where(eq(products.id, productId))
    .returning({ id: products.id })
    .all();

  return changed.length > 0 ? { ok: true } : NOT_FOUND;
}

/**
 * Suspends or resumes scheduled checks. Price history and matches are kept.
 *
 * The way back from „gekauft“ as well. What is watched again was not bought
 * after all, so the note of the purchase goes.
 */
export function setStatus(
  db: AppDatabase,
  productId: number,
  status: "active" | "paused",
): WriteResult {
  return setColumns(db, productId, {
    status,
    boughtAt: null,
    boughtPrice: null,
    boughtFrom: null,
  });
}

export interface Purchase {
  /** For the whole quantity. Null where the user does not say. */
  price: number | null;
  from: string | null;
}

/** Ends the watch. What was found stays, and nothing is searched any more. */
export function markBought(
  db: AppDatabase,
  productId: number,
  { price, from }: Purchase,
  now: Date = new Date(),
): WriteResult {
  return setColumns(db, productId, {
    status: "done",
    boughtAt: now,
    boughtPrice: price === null ? null : toMinorUnits(price),
    boughtFrom: from,
  });
}

/** What a product reports, and whether it does at all. */
export type AlertWishes = Pick<
  ProductRow,
  "alertsEnabled" | "alertMode" | "alertOnLow" | "alertOnFall"
>;

/**
 * Changes what a product reports without touching what is searched. A paused
 * product reports nothing whatever stands here — pausing has to be a complete
 * brake.
 */
export function setAlertWishes(
  db: AppDatabase,
  productId: number,
  wishes: Change<AlertWishes>,
): WriteResult {
  return setColumns(db, productId, wishes);
}

/** Which of the planned runs search this product. */
export function setSearchInterval(
  db: AppDatabase,
  productId: number,
  searchInterval: SearchInterval,
): WriteResult {
  return setColumns(db, productId, { searchInterval });
}

/** Asks the worker to search this product now, whatever its plan says. */
export function requestSearch(db: AppDatabase, productId: number): WriteResult {
  const product = db
    .select({ status: products.status })
    .from(products)
    .where(eq(products.id, productId))
    .get();

  if (product === undefined) return NOT_FOUND;
  if (product.status !== "active") return refuse(WHY_NO_SEARCH[product.status]);
  requestJob(db, { kind: "search", productId });
  return { ok: true };
}

export function requestSearchOfAll(db: AppDatabase): WriteResult {
  if (selectActiveProducts(db).length === 0) {
    return refuse("Es gibt kein aktives Produkt.");
  }
  requestJob(db, { kind: "search", productId: null });
  return { ok: true };
}

/** Asks for shops, opinions and tests of one model. Takes two searches. */
export function requestDetails(
  db: AppDatabase,
  productId: number,
  modelKey: string,
): WriteResult {
  const known = db
    .select({ id: products.id })
    .from(products)
    .where(eq(products.id, productId))
    .get();
  if (known === undefined) return NOT_FOUND;
  requestJob(db, { kind: "details", productId, modelKey });
  return { ok: true };
}

/** Asks for a look at the pages behind what is being asked about a product. */
export function requestLook(db: AppDatabase, productId: number): WriteResult {
  const pages = countPagesToOpen(selectOffers(db, productId));
  if (pages === 0) {
    return refuse(
      "Zu diesen Fragen gibt es keine Seite mehr, die sich öffnen lässt.",
    );
  }
  requestJob(db, { kind: "look", productId });
  return { ok: true };
}

/** Has the assistant read what it has not read yet, if it is switched on. */
export function requestReading(
  db: AppDatabase,
  productId: number,
  env: ConfigEnv = process.env,
): void {
  if (readAssistant(db, env).state === "ready") {
    requestJob(db, { kind: "read", productId });
  }
}

/**
 * Applies a patch to a product's stored specification.
 *
 * Two things happen in one transaction:
 *
 *  1. **The specification and its lifted columns are written together.** The
 *     threshold lives in `spec_json` *and* in `threshold_amount` /
 *     `threshold_scope`. Writing them separately leaves a window where the spec
 *     says 450 € and the column still says 480 €: the worker reads one, the UI
 *     the other, and both are "right".
 *
 *  2. **The new rules are applied to what has been found already**, today's
 *     offers and the price history alike. Nothing has to be searched for that,
 *     and nobody has to wait until tomorrow to see whether a rule was right.
 *
 * What the user has said about single offers stays. An answer sets aside what
 * was held against an offer when it was given, and nothing else, so a rule that
 * asks for something new is not silenced by it.
 *
 * A patch that depends on what is stored is given as a function of it.
 */
export function updateSpec(
  db: AppDatabase,
  productId: number,
  change: SpecPatch | ((spec: ProductSpec) => SpecPatch),
): WriteResult {
  let describedAnew = false;
  try {
    const result = db.transaction((tx): WriteResult => {
      const row = tx
        .select()
        .from(products)
        .where(eq(products.id, productId))
        .get();

      if (row === undefined) return NOT_FOUND;

      // Validates what is stored before amending it, so a spec that has gone
      // bad fails here rather than being silently rewritten.
      const before = parseSpec(row.specJson);
      const patch = typeof change === "function" ? change(before) : change;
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

      describedAnew = assistantBasis(before) !== assistantBasis(amended);
      if (verdictsMayChange(before, amended)) {
        const standing = readStanding(tx, productId);
        if (standing !== null) settle(tx, standing);
      }
      return { ok: true };
    });

    if (result.ok && describedAnew) requestReading(db, productId);
    return result;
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
 * Pass `null` to remove the threshold; the product stays tracked.
 */
export function updateThreshold(
  db: AppDatabase,
  productId: number,
  next: Exclude<SpecPatch["priceThreshold"], undefined>,
): WriteResult {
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
export function deleteProduct(db: AppDatabase, productId: number): WriteResult {
  const removed = db
    .delete(products)
    .where(eq(products.id, productId))
    .returning({ id: products.id })
    .all();

  return removed.length > 0 ? { ok: true } : NOT_FOUND;
}
