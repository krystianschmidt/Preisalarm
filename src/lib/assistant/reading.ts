/**
 * What the assistant reads out of one offer.
 *
 * Kept with the offer, so nothing is read twice. How it is asked stands in
 * `read-offers.ts`, what follows from it in `src/lib/match/decide.ts`.
 */
import { createHash } from "node:crypto";

import { z } from "zod";

import { titlesOf, type Worded } from "@/lib/search/offer";
import { assistantBasis, type ProductSpec } from "@/lib/spec";

export const readingSchema = z.object({
  fits: z.enum(["yes", "no", "unsure"]),
  /** One German sentence, for the user. */
  reason: z.string(),
  brand: z.string().nullable(),
  /** How the brand usually does in this category. */
  tier: z.enum(["high", "mid", "basic"]).nullable(),
  /** Without the brand: `WH-1000XM5`. */
  model: z.string().nullable(),
  /** What tells it from others of the same model: `schwarz`, `256 GB`. */
  variant: z.string().nullable(),
});

export type OfferReading = z.output<typeof readingSchema>;

export function parseReading(json: string | null): OfferReading | null {
  if (json === null) return null;
  try {
    return readingSchema.safeParse(JSON.parse(json)).data ?? null;
  } catch {
    return null;
  }
}

/** What the page of an offer adds to its title, as the assistant is told it. */
export function addedByPage(offer: Worded): Record<string, string | string[]> {
  const [own] = titlesOf(offer);
  const { facts = [], text = null, others = [] } = offer.page ?? {};
  return {
    ...(own !== offer.rawTitle && { own }),
    ...(facts.length > 0 && {
      facts: facts.map(({ name, value }) => `${name}: ${value}`),
    }),
    ...(text !== null && { text }),
    ...(others.length > 0 && { others }),
  };
}

/**
 * Names everything a reading rests on. One made for another title, or for a
 * product described otherwise, does not count.
 */
export function readingBasis(spec: ProductSpec, offer: Worded): string {
  const added = addedByPage(offer);
  return createHash("sha256")
    .update(
      JSON.stringify([
        assistantBasis(spec),
        offer.rawTitle,
        ...(Object.keys(added).length === 0 ? [] : [added]),
      ]),
    )
    .digest("base64url")
    .slice(0, 22);
}

/**
 * Every basis a reading of this offer may have, the best first. What was read
 * out of the title alone holds until somebody has read the page as well.
 */
export const basesFor = (spec: ProductSpec, offer: Worded): string[] => [
  readingBasis(spec, offer),
  readingBasis(spec, { rawTitle: offer.rawTitle }),
];
