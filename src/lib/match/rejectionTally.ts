/**
 * Counting *why* a product's offers were turned away.
 *
 * "Nothing matched" says a product is unproductive. "Nine rejected on brand,
 * three on size" says what to change. That difference is the whole reason this
 * exists — and it only survives if the reason is stored in a form that can be
 * grouped and counted. Prose cannot be, and a JSON blob is groupable only by
 * parsing it back, which is the defect shape this codebase already shipped
 * once.
 *
 * **The offer's side of the comparison never enters here, and cannot.**
 * `rejectionKey` takes a `RejectReason` and returns only what the
 * *specification* asked for: the missing token, the attribute key, the
 * required condition. Not the observed price, not the merchant, not the offer
 * title.
 *
 * The reason that is a signature and not a convention: keyed by the
 * specification, the number of distinct rows is bounded by the product's own
 * rules and stays bounded however long the product is tracked. Keyed by the
 * offer, every distinct price is a new row, the table grows with the market
 * rather than with the specification, and a tally quietly becomes a partial
 * archive of offers — a decision with quite different consequences, arrived at
 * by accident. A caller holding an offer has nothing to pass that would let it
 * happen.
 */
import type { RejectReason } from "./filter";

export interface RejectionKey {
  /** The `RejectReason` variant. Low cardinality by construction. */
  rule: RejectReason["rule"];
  /**
   * The specification's side of the comparison, or `""` where the rule has no
   * discriminating detail.
   *
   * Empty string rather than null because this is part of a unique index, and
   * SQLite treats every null in one as distinct — a nullable column would give
   * an index that silently stops enforcing for exactly these rows.
   */
  detail: string;
}

/**
 * Deliberately exhaustive over the union rather than generic over the payload.
 *
 * A generic "drop the discriminant and serialize the rest" — which is what the
 * uncertain-reason path does — would carry `comparisonValue` out of the price
 * rule and the whole brand allowlist out of the brand rule. The first is the
 * offer's price, the exact value that must not be stored; the second is
 * unbounded in a different direction. Naming each variant is what makes adding
 * another rule a compile error instead of a silent leak.
 */
export function rejectionKey(reason: RejectReason): RejectionKey {
  switch (reason.rule) {
    case "required-tokens":
      return { rule: reason.rule, detail: reason.missingToken };

    case "excluded-term":
      return { rule: reason.rule, detail: reason.term };

    case "merchant":
      return { rule: reason.rule, detail: reason.merchant };

    case "required-any":
    case "rating":
    case "used-price":
      // Each stands once in the specification, next to the tally.
      return { rule: reason.rule, detail: "" };

    case "assistant":
    case "not-worth-asking":
      // What it says is about the offer.
      return { rule: reason.rule, detail: "" };

    case "lookalike":
      // One of a fixed list of words, or a word of the product itself.
      return { rule: reason.rule, detail: reason.marker };

    case "contract":
      return { rule: reason.rule, detail: reason.by };

    case "other-model":
      // The product's own name, and one of a fixed list of words behind it.
      return { rule: reason.rule, detail: reason.model };

    case "required-attributes":
      // The attribute key, not the value the offer had. "size" answers which
      // constraint is doing the rejecting, which is the actionable half.
      return { rule: reason.rule, detail: reason.attribute };

    case "brand":
      // No detail. The allowlist is the same for every rejection of this
      // product and is already on screen next to the tally; repeating it per
      // row would grow with the specification for no added answer.
      return { rule: reason.rule, detail: "" };

    case "condition":
      // What the specification required. `found` is the offer's side.
      return { rule: reason.rule, detail: reason.required };

    case "monthly-rate":
      return { rule: reason.rule, detail: "" };

    case "currency":
      // The currency the product is tracked in, never the one that was offered.
      return { rule: reason.rule, detail: reason.required };

    case "price":
      // Neither side of the comparison: one is the offer's price, the other
      // already stands in the specification.
      return { rule: reason.rule, detail: "" };
  }
}

/** Serialized form of a tally, ready to be stored or summed. */
export interface RejectionCount extends RejectionKey {
  count: number;
}

/** Accumulates the rejections of one product within one run. */
export class RejectionTally {
  private readonly counts = new Map<string, RejectionCount>();

  add(reason: RejectReason): void {
    const key = rejectionKey(reason);
    const id = JSON.stringify([key.rule, key.detail]);
    const existing = this.counts.get(id);

    if (existing === undefined) {
      this.counts.set(id, { ...key, count: 1 });
    } else {
      existing.count += 1;
    }
  }

  /** Most frequent first, so the rule worth acting on reads first. */
  entries(): RejectionCount[] {
    return [...this.counts.values()].sort(
      (a, b) => b.count - a.count || a.rule.localeCompare(b.rule),
    );
  }
}
