/**
 * What is new to somebody who wants to hear of every offer.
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
import { and, eq } from "drizzle-orm";

import type { DbExecutor } from "@/db/index";
import { selectOffers, type FoundOffer } from "@/db/offers";
import { offers, type ProductRow } from "@/db/schema";
import { toMinorUnits } from "@/lib/price/money";
import { sameObservation } from "@/lib/price/observations";
import { comparisonValueOf } from "@/lib/price/stored";
import { totalPriceOf } from "@/lib/search/offer";
import type { ProductSpec } from "@/lib/spec";

export type Judged = Pick<FoundOffer, "offer" | "verdict" | "bundleCount">;

/** What an offer costs on the target's basis, or null where it names none. */
function valueOf(
  { offer, bundleCount }: Judged,
  spec: ProductSpec,
): number | null {
  const price = totalPriceOf(offer);
  return price === null
    ? null
    : comparisonValueOf({ price: toMinorUnits(price), bundleCount }, spec);
}

/** Within the target if there is one. An advertisement fits at any price. */
export function fits(row: Judged, spec: ProductSpec): boolean {
  if (row.verdict === "listed") return true;
  const value = row.verdict === "match" ? valueOf(row, spec) : null;
  return value !== null && value <= (spec.priceThreshold?.amount ?? Infinity);
}

const wantsEveryOffer = (product: ProductRow) =>
  product.status === "active" &&
  product.alertsEnabled &&
  product.alertMode === "every-new";

/**
 * The offers that fit already, by their keys. Ask before the run's finds are
 * put on record.
 */
export function selectFitting(
  tx: DbExecutor,
  { id }: ProductRow,
  spec: ProductSpec,
): ReadonlySet<string> {
  return new Set(
    selectOffers(tx, id)
      .filter((row) => fits(row, spec))
      .map(({ key }) => key),
  );
}

/** Notes what this run has brought and the user has to be told. */
export function noteNews(
  tx: DbExecutor,
  product: ProductRow,
  spec: ProductSpec,
  before: ReadonlySet<string>,
  seen: ReadonlySet<string>,
): void {
  if (!wantsEveryOffer(product)) {
    // So that asking for it later starts from then on.
    forgetNews(tx, product.id);
    return;
  }
  const news = selectOffers(tx, product.id)
    .filter((row) => seen.has(row.key) && !before.has(row.key))
    .filter((row) => fits(row, spec))
    .map(({ id }) => id);
  // One statement each: SQLite limits how many values one may have.
  for (const id of news) {
    tx.update(offers).set({ untold: true }).where(eq(offers.id, id)).run();
  }
}

export interface NewOffer extends FoundOffer {
  /** On the target's basis. Null for an advertisement. */
  value: number | null;
}

/**
 * What is still to be told, as this run saw it: the cheapest first, then the
 * advertisements, the youngest first.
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
  if (!wantsEveryOffer(product)) return [];
  return selectOffers(db, product.id)
    .filter(
      (row) =>
        row.untold &&
        sameObservation(row.lastSeen, measuredAt) &&
        fits(row, spec),
    )
    .map((row) => ({
      ...row,
      value: row.verdict === "match" ? valueOf(row, spec) : null,
    }))
    .sort(
      (a, b) =>
        (a.value ?? Infinity) - (b.value ?? Infinity) ||
        (b.offer.postedOn ?? "").localeCompare(a.offer.postedOn ?? ""),
    );
}

export function forgetNews(tx: DbExecutor, productId: number): void {
  tx.update(offers)
    .set({ untold: false })
    .where(and(eq(offers.productId, productId), eq(offers.untold, true)))
    .run();
}
