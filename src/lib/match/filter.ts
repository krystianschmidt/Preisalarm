/**
 * The rules: what a specification says about an offer, without anybody reading
 * the title.
 *
 * Where somebody has looked at the offer's page there are two titles, the one
 * it was found by and the shop's own. A wrong word in either turns it away, and
 * a required one may stand in either.
 *
 * They run on every offer on every run and settle everything that is a fact:
 * currency, condition, required and excluded words, measures, price. Their no
 * stands. What takes reading — is this the device or its case? — is left to the
 * assistant, if there is one, and to the user. `src/lib/match/decide.ts` puts
 * the three together.
 *
 * `uncertain` is a first-class outcome, never a polite rejection.
 *
 * Pure by construction: specification and offer in, verdict out. No database,
 * no clock, no network.
 */
import { describeUnknownReason } from "@/lib/price/format";
import {
  comparisonValue,
  type UnitResolution,
  type UnknownReason,
} from "@/lib/price/unit";
import { titlesOf, type OfferPage, type RawOffer } from "@/lib/search/offer";
import { usedLimitOf, type ProductSpec } from "@/lib/spec";
import { attributeLabel, attributeValueLabel } from "@/lib/spec-labels";
import { formatRating } from "@/lib/ui/text";

import {
  conditionOf,
  matchAttribute,
  namedOnPage,
  uncheckableAttributes,
  unstatedAttributes,
  type OfferStatement,
} from "./attributes";
import { contractSign, lookalikeMarker, otherModel } from "./lookalike";
import { containsName, containsTerm, hasRequired } from "./terms";

// ---------------------------------------------------------------------------
// Verdict
// ---------------------------------------------------------------------------

/**
 * Structured rather than a formatted string: the same value has to serve a log
 * line, a German review question, and the rule that turns "yes, that fits" into
 * a permanent `mustInclude` token. A pre-formatted message serves the first and
 * blocks the third.
 */
export type RejectReason =
  | { rule: "excluded-term"; term: string }
  | { rule: "required-tokens"; missingToken: string }
  | { rule: "required-any"; terms: string[] }
  | { rule: "required-attributes"; attribute: string; required: string }
  | { rule: "brand"; allowed: string[] }
  | { rule: "merchant"; merchant: string }
  | { rule: "condition"; required: "new" | "used"; found: "new" | "used" }
  | { rule: "lookalike"; marker: string }
  /** What gives it away: the title, or the shop that leaves it unsaid. */
  | { rule: "contract"; by: "title" | "merchant" }
  | { rule: "other-model"; model: string }
  | { rule: "rating"; minimum: number }
  | { rule: "monthly-rate" }
  | { rule: "currency"; required: string }
  | {
      /** Too cheap to be true: below the least that is believed. */
      rule: "price";
      comparisonValue: number;
      limit: number;
    }
  | { rule: "used-price"; limit: number }
  /** Read by the assistant and found to be something else. In its own words. */
  | { rule: "assistant"; verdict: string }
  /** Unclear, and so dear that the answer would change nothing. */
  | { rule: "not-worth-asking"; doubt: UncertainReason };

export type UncertainReason =
  | { rule: "unresolved-unit"; detail: UnknownReason }
  | { rule: "not-discriminating" }
  | { rule: "uncheckable-attribute"; attribute: string; required: string }
  | { rule: "unstated-attribute"; attribute: string; required: string }
  /** The assistant read the title and could not tell. In its own words. */
  | { rule: "assistant"; doubt: string };

export type MatchRule = RejectReason["rule"] | UncertainReason["rule"];

// ---------------------------------------------------------------------------
// Price plausibility
// ---------------------------------------------------------------------------

/**
 * Below this share of the target a price is not believed. It usually belongs to
 * something else: a valve cap returned for a tyre query, or a single item
 * priced as a set.
 *
 * There is no upper bound. An expensive offer is honest about being one, it is
 * never the best price and never announced. With a bound, lowering the target
 * emptied the product page.
 *
 * Guessed: the recorded offers gave no reason to move it.
 */
export const MIN_PLAUSIBLE_FACTOR = 0.15;

/**
 * And below this share of what the same thing usually costs. The target may be
 * far from that. Chosen, and low: a real bargain must not be thrown away.
 */
export const MIN_USUAL_FACTOR = 0.2;

// ---------------------------------------------------------------------------
// Individual rules
// ---------------------------------------------------------------------------

