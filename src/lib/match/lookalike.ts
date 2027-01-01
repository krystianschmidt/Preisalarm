/**
 * Offers that carry the name of a product and are not the product: the spare
 * part, the case, the empty box, the phone that comes with a contract.
 *
 * They are the cheapest hits of nearly every search, so one that slips through
 * is the one that gets announced. What gives them away is a handful of words,
 * and `X für Y` where Y is what is being looked for.
 */
import type { ProductSpec } from "@/lib/spec";

import { containsTerm } from "./terms";

/** Broken, incomplete, or bound to something else. */
const MARKERS = [
  "defekt",
  "kaputt",
  "bastler",
  "ersatzteil",
  "ersatzteilträger",
  "leerkarton",
  "leerverpackung",
  "leere verpackung",
  "leere ovp",
  "nur ovp",
  "nur verpackung",
  "attrappe",
  "dummy",
  "mit vertrag",
  "vertragsbindung",
  "bedienungsanleitung",
];

const MADE_FOR =
  /(?<!\p{L})(?:für|fuer|for|passend zu|kompatibel mit|geeignet für)\s+(.{3,60})/giu;

/** Words of the product that are worth recognising behind a „für“. */
function namesOf(spec: ProductSpec): string[] {
  return [
    ...spec.title.split(/[\s,/()-]+/),
    spec.category,
    ...spec.matchRules.mustInclude,
    ...spec.matchRules.mustIncludeAny,
  ].filter(
    (word) =>
      /\p{L}{4}/u.test(word) ||
      // `S24`, but only of a single product: a tyre may be „für 205/55 R16“.
      (spec.type === "concrete" && /\p{L}/u.test(word) && /\d/.test(word)),
  );
}

/** The first few words behind „für“, up to where the sentence turns. */
function objectOf(phrase: string): string {
  return (phrase.split(/\s[-–|]\s|[,;(]|\s(?:mit|und|inkl)\s/iu)[0] ?? "")
    .split(/\s+/)
    .slice(0, 4)
    .join(" ");
}

/**
 * What marks the title as something else, or null.
 *
 * Nothing the product itself is named after counts: somebody may well be
 * looking for a spare part.
 */
export function lookalikeMarker(
  title: string,
  spec: ProductSpec,
): string | null {
  const wanted = [spec.title, spec.category, ...spec.searchQueries].join(" ");

  const marker = MARKERS.find(
    (word) => containsTerm(title, word) && !containsTerm(wanted, word),
  );
  if (marker !== undefined) return marker;

  if (/(?<!\p{L})(?:für|for|zubehör)(?!\p{L})/iu.test(wanted)) return null;
  for (const match of title.matchAll(MADE_FOR)) {
    const before = title.slice(0, match.index);
    const object = objectOf(match[1] ?? "");
    const name = namesOf(spec).find(
      // „M18 Schrauber für M18 Akkus“ is the product itself.
      (word) => containsTerm(object, word) && !containsTerm(before, word),
    );
    if (name !== undefined) return `für ${name}`;
  }
  return null;
}
