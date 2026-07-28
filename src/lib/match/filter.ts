/**
 * Deterministic offer matching.
 *
 * Decides whether a found offer is the thing the user asked for. This runs on
 * every offer of every product on every run, which is exactly why it must not
 * involve a model: the cost, the latency and — worst — the inability to
 * explain why an offer was accepted would all be unacceptable at that volume.
 *
 * The model's turn comes only for `uncertain`, which is a first-class outcome
 * meaning "a human or a model must decide", never a polite rejection.
 *
 * Pure by construction: specification and offer in, verdict out. No database,
 * no clock, no network.
 */
import {
  comparisonValue,
  type ResolvedUnit,
  type UnitResolution,
} from "@/lib/price/unit";
import type { RawOffer } from "@/lib/search/serpapi";
import type { ProductSpec } from "@/lib/spec";

import {
  detectCondition,
  hasMatcher,
  matchAttribute,
  type AttributeVerdict,
} from "./attributes";

// ---------------------------------------------------------------------------
// Verdict
// ---------------------------------------------------------------------------

export type MatchRule =
  | "required-tokens"
  | "required-attributes"
  | "uncheckable-attribute"
  | "brand"
  | "condition"
  | "price"
  | "unresolved-unit"
  | "not-discriminating";

/**
 * Structured rather than a formatted string: the same value has to serve a log
 * line, a German review question, and — eventually — the rule that turns
 * "yes, that fits" into a permanent `mustInclude` token. A pre-formatted
 * message serves the first and blocks the third.
 */
export type RejectReason =
  | { rule: "required-tokens"; missingToken: string }
  | { rule: "required-attributes"; attribute: string; required: string }
  | { rule: "brand"; allowed: string[] }
  | { rule: "condition"; required: "new" | "used"; found: "new" | "used" }
  | {
      rule: "price";
      comparisonValue: number;
      threshold: number;
      bound: "below" | "above";
    };

export type UncertainReason =
  | { rule: "unresolved-unit"; detail: string }
  | { rule: "not-discriminating" }
  | { rule: "uncheckable-attribute"; attribute: string; required: string };

export type Classification =
  | { verdict: "accept"; rulesApplied: MatchRule[] }
  | { verdict: "reject"; reason: RejectReason }
  | { verdict: "uncertain"; reason: UncertainReason };

// ---------------------------------------------------------------------------
// Price plausibility band
// ---------------------------------------------------------------------------

/**
 * Deliberately asymmetric.
 *
 * Far *below* the target is suspicious: it usually means a wrong product (a
 * valve cap returned for a tyre query) or a single item priced as a set. Far
 * *above* is merely expensive — a premium brand can legitimately cost several
 * times a budget target, and rejecting it would erase the history that shows a
 * price approaching the target, which is the point of tracking.
 *
 * Named constants because there is no live data behind these numbers yet;
 * tightening them later should be one line plus a test.
 */
export const MIN_PLAUSIBLE_FACTOR = 0.15;
export const MAX_PLAUSIBLE_FACTOR = 5;

// ---------------------------------------------------------------------------
// Individual rules
// ---------------------------------------------------------------------------

function checkRequiredTokens(
  spec: ProductSpec,
  title: string,
): RejectReason | null {
  const haystack = title.toLowerCase();

  for (const token of spec.matchRules.mustInclude) {
    if (!haystack.includes(token.toLowerCase())) {
      return { rule: "required-tokens", missingToken: token };
    }
  }
  return null;
}

/**
 * Checks the specification's required attributes.
 *
 * Returns a rejection for the first contradicted attribute, or — when nothing
 * is contradicted — the first attribute the system has no matcher for, so the
 * caller can escalate it.
 *
 * Contradictions are collected across ALL attributes before any escalation is
 * reported: an offer that contradicts the size is wrong whether or not some
 * other attribute is uncheckable, and reporting the uncheckable one would put
 * a question in the review queue about the wrong thing.
 */