/** What the rules are told about an offer. */
export type JudgedOffer = OfferStatement &
  Pick<RawOffer, "currency" | "monthlyRate"> &
  Partial<Pick<RawOffer, "merchant" | "rating" | "reviews">>;

interface Case {
  spec: ProductSpec;
  offer: JudgedOffer;
  /** The shop's own first. */
  titles: readonly string[];
  resolution: UnitResolution;
  currency: string;
  usual: number | null;
}

/** What the product is called and looked for by. */
const calledBy = ({ title, searchQueries }: ProductSpec): string[] => [
  title,
  ...searchQueries,
];

/** The first thing any of the titles gives away, or null. */
const givenAway = (
  titles: readonly string[],
  sign: (title: string) => string | null,
): string | null => titles.map(sign).find((found) => found !== null) ?? null;

/** Fewer ratings say more about the raters than about the product. */
const ENOUGH_RATINGS = 5;

/**
 * Every rule that can turn an offer away, each with everything it objects to.
 *
 * Rule order is fixed so the explanation is stable across runs and versions.
 * Price-independent rules go first on purpose: an offer for wheel rims should
 * be rejected because it is rims, not because its price looked odd.
 */
const REJECTIONS: readonly ((of: Case) => RejectReason[])[] = [
  ({ spec, titles }) =>
    spec.matchRules.mustExclude
      .filter((term) => titles.some((title) => containsTerm(title, term)))
      .map((term) => ({ rule: "excluded-term", term })),

  ({ spec, titles }) =>
    spec.matchRules.mustInclude
      .filter(
        (token) =>
          !titles.some((title) => hasRequired(title, token, calledBy(spec))),
      )
      .map((missingToken) => ({ rule: "required-tokens", missingToken })),

  ({ spec, titles }) => {
    const terms = spec.matchRules.mustIncludeAny;
    return terms.length === 0 ||
      terms.some((term) =>
        titles.some((title) => hasRequired(title, term, calledBy(spec))),
      )
      ? []
      : [{ rule: "required-any", terms }];
  },

  ({ spec, offer }) =>
    Object.entries(spec.requiredAttributes)
      .filter(
        ([key, required]) =>
          matchAttribute(key, required, offer) === "contradicted",
      )
      .map(([attribute, required]) => ({
        rule: "required-attributes",
        attribute,
        required,
      })),

  // An empty allowlist means "any brand", never "no brand".
  ({ spec, titles }) =>
    !spec.matchRules.mustMatchBrand ||
    spec.brandAllowlist.length === 0 ||
    spec.brandAllowlist.some((brand) =>
      titles.some((title) => containsName(title, brand)),
    )
      ? []
      : [{ rule: "brand", allowed: spec.brandAllowlist }],

  ({ spec, offer: { merchant } }) =>
    spec.matchRules.excludeMerchants
      .filter((name) => merchant != null && containsName(merchant, name))
      .map((name) => ({ rule: "merchant", merchant: name })),

  // Rejecting an unstated condition would discard almost everything, because
  // merchant titles rarely mention it.
  ({ spec: { condition }, offer }) => {
    const found = conditionOf(offer);
    return condition === "any" || found === null || found === condition
      ? []
      : [{ rule: "condition", required: condition, found }];
  },

  ({ spec, titles }) => {
    const marker = givenAway(titles, (title) => lookalikeMarker(title, spec));
    return marker === null ? [] : [{ rule: "lookalike", marker }];
  },

  // Read as one: „ohne Vertrag“ in either of them is enough.
  ({ spec, offer: { merchant }, titles }) => {
    const by = contractSign(titles.join(" | "), merchant ?? null, spec);
    return by === null ? [] : [{ rule: "contract", by }];
  },

  ({ spec, titles }) => {
    const model = givenAway(titles, (title) => otherModel(title, spec));
    return model === null ? [] : [{ rule: "other-model", model }];
  },

  // An offer without a rating is not a badly rated one.
  ({ spec, offer: { rating, reviews } }) => {
    const minimum = spec.quality.minRating;
    return minimum === undefined ||
      rating == null ||
      (reviews ?? 0) < ENOUGH_RATINGS ||
      rating >= minimum
      ? []
      : [{ rule: "rating", minimum }];
  },

  // Whether the number is a purchase price in the product's currency at all. A
  // rejection rather than a question: no answer turns a monthly rate into the
  // price, or francs into euros. A listing that shows no currency is read as
  // the product's own.
  ({ offer }) => (offer.monthlyRate ? [{ rule: "monthly-rate" }] : []),
  ({ offer, currency }) =>
    offer.currency === null || offer.currency === currency
      ? []
      : [{ rule: "currency", required: currency }],

  // An amount means nothing until it is known what it covers.
  ({ spec: { priceThreshold: target }, resolution, usual }) => {
    if (resolution.verdict !== "resolved") return [];
    const value = comparisonValue(resolution, target?.scope ?? "total");
    const limit = Math.max(
      (target?.amount ?? 0) * MIN_PLAUSIBLE_FACTOR,
      (usual ?? 0) * MIN_USUAL_FACTOR,
    );
    return value < limit
      ? [{ rule: "price", comparisonValue: value, limit }]
      : [];
  },

  ({ spec, offer, resolution }) => {
    const limit = usedLimitOf(spec);
    return limit !== undefined &&
      resolution.verdict === "resolved" &&
      conditionOf(offer) === "used" &&
      comparisonValue(resolution, spec.priceThreshold?.scope ?? "total") > limit
      ? [{ rule: "used-price", limit }]
      : [];
  },
];

