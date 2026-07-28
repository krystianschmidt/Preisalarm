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
import type { ProductSpec } from "../spec";

// ---------------------------------------------------------------------------
// Result types
// ---------------------------------------------------------------------------

/**
 * How the bundle count was established. Ordered by strength; see
 * {@link CONFIDENCE_RANK}.
 *
 * - `explicit`  — a number in the title said so (`4x`, `4 Stück`)
 * - `inferred`  — set vocabulary implies a bundle, size taken from the spec
 * - `assumed`   — no marker, and bundling is implausible for this spec
 */
export type ResolutionConfidence = "explicit" | "inferred" | "assumed";

export const CONFIDENCE_RANK: Record<ResolutionConfidence, number> = {
  explicit: 3,
  inferred: 2,
  assumed: 1,
};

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
  /** Items the offer price covers. Always >= 1. */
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

/**
 * Spaced multiplier: `4 x 205/55`. The whitespace is what separates a count
 * from the following text, so a digit may legitimately follow.
 */
const MULTIPLIER_SPACED = /(?<![\w\d/.,-])(\d{1,2})\s+[x×]\s+/gi;

/**
 * Tight multiplier: `4x Continental`, `4×`. A digit must NOT follow, which is
 * what keeps bolt patterns (`5x112`, `4x100`) and rim sizes (`7x16`) out.
 */
const MULTIPLIER_TIGHT = /(?<![\w\d/.,-])(\d{1,2})\s*[x×](?!\s*\d)/gi;

/** Trailing multiplier: `Continental x4`. */
const MULTIPLIER_TRAILING = /(?<![\w\d])[x×]\s*(\d{1,2})(?![\d\w])/gi;

/** Explicit piece counts: `4 Stück`, `4 Stk`, `4 St.`. */
const PIECE_COUNT = /(?<!\d)(\d{1,2})\s*(stück|stueck|stk\.?|st\.)(?![\w])/gi;

/**
 * German `Ner` form: `4er`. Capped at two digits so tyre-width slang
 * (`195er Reifen`) cannot be read as a pack size.
 */
const PIECE_COUNT_ER = /(?<!\d)(\d{1,2})er(?![\w])/gi;

/** Set vocabulary carrying no number of its own. */
const SET_VOCABULARY =
  /(?<![\w])(komplettsatz|reifensatz|radsatz|satz|set)(?![\w])/gi;

interface DetectedMarker {
  kind: "multiplier" | "piece-count";
  marker: string;
  count: number;
}

function collectMatches(
  title: string,
  pattern: RegExp,
  kind: DetectedMarker["kind"],
  captureGroup = 1,
): DetectedMarker[] {
  const found: DetectedMarker[] = [];
  // Fresh regex per call: the source patterns are global and stateful.
  const scoped = new RegExp(pattern.source, pattern.flags);

  for (const match of title.matchAll(scoped)) {
    const raw = match[captureGroup];
    if (raw === undefined) continue;

    const count = Number.parseInt(raw, 10);
    if (!Number.isFinite(count)) continue;

    found.push({ kind, marker: match[0].trim(), count });
  }
  return found;
}

/** Every explicit numeric marker in the title, in no particular order. */
export function detectExplicitMarkers(title: string): DetectedMarker[] {
  return [
    ...collectMatches(title, MULTIPLIER_SPACED, "multiplier"),
    ...collectMatches(title, MULTIPLIER_TIGHT, "multiplier"),
    ...collectMatches(title, MULTIPLIER_TRAILING, "multiplier"),
    ...collectMatches(title, PIECE_COUNT, "piece-count"),
    ...collectMatches(title, PIECE_COUNT_ER, "piece-count"),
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
 * Precedence: explicit numeric markers win outright. Set vocabulary is only
 * consulted when no number was found — otherwise `4x … Satz` for a spec
 * wanting 2 would register as a contradiction between a strong signal and a
 * weak one, which is not a real conflict.
 */
export function resolveUnit(input: UnitResolutionInput): UnitResolution {
  const { price, title, desiredQuantity } = input;

  // A priceless offer cannot be normalized no matter how clear its title is.
  if (price === null || !Number.isFinite(price)) {
    return unknown("missing-price");
  }

  const markers = detectExplicitMarkers(title);

  if (markers.length > 0) {
    const distinct = new Set(markers.map((m) => m.count));

    if (distinct.size > 1) {
      return unknown("conflicting-markers", markers.map(toEvidence));
    }

    const [first] = markers;
    // Guaranteed by markers.length > 0; narrows for noUncheckedIndexedAccess.
    if (first === undefined) return unknown("absent-marker");

    const count = first.count;
    if (count < 1 || count > MAX_PLAUSIBLE_BUNDLE_COUNT) {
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

export interface PriceThreshold {
  scope: ThresholdScope;
  amount: number;
  currency?: string;
}

/**
 * The value to compare against a threshold.
 *
 * Takes a {@link ResolvedUnit}, not a {@link UnitResolution}: an `unknown`
 * result cannot be passed at all, so "never compare an unresolved offer" is
 * enforced by the type system rather than by a runtime guard someone can skip.
 *
 * For `total` scope this multiplies by the **desired** quantity, not by the
 * offer's bundle count — an offer selling two tyres is judged on what four
 * would cost, which is the question the user actually asked. Comparing the raw
 * offer price instead would silently favour offers that bundle fewer items.
 */
export function comparisonValue(
  resolution: ResolvedUnit,
  scope: ThresholdScope,
): number {
  return scope === "per_unit"
    ? resolution.perUnitPrice
    : resolution.perUnitPrice * resolution.desiredQuantity;
}

/** True when the offer meets (is at or below) the threshold. */
export function meetsThreshold(
  resolution: ResolvedUnit,
  threshold: PriceThreshold,
): boolean {
  return comparisonValue(resolution, threshold.scope) <= threshold.amount;
}

// ---------------------------------------------------------------------------
// Specification adapters
// ---------------------------------------------------------------------------

/**
 * Resolves an offer against a real product specification.
 *
 * The desired quantity comes from the spec rather than being passed loose —
 * `resolveUnit` predates `ProductSpec` existing and keeps its narrow input so
 * the rules stay testable without constructing a whole specification.
 */
export function resolveOfferForSpec(
  spec: Pick<ProductSpec, "quantity">,
  offer: { price: number | null; rawTitle: string },
): UnitResolution {
  return resolveUnit({
    price: offer.price,
    title: offer.rawTitle,
    desiredQuantity: spec.quantity,
  });
}

/**
 * True when a resolved offer meets the specification's threshold.
 *
 * Returns `false` when the specification carries no threshold: such a product
 * is tracked for price history and never alerts.
 */
export function meetsSpecThreshold(
  spec: Pick<ProductSpec, "priceThreshold">,
  resolution: ResolvedUnit,
): boolean {
  if (!spec.priceThreshold) return false;
  return meetsThreshold(resolution, spec.priceThreshold);
}