function checkRequiredAttributes(
  spec: ProductSpec,
  title: string,
): { reject: RejectReason } | { escalate: UncertainReason } | null {
  let firstUncheckable: UncertainReason | null = null;

  for (const [key, required] of Object.entries(spec.requiredAttributes)) {
    if (!hasMatcher(key)) {
      firstUncheckable ??= {
        rule: "uncheckable-attribute",
        attribute: key,
        required,
      };
      continue;
    }

    const verdict: AttributeVerdict | null = matchAttribute(
      key,
      required,
      title,
    );
    if (verdict === "contradicted") {
      return {
        reject: { rule: "required-attributes", attribute: key, required },
      };
    }
  }

  return firstUncheckable === null ? null : { escalate: firstUncheckable };
}

function checkBrand(spec: ProductSpec, title: string): RejectReason | null {
  // An empty allowlist means "any brand", never "no brand".
  if (!spec.matchRules.mustMatchBrand || spec.brandAllowlist.length === 0) {
    return null;
  }

  const haystack = title.toLowerCase();
  const hit = spec.brandAllowlist.some((brand) =>
    haystack.includes(brand.toLowerCase()),
  );

  return hit ? null : { rule: "brand", allowed: spec.brandAllowlist };
}

function checkCondition(spec: ProductSpec, title: string): RejectReason | null {
  if (spec.condition === "any") return null;

  const found = detectCondition(title);
  // Rejecting an unstated condition would discard almost everything, because
  // merchant titles rarely mention it.
  if (found === null || found === spec.condition) return null;

  return { rule: "condition", required: spec.condition, found };
}

function checkPrice(
  spec: ProductSpec,
  resolution: ResolvedUnit,
): RejectReason | null {
  const threshold = spec.priceThreshold;
  if (threshold === undefined) return null;

  const value = comparisonValue(resolution, threshold.scope);

  if (value < threshold.amount * MIN_PLAUSIBLE_FACTOR) {
    return {
      rule: "price",
      comparisonValue: value,
      threshold: threshold.amount,
      bound: "below",
    };
  }
  if (value > threshold.amount * MAX_PLAUSIBLE_FACTOR) {
    return {
      rule: "price",
      comparisonValue: value,
      threshold: threshold.amount,
      bound: "above",
    };
  }
  return null;
}

/**
 * Whether the specification carries anything that could tell a matching offer
 * from a non-matching one.
 */
export function isDiscriminating(spec: ProductSpec): boolean {
  if (spec.matchRules.mustInclude.length > 0) return true;
  // A specification stating what the product must be is not loose merely
  // because nobody also wrote a token for it.
  if (Object.keys(spec.requiredAttributes).length > 0) return true;
  return spec.matchRules.mustMatchBrand && spec.brandAllowlist.length > 0;
}

// ---------------------------------------------------------------------------
// Classification
// ---------------------------------------------------------------------------

/**
 * Rule order is fixed so the explanation is stable across runs and versions.
 *
 * Price-independent rules go first on purpose: an offer for wheel rims should
 * be rejected because it is rims, not because its price looked odd — and an
 * offer that is wrong on its face never reaches a price comparison that may be
 * impossible anyway.
 *
 * The unit resolution is passed in rather than computed here: the pipeline
 * needs it regardless (to record the bundle count on the price point), and
 * computing it twice invites the two results diverging after a rule change.
 */
