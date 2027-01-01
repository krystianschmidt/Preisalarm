/**
 * What becomes of an offer, once everybody who has a say has spoken.
 *
 *  1. **The user.** Their no ends the matter, and their yes settles whatever
 *     was held against the offer when they said it — not what may be held
 *     against it later.
 *  2. **The rules**, for everything that is a fact.
 *  3. **The assistant**, if there is one, for what takes reading. It can turn
 *     an offer away and say that a loosely described one fits. It cannot supply
 *     what the title leaves out: a missing size stays a question.
 *
 * Pure. The same inputs give the same answer for today's offer and for a
 * measurement from last month, which is what makes a changed rule apply to
 * both.
 */
import { comparisonValue, type UnitResolution } from "@/lib/price/unit";
import type { RawOffer } from "@/lib/search/offer";
import type { ProductSpec } from "@/lib/spec";

import {
  objectionKey,
  objectionsTo,
  type JudgedOffer,
  type RejectReason,
  type UncertainReason,
} from "./filter";

/** What the assistant read out of an offer, as far as deciding needs it. */
export interface Reading {
  fits: "yes" | "no" | "unsure";
  /** One German sentence, for the user. */
  reason: string;
}

/** What the user has said about an offer. */
export interface Answer {
  decision: "accepted" | "rejected";
  /** How many pieces the price covers, where only they could tell. */
  bundleCount: number | null;
  /**
   * What they set aside with it, as `objectionKey` names it. Null for an answer
   * from before this was recorded: it settles every doubt and no rejection.
   */
  settled: ReadonlySet<string> | null;
}

export type Decision =
  /** It is the product, at a price that can be compared. */
  | { verdict: "match"; bundleCount: number }
  /**
   * It may well be the product, at no price to be measured: it names none, or
   * several, or it is an advertisement. What that asks is where the talking
   * starts, and it may have been sold days ago.
   */
  | {
      verdict: "listed";
      /** How many pieces the price covers. Null where that is not known. */
      bundleCount: number | null;
      /** What the title leaves open. Nobody is asked, it is said beside it. */
      doubt: UncertainReason | null;
    }
  | { verdict: "question"; reason: UncertainReason }
  | { verdict: "rejected"; reason: RejectReason }
  /** The user's own doing: this offer, or every one of its model. */
  | { verdict: "excluded"; scope: "offer" | "model" };

export type Verdict = Decision["verdict"];

export interface Situation {
  spec: ProductSpec;
  /** What the product is tracked in. */
  currency: string;
  offer: JudgedOffer & Pick<RawOffer, "origin" | "price" | "severalPrices">;
  /** What the price covers. Computed once, because it is stored as well. */
  resolution: UnitResolution;
  reading: Reading | null;
  answer: Answer | null;
  modelExcluded: boolean;
  /** What such a one usually costs, on the target's basis. Null if unknown. */
  usual: number | null;
}

/** The assistant's opinion as an objection like any other. */
function objectionOfReading(
  reading: Reading | null,
): Extract<RejectReason | UncertainReason, { rule: "assistant" }> | null {
  if (reading === null || reading.fits === "yes") return null;
  return reading.fits === "no"
    ? { rule: "assistant", verdict: reading.reason }
    : { rule: "assistant", doubt: reading.reason };
}

/**
 * Doubts the description raises, about every offer alike. Whoever reads the
 * title can settle them; a missing size or an unclear quantity they cannot.
 */
const ofTheDescription = (doubt: UncertainReason): boolean =>
  doubt.rule === "not-discriminating" || doubt.rule === "uncheckable-attribute";

/** That it names no price is no doubt about what it is. */
const ofTheOffer = (doubt: UncertainReason): boolean =>
  doubt.rule === "unresolved-unit"
    ? doubt.detail !== "missing-price"
    : !ofTheDescription(doubt);

/**
 * Up to this many times the target an unclear offer is asked about. Far enough
 * above it for the answer to be there when the price comes down. Chosen, not
 * measured.
 */
export const WORTH_ASKING_FACTOR = 1.5;

function isWorthAsking({ spec, offer, resolution }: Situation): boolean {
  const target = spec.priceThreshold;
  if (target === undefined || offer.price === null) return true;
  const limit = target.amount * WORTH_ASKING_FACTOR;
  if (resolution.verdict === "resolved") {
    return comparisonValue(resolution, target.scope) <= limit;
  }
  // However many pieces it is for, the wanted quantity costs no less than that.
  // A single one of them may.
  return target.scope === "per_unit" || offer.price <= limit;
}

/**
 * Every objection to an offer, in the order it is raised.
 *
 * What a user's yes has to set aside, as well as what `decideOffer` goes by.
 */
export function objectionsIn(situation: Situation): {
  rejections: RejectReason[];
  doubts: UncertainReason[];
} {
  const { spec, currency, offer, resolution, reading, usual } = situation;
  const { rejections, doubts } = objectionsTo(
    spec,
    offer,
    resolution,
    currency,
    usual,
  );
  const read = objectionOfReading(reading);

  return {
    rejections:
      read !== null && "verdict" in read ? [...rejections, read] : rejections,
    doubts: [
      ...(reading?.fits === "yes"
        ? doubts.filter((doubt) => !ofTheDescription(doubt))
        : doubts),
      ...(read !== null && "doubt" in read ? [read] : []),
    ],
  };
}

export function decideOffer(situation: Situation): Decision {
  const { answer, resolution, offer } = situation;

  if (answer?.decision === "rejected") {
    return { verdict: "excluded", scope: "offer" };
  }
  if (situation.modelExcluded) return { verdict: "excluded", scope: "model" };

  const { rejections, doubts } = objectionsIn(situation);

  const rejection = rejections.find(
    (reason) => answer?.settled?.has(objectionKey(reason)) !== true,
  );
  if (rejection !== undefined) {
    return { verdict: "rejected", reason: rejection };
  }

  // The title is the better witness while it says something: it describes this
  // price, while the user's count answered an earlier one.
  const bundleCount =
    resolution.verdict === "resolved"
      ? resolution.bundleCount
      : (answer?.bundleCount ?? null);

  const open = doubts.filter((reason) => {
    if (reason.rule === "unresolved-unit") return bundleCount === null;
    if (answer === null) return true;
    return answer.settled !== null && !answer.settled.has(objectionKey(reason));
  });

  if (
    offer.price === null ||
    offer.severalPrices ||
    offer.origin === "classifieds"
  ) {
    return {
      verdict: "listed",
      bundleCount: offer.severalPrices ? null : bundleCount,
      doubt: open.find(ofTheOffer) ?? null,
    };
  }

  const [doubt] = open;
  if (doubt === undefined && bundleCount !== null) {
    return { verdict: "match", bundleCount };
  }
  // Without a count there is always a doubt: that one.
  const reason: UncertainReason = doubt ?? {
    rule: "unresolved-unit",
    detail: "absent-marker",
  };
  return ofTheDescription(reason) || isWorthAsking(situation)
    ? { verdict: "question", reason }
    : {
        verdict: "rejected",
        reason: { rule: "not-worth-asking", doubt: reason },
      };
}
