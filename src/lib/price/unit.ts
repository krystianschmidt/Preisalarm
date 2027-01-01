/**
 * Price unit resolution.
 *
 * A Google Shopping listing may quote a price for one item or for a bundle,
 * and the distinction lives in inconsistent prose in the title (`4x …`,
 * `… (4 Stück)`, `… Satz`, or nothing at all). Comparing a per-tyre price
 * against a per-set threshold is a 4x error in the direction that fires false
 * alerts, so this module refuses to guess: when the evidence is absent or
 * contradictory it returns `unknown` and the offer is escalated rather than
 * decided.
 *
 * Deterministic by design — this runs on every offer, and it is precisely the
 * case where a model would answer confidently and wrongly.
 */
import { titlesOf, type Worded } from "@/lib/search/offer";

import type { ProductSpec } from "../spec";

// ---------------------------------------------------------------------------
// Result types
// ---------------------------------------------------------------------------

/**
 * How the bundle count was established, the strongest first.
 *
 * - `explicit`  — a number in the title said so (`4x …`, `4 Stück`)
 * - `inferred`  — set vocabulary implies a bundle, size taken from the spec
 * - `assumed`   — no marker, and bundling is implausible for this spec
 */
export type ResolutionConfidence = "explicit" | "inferred" | "assumed";

/** What the decision was based on — quoted back to the user in reviews. */
export type ResolutionEvidence =
  | { kind: "multiplier"; marker: string; count: number }
  | { kind: "piece-count"; marker: string; count: number }
  | { kind: "set-vocabulary"; marker: string; count: number }
  | { kind: "bundling-implausible" };

export type UnknownReason =
  | "missing-price"
  | "conflicting-markers"
  | "absent-marker"
  | "implausible-count";

export interface ResolvedUnit {
  verdict: "resolved";
  /** What the offer costs as a whole. */
  price: number;
  /** Items that price covers. Always >= 1. */
  bundleCount: number;
  /** Offer price divided by bundle count. Full precision — never rounded here. */
  perUnitPrice: number;
  evidence: ResolutionEvidence;
  confidence: ResolutionConfidence;
  /** Quantity the specification asked for. */
  desiredQuantity: number;
  /** True when the offer bundles a different count than the user wants. */
  quantityMismatch: boolean;
}

export interface UnknownUnit {
  verdict: "unknown";
  reason: UnknownReason;
  /** Everything detected, including markers that contradicted each other. */
  evidence: ResolutionEvidence[];
}

/**
 * Deliberately a discriminated union rather than a nullable count: on the
 * `unknown` branch there is no `bundleCount` and no `perUnitPrice` field at
 * all, so a consumer cannot write `count ?? 1` and silently reintroduce the
 * error this module exists to prevent. The compiler forces the narrow.
 */
export type UnitResolution = ResolvedUnit | UnknownUnit;

export interface UnitResolutionInput {
  /** `null` when no numeric price could be read from the offer. */
  price: number | null;
  /** The merchant's title, exactly as published. */
  title: string;
  /** The specification's desired quantity (`quantity` on the product spec). */
  desiredQuantity: number;
}

// ---------------------------------------------------------------------------
// Detection
// ---------------------------------------------------------------------------

/**
 * Above this, a "bundle count" is far more likely to be a misread technical
 * number than a real pack size. Tyres come in sets of 2 and 4; nothing in the
 * tracked categories legitimately bundles more than a dozen.
 */
export const MAX_PLAUSIBLE_BUNDLE_COUNT = 12;

/** `205/55 R16`, also written `205 55 R16`. */
const TYRE_SIZE = String.raw`\d{3}\s*\/\s*\d{2}(?!\d)|\d{3}\s+\d{2}\s*z?r\s*\d`;

/**
 * `4x`, `4 x`, `4×`.
 *
 * Followed by a number it is a dimension — a bolt pattern (`5 x 112`), a rim
 * (`7x16`), a length by a width — unless that number is a tyre size. Followed
 * by `L` or `S` it is a clothing size.
 */
const MULTIPLIER = new RegExp(
  String.raw`(?<![\p{L}\d/.,-])(\d{1,2})\s*[x×](?:(?!\s*\d|[ls](?!\p{L}))|(?=\s*(?:${TYRE_SIZE})))`,
  "giu",
);

const BEFORE_TYRE_SIZE = new RegExp(String.raw`^\s*(?:${TYRE_SIZE})`, "iu");

/** `Continental x4`. A capital X is a model name: `BMW X5`, `Insta360 X4`. */
const MULTIPLIER_TRAILING = /(?<![\p{L}\d])[x×](\d{1,2})(?![\p{L}\d])/gu;

/**
 * `4 Stück`, `4 Stk`, `4 St.`.
 *
 * Not `ab 4 Stück` and not `4 Stück auf Lager`: those count what must be
 * ordered or what is left, and the price is for one.
 */
const PIECE_COUNT =
  /(?<!\d)(?<!\b(?:ab|noch|max\.?|maximal|mindest\w*)[\s:]*)(\d{1,2})\s*(stück|stueck|stk\.?|st\.)(?!\w)(?!\s*(?:verfügbar|vorrätig|lieferbar|lagernd|(?:auf|am) lager))/gi;

