/**
 * Which of several wanted variants an offer is.
 *
 * Whoever looks for a kind of product often names the ones that come into
 * question: „5060“, „5060 Ti“, „5070“. They cost very different amounts, and
 * only the same one can be compared.
 */
import type { ProductSpec } from "@/lib/spec";

import { isSameAmount, readMeasure } from "./measures";
import { alternativesIn, containsTerm } from "./terms";

/** Letters and numbers alone: „5060 Ti“ and „5060-ti“ are the same. */
const bare = (entry: string): string =>
  entry.toLowerCase().replace(/[^\p{L}\d]/gu, "");

function isSame(a: string, b: string): boolean {
  if (bare(a) === bare(b)) return true;
  const [one, other] = [readMeasure(a), readMeasure(b)];
  return (
    one !== null &&
    other !== null &&
    one.kind === other.kind &&
    isSameAmount(one.amount, other.amount)
  );
}

/**
 * The entry of „Eins davon im Titel“ that says it, or null. Only one with a
 * number: a bare word mostly says the same in other words.
 */
export function variantIn(
  { type, matchRules }: Pick<ProductSpec, "type" | "matchRules">,
  title: string,
): string | null {
  if (type === "concrete") return null;

  const variants = matchRules.mustIncludeAny
    .filter((entry) => /\d/.test(entry))
    .flatMap(alternativesIn);
  const [found] = variants
    .filter((entry) => containsTerm(title, entry))
    // „5060 Ti“ says more than the „5060“ that is in it.
    .sort((a, b) => bare(b).length - bare(a).length);

  return found === undefined
    ? null
    : (variants.find((entry) => isSame(entry, found)) ?? found);
}