/**
 * Names an objection, so that an answer to it can be recognised.
 *
 * With what was asked for: somebody who said that a listing without a size does
 * have the right one has said nothing about the size asked for tomorrow.
 */
export function objectionKey(reason: RejectReason | UncertainReason): string {
  switch (reason.rule) {
    case "excluded-term":
      return `${reason.rule}:${reason.term}`;
    case "required-tokens":
      return `${reason.rule}:${reason.missingToken}`;
    case "required-any":
      return `${reason.rule}:${reason.terms.join("|")}`;
    case "required-attributes":
    case "uncheckable-attribute":
    case "unstated-attribute":
      return `attribute:${reason.attribute}=${reason.required}`;
    case "condition":
      return `${reason.rule}:${reason.required}`;
    case "rating":
      return `${reason.rule}:${reason.minimum}`;
    case "used-price":
      return `${reason.rule}:${reason.limit}`;
    case "contract":
      return `${reason.rule}:${reason.by}`;
    case "other-model":
      return `${reason.rule}:${reason.model}`;
    default:
      return reason.rule;
  }
}

/** Nothing anybody says turns these into a price that can be compared. */
export function canBeSetAside({ rule }: { rule: string | null }): boolean {
  return rule !== "monthly-rate" && rule !== "currency";
}

/**
 * Whether the specification carries anything that could tell a matching offer
 * from a non-matching one.
 */
export function isDiscriminating(spec: ProductSpec): boolean {
  if (spec.matchRules.mustInclude.length > 0) return true;
  if (spec.matchRules.mustIncludeAny.length > 0) return true;
  // A specification stating what the product must be is not loose merely
  // because nobody also wrote a token for it.
  if (Object.keys(spec.requiredAttributes).length > 0) return true;
  return spec.matchRules.mustMatchBrand && spec.brandAllowlist.length > 0;
}

// ---------------------------------------------------------------------------
// Objections
// ---------------------------------------------------------------------------

/** Everything the rules have against an offer, the first objection first. */
export interface Objections {
  rejections: RejectReason[];
  doubts: UncertainReason[];
}

/**
 * What the rules make of an offer.
 *
 * The unit resolution is passed in rather than computed here: the pipeline
 * needs it regardless (to record the bundle count on the price point), and
 * computing it twice invites the two results diverging after a rule change.
 *
 * `currency` is the one the product is tracked in. It is not part of the
 * specification, which names a currency only when it carries a target. `usual`
 * is what such a thing usually costs, where that is known.
 */
export function objectionsTo(
  spec: ProductSpec,
  offer: JudgedOffer,
  resolution: UnitResolution,
  currency: string,
  usual: number | null = null,
): Objections {
  const of: Case = {
    spec,
    offer,
    titles: titlesOf(offer),
    resolution,
    currency,
    usual,
  };
  return {
    rejections: REJECTIONS.flatMap((rule) => rule(of)),
    doubts: doubtsAbout(of),
  };
}

