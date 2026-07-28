/**
 * Turning stored values into what the user reads.
 *
 * Two rules this module exists to make unbreakable:
 *
 * 1. A stored amount is an integer count of cents. Converting it happens here
 *    and nowhere else, so no component can ever hold the raw `49800`.
 * 2. A price for a multi-quantity product is meaningless without its unit.
 *    Amount and label are therefore one value, not two props a call site can
 *    forget to pass together.
 */
import { fromMinorUnits, type MinorUnits } from "./money";
import type { ThresholdScope } from "./unit";

const LOCALE = "de-DE";

const currencyFormatter = new Intl.NumberFormat(LOCALE, {
  style: "currency",
  currency: "EUR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const percentFormatter = new Intl.NumberFormat(LOCALE, {
  style: "percent",
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
  signDisplay: "exceptZero",
});

/** Formats a decimal amount. Rounding happens in the string, never in the value. */
export function formatAmount(amount: number, currency = "EUR"): string {
  if (currency === "EUR") return currencyFormatter.format(amount);
  return new Intl.NumberFormat(LOCALE, {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

/** Formats a stored amount. The only place minor units become readable text. */
export function formatStored(minor: MinorUnits, currency = "EUR"): string {
  return formatAmount(fromMinorUnits(minor), currency);
}

// ---------------------------------------------------------------------------
// Price with its unit
// ---------------------------------------------------------------------------

/**
 * A price and what it covers, bound together.
 *
 * `unitLabel` is `null` only when the product's desired quantity is 1. For
 * anything else it is always present — a set price and a per-item price differ
 * by a factor of four for tyres, and the number alone cannot tell them apart.
 */
export interface PriceView {
  formatted: string;
  unitLabel: string | null;
  basis: ThresholdScope;
}

export interface PriceViewInput {
  /** A decimal amount already on the given basis. */
  amount: number;
  quantity: number;
  /** What the amount represents. Defaults to what the user actually buys. */
  basis?: ThresholdScope;
  currency?: string;
}

export function makePriceView({
  amount,
  quantity,
  basis = "total",
  currency = "EUR",
}: PriceViewInput): PriceView {
  return {
    formatted: formatAmount(amount, currency),
    unitLabel: makeUnitLabel(quantity, basis),
    basis,
  };
}

/**
 * `null` for single-item products, a stated unit for everything else.
 *
 * A price shown without this label for a multi-quantity product is a defect
 * regardless of whether the number is right.
 */
export function makeUnitLabel(
  quantity: number,
  basis: ThresholdScope,
): string | null {
  if (quantity <= 1) return null;
  return basis === "per_unit" ? "pro Stück" : `für ${quantity} Stück`;
}

/**
 * An individual offer's price, labelled with the offer's OWN bundle count —
 * which may differ from what the user wants, and the user needs to know that
 * before clicking through to a shop.
 */
export function makeOfferPriceView(
  amount: number,
  bundleCount: number,
  currency = "EUR",
): PriceView {
  return {
    formatted: formatAmount(amount, currency),
    unitLabel:
      bundleCount === 1 ? "1 Stück" : `${bundleCount} Stück im Angebot`,
    basis: "total",
  };
}

// ---------------------------------------------------------------------------
// Delta against the target
// ---------------------------------------------------------------------------

export interface DeltaView {
  /** Signed fraction: 0.068 means 6.8 % above target. */
  fraction: number;
  formatted: string;
  direction: "up" | "down" | "even";
  targetReached: boolean;
}

/**
 * Compares a current value against the target.
 *
 * Both must already be on the same basis — the caller reduces them via
 * `comparisonValue`, so a per-item price is never compared with a set target.
 */
export function makeDeltaView(
  currentComparisonValue: number,
  targetAmount: number,
): DeltaView {
  const fraction = (currentComparisonValue - targetAmount) / targetAmount;
  const rounded = Number(fraction.toFixed(4));

  return {
    fraction,
    formatted: percentFormatter.format(fraction),
    direction: rounded > 0 ? "up" : rounded < 0 ? "down" : "even",
    targetReached: currentComparisonValue <= targetAmount,
  };
}

// ---------------------------------------------------------------------------
// Offers whose unit could not be resolved
// ---------------------------------------------------------------------------

/**
 * An offer is either comparable or it is not. The unresolved branch carries no
 * price, no delta and no target state — presenting an unresolved offer as
 * though its number were comparable would carry the silent-wrong-answer
 * failure the matching layer prevents all the way to the user.
 */
export type OfferPresentation =
  | {
      state: "comparable";
      price: PriceView;
      /** The offer's own price as published, before normalization. */
      listed: PriceView;
      bundleCount: number;
      quantityMismatch: boolean;
    }
  | { state: "needs-review"; reason: string; listedFormatted: string | null };

export const UNIT_UNKNOWN_REASONS: Record<string, string> = {
  "missing-price": "Kein Preis im Angebot gefunden",
  "conflicting-markers": "Widersprüchliche Mengenangaben im Titel",
  "absent-marker": "Unklar, ob der Preis pro Stück oder pro Satz gilt",
  "implausible-count": "Unplausible Stückzahl im Titel",
};

export function describeUnknownReason(reason: string): string {
  return UNIT_UNKNOWN_REASONS[reason] ?? "Angebot konnte nicht geprüft werden";
}
