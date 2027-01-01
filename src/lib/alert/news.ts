/**
 * What is new to somebody who wants to hear of every offer, and which
 * advertisements are to somebody who only wants to know of their target.
 *
 * New is what fits today and did not the last time it was seen: an offer nobody
 * has had before, one whose price has fallen to the target, an advertisement
 * that was not there yesterday. A run notes it in `offers.untold`, and a
 * delivered message takes the note away. A search brings another selection
 * every time, so „was not among the results yesterday“ alone would report the
 * same offer again and again.
 *
 * Only a run does that. What starts to fit because the user has changed a rule
 * or answered a question is no news to them: they are looking at it.
 */
import { eq } from "drizzle-orm";

import type { DbExecutor } from "@/db/index";
import { selectOffers, type FoundOffer } from "@/db/offers";
import { offers, type ProductRow } from "@/db/schema";
import { toMinorUnits } from "@/lib/price/money";
import { sameObservation } from "@/lib/price/observations";
import { comparisonValueOf } from "@/lib/price/stored";
import { totalPriceOf } from "@/lib/search/offer";
import type { ProductSpec } from "@/lib/spec";

export type Judged = Pick<FoundOffer, "offer" | "verdict" | "bundleCount">;

/** What an offer costs on the target's basis, or null where nobody can say. */
export function valueOf(
  { offer, bundleCount }: Omit<Judged, "verdict">,
  spec: ProductSpec,
): number | null {
  const price = totalPriceOf(offer);
  return price === null
    ? null
    : comparisonValueOf({ price: toMinorUnits(price), bundleCount }, spec);
}

/** Within the target if there is one. What names no price fits at any. */
export function fits(row: Judged, spec: ProductSpec): boolean {
  if (row.verdict !== "match" && row.verdict !== "listed") return false;
  const value = valueOf(row, spec);
  return value === null
    ? row.verdict === "listed"
    : value <= (spec.priceThreshold?.amount ?? Infinity);
}

/**
 * Whether this offer, once it is new, is worth a message to this user.
 *
 * Who wants to hear of their target alone wants to hear of an advertisement
 * that reaches it, because it is gone in a day. Only of one that certainly is
 * what they look for, at a price that is known.
 */
function isWanted(
  product: ProductRow,
  spec: ProductSpec,
  row: FoundOffer,
): boolean {
  if (product.status !== "active" || !product.alertsEnabled) return false;
  if (product.alertMode === "every-new") return fits(row, spec);
  return (
    spec.priceThreshold !== undefined &&
    row.verdict === "listed" &&
    row.rule === null &&
    valueOf(row, spec) !== null &&
    fits(row, spec)
  );
}

/**
 * The offers that are no news any more, by their keys. Ask before the run's
 * finds are put on record.
 */
export function selectWanted(
  tx: DbExecutor,
  product: ProductRow,
  spec: ProductSpec,
): ReadonlySet<string> {
  return new Set(
    selectOffers(tx, product.id)
      .filter((row) => isWanted(product, spec, row))
      .map(({ key }) => key),
  );
}

/**
 * Notes what this run has brought and the user has to be told.
 *
 * What they do not want to hear of loses its note, so that asking for it later
 * starts from then on.
 */
export function noteNews(
  tx: DbExecutor,
  product: ProductRow,
  spec: ProductSpec,
  before: ReadonlySet<string>,
  seen: ReadonlySet<string>,
): void {
  for (const row of selectOffers(tx, product.id)) {
    const isNew = seen.has(row.key) && !before.has(row.key);
    const untold = (row.untold || isNew) && isWanted(product, spec, row);
    // One statement each: SQLite limits how many values one may have.
    if (untold !== row.untold) {
      tx.update(offers).set({ untold }).where(eq(offers.id, row.id)).run();
    }
  }
}

export interface NewOffer extends FoundOffer {
  /** On the target's basis. Null where the offer names no price for it. */
  value: number | null;
}

/**
 * What is still to be told, as this run saw it: the cheapest first, then what
 * names no price, the youngest first.
 *
 * One that has left the market meanwhile, or does not fit any more, is not
 * worth a message.
 */
export function selectNews(
  db: DbExecutor,
  product: ProductRow,
  spec: ProductSpec,
  measuredAt: Date,
): NewOffer[] {
  return selectOffers(db, product.id)
    .filter(
      (row) =>
        row.untold &&
        sameObservation(row.lastSeen, measuredAt) &&
        isWanted(product, spec, row),
    )
    .map((row) => ({ ...row, value: valueOf(row, spec) }))
    .sort(
      (a, b) =>
        (a.value ?? Infinity) - (b.value ?? Infinity) ||
        (b.offer.postedOn ?? "").localeCompare(a.offer.postedOn ?? ""),
    );
}

export function forgetNews(tx: DbExecutor, productId: number): void {
  tx.update(offers)
    .set({ untold: false })
    .where(eq(offers.productId, productId))
    .run();
}
