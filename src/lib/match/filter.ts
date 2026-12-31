/**
 * Deterministic offer matching.
 *
 * Decides whether a found offer is the thing the user asked for. This runs on
 * every offer of every product on every run, which is exactly why it must not
 * involve a model: the cost, the latency and — worst — the inability to
 * explain why an offer was accepted would all be unacceptable at that volume.
 *
 * `uncertain` is a first-class outcome meaning "only the user can decide this",
 * never a polite rejection. No model decides it either: what would settle the
 * question is missing from the title, and reading it again does not add it.
 *
 * Pure by construction: specification and offer in, verdict out. No database,
 * no clock, no network.
 */
import { describeUnknownReason } from "@/lib/price/format";
import {
  comparisonValue,
  type ResolvedUnit,
  type UnitResolution,
  type UnknownReason,
} from "@/lib/price/unit";
import type { RawOffer } from "@/lib/search/serpapi";
import type { ProductSpec } from "@/lib/spec";
import { attributeLabel } from "@/lib/spec-labels";

import {
  conditionOf,
  matchAttribute,
  uncheckableAttributes,
  unstatedAttribute,
  type OfferStatement,
} from "./attributes";
import { containsName, containsTerm } from "./terms";

// ---------------------------------------------------------------------------
// Verdict
// ---------------------------------------------------------------------------

export type MatchRule =
  | "required-tokens"
  | "required-attributes"
  | "uncheckable-attribute"
  | "unstated-attribute"
  | "brand"
  | "condition"
  | "monthly-rate"
  | "currency"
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
  | { rule: "monthly-rate" }
  | { rule: "currency"; required: string }
  | {
      rule: "price";
      comparisonValue: number;
      threshold: number;
      bound: "below" | "above";
    };

export type UncertainReason =
  | { rule: "unresolved-unit"; detail: UnknownReason }
  | { rule: "not-discriminating" }
  | { rule: "uncheckable-attribute"; attribute: string; required: string }
  | { rule: "unstated-attribute"; attribute: string; required: string };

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
  const missingToken = spec.matchRules.mustInclude.find(
    (token) => !containsTerm(title, token),
  );
  return missingToken === undefined
    ? null
    : { rule: "required-tokens", missingToken };
}

function checkRequiredAttributes(
  spec: ProductSpec,
  offer: OfferStatement,
): RejectReason | null {
  const contradicted = Object.entries(spec.requiredAttributes).find(
    ([key, required]) =>
      matchAttribute(key, required, offer) === "contradicted",
  );
  if (contradicted === undefined) return null;

  const [attribute, required] = contradicted;
  return { rule: "required-attributes", attribute, required };
}

function checkBrand(spec: ProductSpec, title: string): RejectReason | null {
  // An empty allowlist means "any brand", never "no brand".
  if (!spec.matchRules.mustMatchBrand || spec.brandAllowlist.length === 0) {
    return null;
  }

  return spec.brandAllowlist.some((brand) => containsName(title, brand))
    ? null
    : { rule: "brand", allowed: spec.brandAllowlist };
}

function checkCondition(
  spec: ProductSpec,
  offer: OfferStatement,
): RejectReason | null {
  if (spec.condition === "any") return null;

  const found = conditionOf(offer);
  // Rejecting an unstated condition would discard almost everything, because
  // merchant titles rarely mention it.
  if (found === null || found === spec.condition) return null;

  return { rule: "condition", required: spec.condition, found };
}

/**
 * Whether the number is a purchase price in the product's currency at all.
 *
 * A rejection rather than a question: no answer turns a monthly rate into the
 * price, or francs into euros.
 */
function checkComparable(
  offer: Pick<RawOffer, "currency" | "monthlyRate">,
  currency: string,
): RejectReason | null {
  if (offer.monthlyRate) return { rule: "monthly-rate" };

  // A listing that shows no currency is read as the product's own.
  return offer.currency === null || offer.currency === currency
    ? null
    : { rule: "currency", required: currency };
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
 *
 * `currency` is the one the product is tracked in. It is not part of the
 * specification, which names a currency only when it carries a target.
 */
export function classifyOffer(
  spec: ProductSpec,
  offer: OfferStatement & Pick<RawOffer, "currency" | "monthlyRate">,
  resolution: UnitResolution,
  currency: string,
): Classification {
  const title = offer.rawTitle;

  const rejection =
    checkRequiredTokens(spec, title) ??
    checkRequiredAttributes(spec, offer) ??
    checkBrand(spec, title) ??
    checkCondition(spec, offer) ??
    checkComparable(offer, currency) ??
    // An amount means nothing until it is known what it covers.
    (resolution.verdict === "resolved" ? checkPrice(spec, resolution) : null);

  if (rejection !== null) {
    return { verdict: "reject", reason: rejection };
  }

  // Only now: nothing above rejected, so an attribute nobody can check is the
  // most specific thing left to say. Skipping it silently is the defect this
  // rule exists to remove — a stored requirement that changes nothing.
  const [uncheckable] = uncheckableAttributes(spec);
  if (uncheckable !== undefined) {
    const [attribute, required] = uncheckable;
    return {
      verdict: "uncertain",
      reason: { rule: "uncheckable-attribute", attribute, required },
    };
  }

  // Before the unit: whether it is the product at all comes first, and the
  // card asks for the quantity either way.
  const unstated = unstatedAttribute(spec, offer);
  if (unstated !== undefined) {
    const [attribute, required] = unstated;
    return {
      verdict: "uncertain",
      reason: { rule: "unstated-attribute", attribute, required },
    };
  }

  if (resolution.verdict === "unknown") {
    return {
      verdict: "uncertain",
      reason: { rule: "unresolved-unit", detail: resolution.reason },
    };
  }

  // Nothing rejected — but if the specification cannot discriminate, accepting
  // would mean accepting everything, and price points feed the chart, the KPI
  // row and the alert alike. Ask once instead; the answer can become a
  // permanent rule.
  if (!isDiscriminating(spec)) {
    return { verdict: "uncertain", reason: { rule: "not-discriminating" } };
  }

  const rulesApplied: MatchRule[] = [
    "required-tokens",
    "monthly-rate",
    "currency",
  ];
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
// The question
// ---------------------------------------------------------------------------

/**
 * What the user is asked about an offer that only they can decide.
 *
 * Kept separate from the structured reason on purpose — machines branch on the
 * reason, humans read this. A rejection has no such sentence, because nobody
 * reads one: rejected offers are only counted, see `rejectionTally.ts`.
 */
export function describeUncertainty(reason: UncertainReason): string {
  switch (reason.rule) {
    case "uncheckable-attribute":
      return `Das Pflichtmerkmal „${attributeLabel(reason.attribute)}“ (${reason.required}) kann nicht automatisch geprüft werden.`;
    case "unstated-attribute":
      return `Der Titel sagt nichts zu „${attributeLabel(reason.attribute)}“ — gesucht ist ${reason.required}.`;
    case "not-discriminating":
      return "Die Spezifikation ist zu unscharf, um automatisch zu entscheiden — es fehlen Pflichtangaben oder eine Markenvorgabe.";
    case "unresolved-unit":
      return `${describeUnknownReason(reason.detail)}.`;
  }
}
