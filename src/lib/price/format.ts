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
import type { ThresholdScope, UnknownReason } from "./unit";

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

/** „€“ for EUR, the code itself where German has no sign for it. */
export function currencySymbol(currency: string): string {
  return formatAmount(0, currency).replace(/[\d,\s]/g, "");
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
 * The pair as one string, for the places that can only take one.
 *
 * A chart annotation is drawn into an SVG; there is no component to render a
 * pair into. Without this the caller would concatenate amount and label by
 * hand — the reassembly the pairing exists to remove, and the step at which
 * somebody eventually leaves the label off.
 *
 * Not for anything that renders markup. There the paired value goes to a
 * component, and reading `.formatted` outside the price primitives is the
 * defect this whole shape guards against.
 */
export function formatPriceWithUnit(view: PriceView): string {
  return view.unitLabel === null
    ? view.formatted
    : `${view.formatted} ${view.unitLabel}`;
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

/**
 * The same for a page where every offer is listed. That one piece costs this
 * much goes without saying where one piece is all that is wanted, and where
 * nobody knows how many it is for, that is said instead.
 */
export function makePaidPriceView(
  amount: number,
  bundleCount: number | null,
  quantity: number,
  currency = "EUR",
): PriceView {
  if (quantity === 1 && (bundleCount ?? 1) === 1) {
    return makePriceView({ amount, quantity, currency });
  }
  return bundleCount === null
    ? {
        formatted: formatAmount(amount, currency),
        unitLabel: "Stückzahl unklar",
        basis: "total",
      }
    : makeOfferPriceView(amount, bundleCount, currency);
}

/** What a price holds of the shipping. One nobody named is not free. */
export function describeShipping(
  shipping: number | null,
  currency = "EUR",
): string {
  if (shipping === null) return "Versand nicht genannt";
  return shipping === 0
    ? "Versand kostenlos"
    : `inkl. ${formatAmount(shipping, currency)} Versand`;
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
/**
 * German prose for a resolution failure.
 *
 * Takes the typed union, not a `string`. The previous signature accepted any
 * string, which is precisely what let a caller write
 * `describeUnknownReason("absent-marker")` as a fixed value for every offer:
 * it type-checked, and the fallback branch hid the mistake. With the union the
 * compiler rejects an invented literal, and adding a new reason fails to
 * compile until it is handled here.
 */
export function describeUnknownReason(reason: UnknownReason): string {
  switch (reason) {
    case "missing-price":
      return "Kein Preis im Angebot gefunden";
    case "conflicting-markers":
      return "Widersprüchliche Mengenangaben im Titel";
    case "absent-marker":
      return "Unklar, ob der Preis pro Stück oder pro Satz gilt";
    case "implausible-count":
      return "Unplausible Stückzahl im Titel";
  }
}

/** Shown when a row predates the column that records the reason. */
export const REASON_NOT_RECORDED = "Grund nicht aufgezeichnet";

const KNOWN_REASONS: readonly unknown[] = [
  "missing-price",
  "conflicting-markers",
  "absent-marker",
  "implausible-count",
] satisfies UnknownReason[];

/**
 * Reads a reason back from storage.
 *
 * Returns `null` for a missing value and for a value this version does not
 * know — both mean "cannot describe it", and inventing a description is the
 * defect this whole path exists to prevent.
 */
export function parseUnknownReason(stored: unknown): UnknownReason | null {
  return KNOWN_REASONS.includes(stored) ? (stored as UnknownReason) : null;
}
