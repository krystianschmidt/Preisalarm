/**
 * Wording a withdrawn measurement.
 *
 * The reasons are a closed set in the schema, so this is the one place that
 * turns them into German — a `Record` over the union rather than a switch with
 * a default, which makes adding another a compile error instead of one that
 * reads "anderer Grund" forever. The same shape as `REJECTION_WORDING`, for the
 * same reason.
 */
import {
  DISREGARD_REASONS,
  type DisregardReason,
  type OFFER_EXCLUDED,
} from "@/db/schema";

type StoredReason = DisregardReason | typeof OFFER_EXCLUDED;

export const DISREGARD_WORDING: Record<StoredReason, string> = {
  "wrong-product": "Falsches Produkt",
  "wrong-quantity": "Falsche Menge oder Einheit",
  "implausible-price": "Preis nicht plausibel",
  other: "Anderer Grund",
  "offer-excluded": "Angebot ausgeschlossen",
};

/**
 * Takes a plain string because it is read back out of the database, where a
 * row may carry a reason a later build knows and this one does not. Naming it
 * beats dropping it: the mark is what explains why a figure moved, and a blank
 * explanation is worse than an imprecise one.
 */
export function describeDisregardReason(reason: string | null): string {
  if (reason === null) return "Anderer Grund";

  return Object.hasOwn(DISREGARD_WORDING, reason)
    ? DISREGARD_WORDING[reason as StoredReason]
    : "Anderer Grund";
}

/** Whether a value is one of the reasons to withdraw a single measurement. */
export function isDisregardReason(value: string): value is DisregardReason {
  return (DISREGARD_REASONS as readonly string[]).includes(value);
}
