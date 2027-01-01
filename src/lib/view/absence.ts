/**
 * Why a product has no price.
 *
 * "Noch nicht gemessen" was one string for four situations that call for four
 * different responses. A product created five minutes ago is waiting. A
 * product searched forty times whose every offer the filter turned away is not
 * waiting for anything: it will produce nothing until it is changed, while
 * continuing to spend search quota. Those read identically today, on the
 * detail screen and in the list, and no amount of looking distinguishes them.
 *
 * A discriminated union rather than a handful of nullable counts, so a product
 * cannot be two of these at once and no screen has to decide which sentence
 * wins. The two middle cases are the ones worth separating: no offers came
 * back at all points at the search queries, offers came back and were rejected
 * points at the constraints, and those are different edits.
 *
 * **Nothing here diagnoses.** Whether a specification is too narrow or nobody
 * is selling the thing this month is not something the records establish, and
 * both look exactly the same from here. Every variant carries the basis it was
 * drawn from — how many runs, since when — because the records begin at an
 * arbitrary date and say nothing whatever about the runs before it.
 */
import type { ProductRunRecord } from "@/db/runs";
import type { RejectReason } from "@/lib/match/filter";
import { attributeLabel } from "@/lib/spec-labels";

export interface AbsenceBasis {
  /** Runs holding a record for *this* product — never the total run count. */
  runsCovered: number;
  /** Start of the earliest run holding a record for it. */
  since: Date | null;
}

export interface RejectionSummary {
  /** German, from `describeRejectionRule`. */
  label: string;
  count: number;
}

export type MeasurementAbsence =
  /** No run has ever recorded reaching this product. */
  | { kind: "never-searched" }
  /**
   * Reached, and every search came back empty.
   *
   * `queryFailures` is carried because a run whose queries all errored also
   * saw no offers, and the two say opposite things about what to do. Without
   * it this state would quietly assert that nobody sells the product.
   */
  | { kind: "no-offers"; basis: AbsenceBasis; queryFailures: number }
  /** Offers came back and the filter turned every one of them away. */
  | {
      kind: "all-rejected";
      basis: AbsenceBasis;
      offersSeen: number;
      /** Most frequent first. */
      rejections: RejectionSummary[];
    }
  /**
   * Offers came back and are waiting for an answer in the review queue.
   *
   * No basis, deliberately, and the only variant without one. The open
   * questions *are* the evidence — a review item can only be created by a run
   * that saw the offer — so this state does not need the outcome records to be
   * true, and must not wait for them: a product whose questions predate these
   * tables would otherwise be reported as never searched while a question from
   * that very search sits in the queue.
   */
  | { kind: "awaiting-review"; openQuestions: number }
  /**
   * All that fits is advertisements, and none of them names its price. Google
   * shows a wrong one, so none is shown here either.
   */
  | { kind: "only-ads"; ads: number }
  /**
   * Measured, and every measurement withdrawn by the user.
   *
   * The only one of these states the user produced themselves, and the reason
   * it cannot be folded into any other: the searches worked, offers came back,
   * they matched, and price points were written. Reading it as "never
   * searched", "nothing found" or "nothing matched" would blame the system for
   * a judgement the user made — and would hide the one action that undoes it.
   *
   * No basis either: it is a count of the product's own measurements, not
   * something drawn from the run records.
   */
  | { kind: "all-disregarded"; withdrawn: number };

/**
 * German for each rule the filter can reject on. The only place it is worded.
 *
 * A `Record` over the rule union rather than a switch, so adding another
 * `RejectReason` is a compile error here — the same guarantee `rejectionKey`
 * gets from its exhaustive switch. A switch with a `default` would have
 * compiled happily and worded the new rule "anderer Grund" forever, which is
 * the quiet half-failure this file exists to avoid.
 *
 * It also lets the test enumerate the rules instead of repeating them, so the
 * coverage claim is derived rather than asserted.
 */
export const REJECTION_WORDING: Record<
  RejectReason["rule"],
  (detail: string) => string