/** What only the user can settle, the most specific first. */
function doubtsAbout({ spec, offer, resolution }: Case): UncertainReason[] {
  const doubts: UncertainReason[] = [];

  // An attribute nobody can check. Skipping it silently is the defect this
  // rule exists to remove — a stored requirement that changes nothing.
  for (const [attribute, required] of uncheckableAttributes(spec)) {
    doubts.push({ rule: "uncheckable-attribute", attribute, required });
  }

  // Before the unit: whether it is the product at all comes first, and the
  // card asks for the quantity either way.
  for (const [attribute, required] of unstatedAttributes(spec, offer)) {
    doubts.push({ rule: "unstated-attribute", attribute, required });
  }

  if (resolution.verdict === "unknown") {
    doubts.push({ rule: "unresolved-unit", detail: resolution.reason });
  }

  // If the specification cannot discriminate, accepting would mean accepting
  // everything, and price points feed the chart, the key figures and the alert
  // alike.
  if (!isDiscriminating(spec)) doubts.push({ rule: "not-discriminating" });

  return doubts;
}

// ---------------------------------------------------------------------------
// The question
// ---------------------------------------------------------------------------

/** What neither a title nor the page settles, and what stands there instead. */
function describeUnstated(
  { attribute, required }: { attribute: string; required: string },
  page: OfferPage | null,
): string {
  const label = attributeLabel(attribute);
  const named = namedOnPage(attribute, page);
  const silent =
    page === null
      ? `Der Titel sagt nichts zu „${label}“`
      : named === null
        ? `Weder der Titel noch die Seite des Angebots sagt etwas zu „${label}“`
        : `Der Titel sagt nichts zu „${label}“, auf der Seite steht ${named}`;
  return `${silent} — gesucht ist ${required}.`;
}

/**
 * What the user is asked about an offer that only they can decide. `page` is
 * what was found where somebody has looked for it already.
 *
 * Kept separate from the structured reason on purpose — machines branch on the
 * reason, humans read this.
 */
export function describeUncertainty(
  reason: UncertainReason,
  page: OfferPage | null = null,
): string {
  switch (reason.rule) {
    case "uncheckable-attribute":
      return `Das Merkmal „${attributeLabel(reason.attribute)}“ (${reason.required}) kann nicht automatisch geprüft werden.`;
    case "unstated-attribute":
      return describeUnstated(reason, page);
    case "not-discriminating":
      return "Die Beschreibung ist zu offen, um allein nach Regeln zu entscheiden. Es hilft ein Wort, das im Titel stehen muss, ein Maß oder die KI-Hilfe.";
    case "unresolved-unit":
      return `${describeUnknownReason(reason.detail)}.`;
    case "assistant":
      return reason.doubt;
  }
}

/** It can be asked for as an attribute as well. */
const wrongCondition = (required: string): string =>
  required === "new"
    ? "Gebraucht, gesucht ist neu"
    : "Neu, gesucht ist gebraucht";

/** Why an offer was sorted out, beside the offer itself. */
export function describeRejection(reason: RejectReason): string {
  switch (reason.rule) {
    case "excluded-term":
      return `Enthält „${reason.term}“`;
    case "required-tokens":
      return `„${reason.missingToken}“ steht nicht im Titel`;
    case "required-any":
      return `Keins dieser Wörter im Titel: ${reason.terms.join(", ")}`;
    case "required-attributes":
      return reason.attribute === "condition"
        ? wrongCondition(reason.required)
        : `${attributeLabel(reason.attribute)} ist nicht ${attributeValueLabel(reason.attribute, reason.required)}`;
    case "brand":
      return "Andere Marke";
    case "merchant":
      return `Händler „${reason.merchant}“ ist ausgeschlossen`;
    case "condition":
      return wrongCondition(reason.required);
    case "lookalike":
      return `Wohl etwas anderes: „${reason.marker}“`;
    case "contract":
      return reason.by === "title"
        ? "Preis gilt nur mit Vertrag"
        : "Händler verkauft Handys meist mit Vertrag";
    case "other-model":
      return `Anderes Modell: ${reason.model}`;
    case "rating":
      return `Schlechter bewertet als ${formatRating(reason.minimum)} Sterne`;
    case "monthly-rate":
      return "Monatsrate statt Kaufpreis";
    case "currency":
      return "Preis in einer anderen Währung";
    case "price":
      return "Unglaubwürdig billig für das, was gesucht ist";
    case "used-price":
      return "Gebraucht und teurer als deine Grenze";
    case "assistant":
      return reason.verdict;
    case "not-worth-asking":
      return describeUncertainty(reason.doubt);
  }
}