/**
 * `4er Satz`, `2-er Satz`, `6er-Pack`. The pack word is required: `3er` alone
 * is a BMW, and `195er` a tyre width. Behind the maker's name it is a car even
 * so: a `BMW 5er Radsatz` has four wheels.
 */
const PIECE_COUNT_ER =
  /(?<!\d)(?<!\bbmw\s)(\d{1,2})[\s-]?er(?=[\s-]*(?:set|satz|reifensatz|radsatz|pack|pck|packung|karton|box|bundle|stück)(?!\p{L}))/giu;

/**
 * `4 Winterreifen Continental …`. Only where it opens the title: further in,
 * the number belongs to what stands before it (`Golf 4 Winterreifen`).
 */
const PIECE_COUNT_TYRES =
  /^[^\p{L}\d]*(\d{1,2})\s+(?:(?:winter|sommer|ganzjahres|allwetter)[\s-]?)?(?:reifen|(?:komplett)?räder)(?!\p{L})/giu;

/** A count without a digit. */
const PIECE_COUNT_WORD = /(?<!\p{L})doppelpack(?!\p{L})/giu;

/**
 * `mit 50 Stück Backpapier`, `inkl. 4er Set Tassen`: that many of something
 * else come along. Not so in a `Pack mit 10 Stück Filtern`.
 */
const COMES_ALONG =
  /(?<!(?:pack|packung|paket|set|satz|box|karton)\s+)(?:(?<!\p{L})(?:mit|inkl\.?|inklusive|samt|plus)|\+)\s*$/iu;
const SOMETHING_ELSE = /^[\s-]*(?!\p{L}*(?:reifen|räder))\p{L}/iu;

/** Set vocabulary carrying no number of its own. */
const SET_VOCABULARY =
  /(?<![\w])(komplettsatz|reifensatz|radsatz|satz|set)(?![\w])/gi;

interface DetectedMarker {
  kind: "multiplier" | "piece-count";
  marker: string;
  count: number;
  /**
   * Whether the number can only mean the quantity: a piece count, a multiplier
   * opening the title, or one before a tyre size.
   *
   * Anywhere else `2x` describes the goods as often as it counts them
   * (`Monitor 2x HDMI`, `Kamera mit 10x Zoom`).
   */
  stated: boolean;
}

/** Every number in the title that could be a quantity. */
export function detectExplicitMarkers(title: string): DetectedMarker[] {
  const collect = (
    pattern: RegExp,
    kind: DetectedMarker["kind"],
    isStated: (before: string, after: string) => boolean,
    wordCount?: number,
  ): DetectedMarker[] =>
    [...title.matchAll(pattern)].flatMap((match) => {
      const before = title.slice(0, match.index);
      const after = title.slice(match.index + match[0].length);
      if (
        kind === "piece-count" &&
        COMES_ALONG.test(before) &&
        SOMETHING_ELSE.test(after)
      ) {
        return [];
      }
      return {
        kind,
        marker: match[0].trim(),
        count: wordCount ?? Number(match[1]),
        stated: isStated(before, after),
      };
    });

  return [
    ...collect(
      MULTIPLIER,
      "multiplier",
      (before, after) =>
        !/[\p{L}\d]/u.test(before) || BEFORE_TYRE_SIZE.test(after),
    ),
    ...collect(MULTIPLIER_TRAILING, "multiplier", () => false),
    ...collect(PIECE_COUNT, "piece-count", () => true),
    ...collect(PIECE_COUNT_ER, "piece-count", () => true),
    ...collect(PIECE_COUNT_TYRES, "piece-count", () => true),
    ...collect(PIECE_COUNT_WORD, "piece-count", () => true, 2),
  ];
}

/** The first set-vocabulary word in the title, if any. */
export function detectSetVocabulary(title: string): string | null {
  const scoped = new RegExp(SET_VOCABULARY.source, SET_VOCABULARY.flags);
  const match = scoped.exec(title);
  return match?.[0] ?? null;
}

function toEvidence(marker: DetectedMarker): ResolutionEvidence {
  return marker.kind === "multiplier"
    ? { kind: "multiplier", marker: marker.marker, count: marker.count }
    : { kind: "piece-count", marker: marker.marker, count: marker.count };
}

// ---------------------------------------------------------------------------
// Resolution
// ---------------------------------------------------------------------------

function resolved(
  input: UnitResolutionInput,
  bundleCount: number,
  evidence: ResolutionEvidence,
  confidence: ResolutionConfidence,
  price: number,
): ResolvedUnit {
  return {
    verdict: "resolved",
    price,
    bundleCount,
    perUnitPrice: price / bundleCount,
    evidence,
    confidence,
    desiredQuantity: input.desiredQuantity,
    quantityMismatch: bundleCount !== input.desiredQuantity,
  };
}

function unknown(
  reason: UnknownReason,
  evidence: ResolutionEvidence[] = [],
): UnknownUnit {
  return { verdict: "unknown", reason, evidence };
}