export function classifyOffer(
  spec: ProductSpec,
  offer: Pick<RawOffer, "rawTitle" | "price">,
  resolution: UnitResolution,
): Classification {
  const title = offer.rawTitle;

  const attributeOutcome = checkRequiredAttributes(spec, title);
  const attributeRejection =
    attributeOutcome !== null && "reject" in attributeOutcome
      ? attributeOutcome.reject
      : null;

  const priceIndependent =
    checkRequiredTokens(spec, title) ??
    attributeRejection ??
    checkBrand(spec, title) ??
    checkCondition(spec, title);

  if (priceIndependent !== null) {
    return { verdict: "reject", reason: priceIndependent };
  }

  // Only now: nothing above rejected, so an attribute nobody can check is the
  // most specific thing left to say. Skipping it silently is the defect this
  // rule exists to remove — a stored requirement that changes nothing.
  if (attributeOutcome !== null && "escalate" in attributeOutcome) {
    return { verdict: "uncertain", reason: attributeOutcome.escalate };
  }

  // A wrong product stays wrong regardless of what its price covers, which is
  // why this comes after the rules above and not before them.
  if (resolution.verdict === "unknown") {
    return {
      verdict: "uncertain",
      reason: { rule: "unresolved-unit", detail: resolution.reason },
    };
  }

  const priceFailure = checkPrice(spec, resolution);
  if (priceFailure !== null) {
    return { verdict: "reject", reason: priceFailure };
  }

  // Nothing rejected — but if the specification cannot discriminate, accepting
  // would mean accepting everything, and price points feed the chart, the KPI
  // row and the alert alike. Ask once instead; the answer can become a
  // permanent rule.
  if (!isDiscriminating(spec)) {
    return { verdict: "uncertain", reason: { rule: "not-discriminating" } };
  }

  const rulesApplied: MatchRule[] = ["required-tokens"];
  if (Object.keys(spec.requiredAttributes).length > 0) {
    rulesApplied.push("required-attributes");
  }
  if (spec.matchRules.mustMatchBrand && spec.brandAllowlist.length > 0) {
    rulesApplied.push("brand");
  }
  if (spec.condition !== "any") rulesApplied.push("condition");
  if (spec.priceThreshold !== undefined) rulesApplied.push("price");

  return { verdict: "accept", rulesApplied };
}

// ---------------------------------------------------------------------------
// Explanation
// ---------------------------------------------------------------------------

/**
 * German prose for a verdict, suitable for quoting in a review question.
 *
 * Kept separate from the structured reason on purpose — machines branch on the
 * reason, humans read this.
 */
export function describeClassification(result: Classification): string {
  if (result.verdict === "accept") {
    return "Alle Regeln erfüllt.";
  }

  if (result.verdict === "uncertain") {
    if (result.reason.rule === "uncheckable-attribute") {
      return `Das Pflichtattribut „${result.reason.attribute}" (${result.reason.required}) kann nicht automatisch geprüft werden.`;
    }
    return result.reason.rule === "not-discriminating"
      ? "Die Spezifikation ist zu unscharf, um automatisch zu entscheiden — es fehlen Pflichtangaben oder eine Markenvorgabe."
      : "Unklar, worauf sich der Preis bezieht (pro Stück oder pro Satz).";
  }

  switch (result.reason.rule) {
    case "required-tokens":
      return `Der Titel enthält „${result.reason.missingToken}" nicht.`;
    case "required-attributes":
      return `Pflichtattribut „${result.reason.attribute}" verlangt ${result.reason.required} — das Angebot widerspricht dem.`;
    case "brand":
      return `Keine der erlaubten Marken (${result.reason.allowed.join(", ")}) im Titel gefunden.`;
    case "condition":
      return `Zustand passt nicht: gesucht ${result.reason.required === "new" ? "neu" : "gebraucht"}, Angebot ist ${result.reason.found === "new" ? "neu" : "gebraucht"}.`;
    case "price":
      return result.reason.bound === "below"
        ? `Preis unplausibel niedrig (${result.reason.comparisonValue.toFixed(2)} € gegen Ziel ${result.reason.threshold.toFixed(2)} €) — vermutlich ein anderes Produkt.`
        : `Preis unplausibel hoch (${result.reason.comparisonValue.toFixed(2)} € gegen Ziel ${result.reason.threshold.toFixed(2)} €).`;
  }
}
