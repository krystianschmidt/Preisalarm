/**
 * Everything that has a say about a product's offers: its specification, what
 * the user has answered, which models they do not want.
 */
import { and, eq } from "drizzle-orm";

import type { DbExecutor } from "@/db/index";
import { answerKey, selectAnswers, type FoundOffer } from "@/db/offers";
import { models, products, type ProductRow } from "@/db/schema";
import { readingBasis, type OfferReading } from "@/lib/assistant/reading";
import { decideOffer, type Answer, type Situation } from "@/lib/match/decide";
import { modelOf } from "@/lib/match/model";
import { resolveOfferForSpec } from "@/lib/price/unit";
import { usualPriceAmong, type UsualPrice } from "@/lib/price/usual";
import { totalPriceOf, type RawOffer } from "@/lib/search/offer";
import { parseSpec, type ProductSpec } from "@/lib/spec";

export interface Standing {
  product: ProductRow;
  spec: ProductSpec;
  answers: ReadonlyMap<string, Answer>;
  excludedModels: ReadonlySet<string>;
}

export function loadStanding(
  db: DbExecutor,
  product: ProductRow,
  spec: ProductSpec = parseSpec(product.specJson),
): Standing {
  const excluded = db
    .select({ key: models.key })
    .from(models)
    .where(and(eq(models.productId, product.id), eq(models.excluded, true)))
    .all();
  return {
    product,
    spec,
    answers: selectAnswers(db, product.id),
    excludedModels: new Set(excluded.map(({ key }) => key)),
  };
}

/** The same for a product as it is on record now, or null if it is gone. */
export function readStanding(
  db: DbExecutor,
  productId: number,
): Standing | null {
  const product = db
    .select()
    .from(products)
    .where(eq(products.id, productId))
    .get();
  return product === undefined ? null : loadStanding(db, product);
}

/**
 * An offer with everything that has a say about it.
 *
 * `usual` comes from `usualPriceFor`. Without it a price far below the others
 * is believed, which does for what is not yet a verdict.
 */
export function situationOf(
  { product, spec, answers, excludedModels }: Standing,
  offer: RawOffer,
  reading: OfferReading | null,
  usual: UsualPrice | null,
): Situation {
  const price = totalPriceOf(offer);
  const model = modelOf(spec, offer, reading);
  return {
    spec,
    currency: product.currency,
    offer,
    resolution: resolveOfferForSpec(spec, { price, rawTitle: offer.rawTitle }),
    reading,
    answer: answers.get(answerKey(offer)) ?? null,
    modelExcluded: model !== null && excludedModels.has(model.key),
    usual: usual?.(offer, model?.key ?? null) ?? null,
  };
}

/**
 * What the offers on record say about the price of each. They are judged by
 * everything else for it: what is usual cannot depend on itself.
 */
export function usualPriceFor(
  standing: Standing,
  rows: readonly FoundOffer[],
  now: Date,
): UsualPrice {
  const { spec } = standing;
  return usualPriceAmong(
    spec,
    rows.map((row) => {
      const reading = validReading(spec, row);
      const decision = decideOffer(
        situationOf(standing, row.offer, reading, null),
      );
      return {
        ...row,
        verdict: decision.verdict,
        bundleCount: decision.verdict === "match" ? decision.bundleCount : null,
        modelKey: modelOf(spec, row.offer, reading)?.key ?? null,
      };
    }),
    now,
  );
}

/** What was read, if it was read for this title and this version. */
export function validReading(
  spec: ProductSpec,
  row: Pick<FoundOffer, "offer" | "reading" | "readFor">,
): OfferReading | null {
  return row.reading !== null && row.readFor === readingBasis(spec, row.offer)
    ? row.reading
    : null;
}