/**
 * Determines how many items an offer's price covers.
 *
 * Precedence: a stated count wins outright. A number that could also describe
 * the goods counts only when it says what the user asked for, and is ignored
 * otherwise: dividing a price by `10x Zoom` reports a tenth of it, and that is
 * a false alert. Set vocabulary is consulted when no number was found —
 * otherwise `4x … Satz` for a spec wanting 2 would register as a contradiction
 * between a strong signal and a weak one, which is not a real conflict.
 */
export function resolveUnit(input: UnitResolutionInput): UnitResolution {
  const { price, title, desiredQuantity } = input;

  // A priceless offer cannot be normalized no matter how clear its title is.
  if (price === null || !Number.isFinite(price)) {
    return unknown("missing-price");
  }

  const detected = detectExplicitMarkers(title);
  const stated = detected.filter((marker) => marker.stated);
  const markers =
    stated.length > 0
      ? stated
      : detected.filter((marker) => marker.count === desiredQuantity);

  if (markers.length > 0) {
    const distinct = new Set(markers.map((m) => m.count));

    if (distinct.size > 1) {
      return unknown("conflicting-markers", markers.map(toEvidence));
    }

    const [first] = markers;
    // Guaranteed by markers.length > 0; narrows for noUncheckedIndexedAccess.
    if (first === undefined) return unknown("absent-marker");

    // Somebody who wants one pays for the whole pack, however many it holds:
    // no answer to the question would change the price.
    const { count } = first;
    const matters = desiredQuantity > 1;
    if (count < 1 || (matters && count > MAX_PLAUSIBLE_BUNDLE_COUNT)) {
      return unknown("implausible-count", markers.map(toEvidence));
    }

    return resolved(input, count, toEvidence(first), "explicit", price);
  }

  const setWord = detectSetVocabulary(title);
  if (setWord !== null) {
    if (desiredQuantity < 1 || desiredQuantity > MAX_PLAUSIBLE_BUNDLE_COUNT) {
      return unknown("implausible-count", [
        { kind: "set-vocabulary", marker: setWord, count: desiredQuantity },
      ]);
    }
    return resolved(
      input,
      desiredQuantity,
      { kind: "set-vocabulary", marker: setWord, count: desiredQuantity },
      "inferred",
      price,
    );
  }

  // No marker at all. Silence means "one item" when the user wants one item,
  // and means nothing whatsoever when they want several.
  if (desiredQuantity === 1) {
    return resolved(
      input,
      1,
      { kind: "bundling-implausible" },
      "assumed",
      price,
    );
  }

  return unknown("absent-marker");
}

// ---------------------------------------------------------------------------
// Threshold comparison
// ---------------------------------------------------------------------------

export type ThresholdScope = "per_unit" | "total";

/**
 * What an offer costs on the basis a target is set on.
 *
 * `total` is what has to be paid to get the wanted quantity: the offer, bought
 * as often as it takes. Four single tyres cost four times the price of one. A
 * set of four costs the whole set even when only two are wanted: half its price
 * is one that nobody can pay.
 *
 * `per_unit` is the price of one piece out of the offer. For somebody who
 * wants a single piece the two bases are the same, so a pack of two costs them
 * the pack.
 */
export function costOnBasis(
  offer: { price: number; bundleCount: number },
  quantity: number,
  scope: ThresholdScope,
): number {
  return scope === "per_unit" && quantity > 1
    ? offer.price / offer.bundleCount
    : offer.price * Math.ceil(quantity / offer.bundleCount);
}

/**
 * The value to compare against a threshold.
 *
 * Takes a {@link ResolvedUnit}, not a {@link UnitResolution}: an `unknown`
 * result cannot be passed at all, so "never compare an unresolved offer" is
 * enforced by the type system rather than by a runtime guard someone can skip.
 */
export function comparisonValue(
  resolution: ResolvedUnit,
  scope: ThresholdScope,
): number {
  return costOnBasis(resolution, resolution.desiredQuantity, scope);
}

// ---------------------------------------------------------------------------
// Specification adapter
// ---------------------------------------------------------------------------

/**
 * Resolves an offer against a real product specification.
 *
 * The desired quantity comes from the spec rather than being passed loose —
 * `resolveUnit` predates `ProductSpec` existing and keeps its narrow input so
 * the rules stay testable without constructing a whole specification.
 *
 * Where the shop words its title otherwise than the search did, the one that
 * states a number counts, and the shop's own before the other.
 */
export function resolveOfferForSpec(
  spec: Pick<ProductSpec, "quantity">,
  offer: Worded & { price: number | null },
): UnitResolution {
  const read = (title: string) =>
    resolveUnit({
      price: offer.price,
      title,
      desiredQuantity: spec.quantity,
    });
  const [own, ...others] = titlesOf(offer);
  const first = read(own);
  const resolved = [first, ...others.map(read)].filter(
    (resolution) => resolution.verdict === "resolved",
  );
  return (
    resolved.find(({ confidence }) => confidence === "explicit") ??
    resolved[0] ??
    first
  );
}
