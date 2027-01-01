/**
 * What something usually costs, going by what it is offered for.
 *
 * The target cannot say that: it is what somebody would like to pay. Where a
 * thing goes for 1.300 € and 500 € are hoped for, one at 160 € looks like luck
 * and is missing what makes it worth the money. Its title gives most of these
 * away, and its price the rest.
 */
import type { FoundOffer } from "@/db/offers";
import { conditionOf } from "@/lib/match/attributes";
import { variantIn } from "@/lib/match/variant";
import { totalPriceOf } from "@/lib/search/offer";
import type { ProductSpec } from "@/lib/spec";

import { costOnBasis } from "./unit";

/** Fewer offers than this say nothing about what is usual. */
const ENOUGH = 5;

/** What was on sale within this time still tells what such a thing costs. */
const LATELY_MS = 60 * 24 * 60 * 60 * 1000;

/** Below this share of it a price deserves a second look. Chosen. */
const STRIKING_FACTOR = 0.5;

/** The middle one. A single odd price moves an average, and not this. */
export function medianOf(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (index: number) => sorted[index] ?? 0;
  const half = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? at(half) : (at(half - 1) + at(half)) / 2;
}

/** An offer on record, with what was decided about it. */
export type Decided = Pick<
  FoundOffer,
  "offer" | "verdict" | "bundleCount" | "modelKey" | "lastSeen"
>;

/** What such a one usually costs. Null while too few are known. */
export type UsualPrice = (
  offer: Parameters<typeof conditionOf>[0],
  modelKey: string | null,
) => number | null;

/**
 * Like is compared with like. Of a kind of product only the same model counts,
 * or the same variant where too few of the model are known. And a used one is
 * compared with used ones. For any other those count as well: it does not cost
 * less than they do.
 *
 * Everything lately on record counts once, whether it is still on sale or not.
 * Each search brings another selection, and what is usual must not change with
 * it.
 */
export function usualPriceAmong(
  spec: Pick<
    ProductSpec,
    "type" | "quantity" | "priceThreshold" | "matchRules"
  >,
  offers: readonly Decided[],
  now: Date,
): UsualPrice {
  /** What an offer is compared with, the closest first. */
  const groupsOf = (modelKey: string | null, title: string): string[] => {
    if (spec.type === "concrete") return ["all"];
    const variant = variantIn(spec, title);
    return [
      ...(modelKey === null ? [] : [`model ${modelKey}`]),
      ...(variant === null ? [] : [`variant ${variant}`]),
    ];
  };
  const amongUsed = (group: string) => `${group}, used`;

  const values = new Map<string, number[]>();
  for (const { offer, verdict, bundleCount, modelKey, lastSeen } of offers) {
    const price = totalPriceOf(offer);
    if (
      verdict !== "match" ||
      price === null ||
      bundleCount === null ||
      now.getTime() - lastSeen.getTime() > LATELY_MS
    ) {
      continue;
    }
    const value = costOnBasis(
      { price, bundleCount },
      spec.quantity,
      spec.priceThreshold?.scope ?? "total",
    );
    const groups = groupsOf(modelKey, offer.rawTitle);
    const isUsed = conditionOf(offer) === "used";
    for (const group of isUsed
      ? [...groups, ...groups.map(amongUsed)]
      : groups) {
      const known = values.get(group);
      if (known === undefined) values.set(group, [value]);
      else known.push(value);
    }
  }
  // Once for each: months of prices are measured against the same few.
  const usual = new Map(
    [...values]
      .filter(([, known]) => known.length >= ENOUGH)
      .map(([group, known]) => [group, medianOf(known)] as const),
  );

  return (offer, modelKey) => {
    const groups = groupsOf(modelKey, offer.rawTitle ?? "");
    const closest = (
      conditionOf(offer) === "used" ? groups.map(amongUsed) : groups
    ).find((group) => usual.has(group));
    return closest === undefined ? null : (usual.get(closest) ?? null);
  };
}

/** What is usual, where this price is strikingly far below it. */
export function strikinglyBelow(
  value: number,
  usual: number | null,
): number | null {
  return usual !== null && value < usual * STRIKING_FACTOR ? usual : null;
}
