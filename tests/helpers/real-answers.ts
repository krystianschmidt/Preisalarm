import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import type { RawOffer } from "../../src/lib/search/offer";
import { mapEnvelopeToOffers } from "../../src/lib/search/serpapi";

const FIXTURES = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../fixtures",
);

/**
 * What SerpApi answered on 31 December 2026, untouched. Which query each one
 * belongs to is in docs/findings/serpapi-response.md.
 */
export const REAL_ANSWERS = {
  tyresByBrand: "serp-winterreifen-continental.json",
  /** The same query, an hour later. */
  tyresByBrandAgain: "serp-winterreifen-continental-spaeter.json",
  tyres: "serp-winterreifen-generic.json",
  headphones: "serp-sony-xm5.json",
} as const;

export function realOffers(
  file: (typeof REAL_ANSWERS)[keyof typeof REAL_ANSWERS],
): RawOffer[] {
  return mapEnvelopeToOffers(
    JSON.parse(readFileSync(join(FIXTURES, file), "utf8")),
  );
}
