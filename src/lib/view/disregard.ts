/**
 * Wording a withdrawn measurement.
 *
 * The reasons are a closed set in the schema, so this is the one place that
 * turns them into German — a `Record` over the union rather than a switch with
 * a default, which makes adding a fifth reason a compile error instead of one
 * that reads "anderer Grund" forever. The same shape as `REJECTION_WORDING`,
 * for the same reason.
 */
import { DISREGARD_REASONS, type DisregardReason } from "@/db/schema";

export const DISREGARD_WORDING: Record<DisregardReason, string> = {
  "wrong-product": "Falsches Produkt",
  "wrong-quantity": "Falsche Menge oder Einheit",
  "implausible-price": "Preis nicht plausibel",
  other: "Anderer Grund",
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
    ? DISREGARD_WORDING[reason as DisregardReason]
    : "Anderer Grund";
}

/** Whether a stored value is one this build knows how to act on. */
export function isDisregardReason(value: string): value is DisregardReason {
  return (DISREGARD_REASONS as readonly string[]).includes(value);
}