> = {
  "required-tokens": (detail) =>
    detail === "" ? "Wort fehlte im Titel" : `„${detail}“ fehlte im Titel`,
  "required-attributes": (detail) =>
    detail === ""
      ? "Merkmal passte nicht"
      : `Merkmal „${attributeLabel(detail)}“ passte nicht`,
  "excluded-term": (detail) => `enthält „${detail}“`,
  "required-any": () => "keins der möglichen Wörter im Titel",
  brand: () => "Marke nicht in der Liste",
  merchant: (detail) => `Händler „${detail}“ ausgeschlossen`,
  lookalike: () => "Zubehör, Defektes oder etwas anderes",
  contract: () => "Preis nur mit Vertrag",
  "other-model": (detail) =>
    detail === "" ? "anderes Modell" : `anderes Modell: ${detail}`,
  rating: () => "zu schlecht bewertet",
  "used-price": () => "gebraucht und zu teuer",
  assistant: () => "laut KI-Hilfe etwas anderes",
  "not-worth-asking": () => "unklar und weit über dem Preisziel",
  // Only an offer that says the opposite is turned away; silence is not enough.
  condition: (detail) =>
    detail === "new" ? "gebraucht statt neu" : "neu statt gebraucht",
  "monthly-rate": () => "Monatsrate statt Kaufpreis",
  currency: (detail) =>
    detail === "" ? "Preis in anderer Währung" : `Preis nicht in ${detail}`,
  // „above“ was counted while there was an upper bound as well.
  price: (detail) =>
    detail === "above" ? "Preis unplausibel hoch" : "Preis unplausibel niedrig",
};

/**
 * Takes a plain string because it is read back out of the database, where a
 * row may have been written by a build that knew a rule this one does not.
 * Naming it beats dropping the count, which would make the tally silently stop
 * adding up to the number of rejected offers shown beside it.
 */
export function describeRejectionRule(rule: string, detail: string): string {
  const wording = Object.hasOwn(REJECTION_WORDING, rule)
    ? REJECTION_WORDING[rule as RejectReason["rule"]]
    : undefined;

  return wording === undefined ? "anderer Grund" : wording(detail);
}

/**
 * Decides which single absence applies.
 *
 * Order matters and is not arbitrary. An open question outranks a rejection
 * tally because it is the one state the user can act on immediately, in a
 * place built for it. Rejections outrank an empty search because a run that
 * saw offers is evidence about the constraints, which is the more specific
 * finding.
 *
 * Returns null when the product has a price — there is no absence to explain,
 * and a screen must not print an empty-state sentence next to a number.
 */
export function decideAbsence(
  record: ProductRunRecord,
  {
    hasPrice,
    openQuestions,
    withdrawn = 0,
    ads = 0,
  }: {
    hasPrice: boolean;
    openQuestions: number;
    withdrawn?: number;
    ads?: number;
  },
): MeasurementAbsence | null {
  if (hasPrice) return null;

  // Checked before the records, not after. An open question can only exist
  // because a run saw the offer, so it outranks an empty outcome table —
  // otherwise a product whose questions predate these tables would read "noch
  // nicht gesucht" while the question from that search sits in the queue.
  if (openQuestions > 0) return { kind: "awaiting-review", openQuestions };

  // Same argument, one step further: a withdrawn measurement is proof the
  // product was searched, matched and measured. It outranks everything the run
  // records could say, and it is the only state here the user caused — so
  // presenting it as a failure of the system would be both wrong and a dead
  // end, since the action that undoes it is the one thing that helps.
  if (withdrawn > 0) return { kind: "all-disregarded", withdrawn };

  if (ads > 0) return { kind: "only-ads", ads };

  if (record.runsCovered === 0) return { kind: "never-searched" };

  const basis: AbsenceBasis = {
    runsCovered: record.runsCovered,
    since: record.since,
  };

  if (record.offersRejected > 0) {
    return {
      kind: "all-rejected",
      basis,
      offersSeen: record.offersSeen,
      rejections: record.rejections.map((r) => ({
        label: describeRejectionRule(r.rule, r.detail),
        count: r.count,
      })),
    };
  }

  return { kind: "no-offers", basis, queryFailures: record.queryFailures };
}

/**
 * The short label a key figure shows in place of a value.
 *
 * Takes a present absence, never null: null means the product has a price, and
 * there is no label to show beside a number.
 */
export function absenceLabel(absence: MeasurementAbsence): string {
  switch (absence.kind) {
    case "never-searched":
      return "noch nicht gesucht";
    case "no-offers":
      return "nichts gefunden";
    case "all-rejected":
      return "nichts passte";
    case "awaiting-review":
      return "wartet auf deine Antwort";
    case "only-ads":
      return "nur Anzeigen ohne Preis";
    case "all-disregarded":
      return absence.withdrawn === 1
        ? "Messung verworfen"
        : "Messungen verworfen";
  }
}
