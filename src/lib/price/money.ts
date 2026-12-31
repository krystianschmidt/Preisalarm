/**
 * Monetary amounts.
 *
 * Everything persisted is an integer count of minor units (cents), never a
 * float. Threshold comparison is an equality-sensitive boundary — an offer of
 * 240 € for two tyres against a 480 € target for four sits *exactly* on the
 * limit and must count as met — and float arithmetic makes that class of
 * comparison undecidable in general.
 *
 * Derived per-unit values are deliberately NOT representable here. A per-unit
 * price is inherently fractional (100 € for three items is 33.333…), and
 * `price-unit-resolution` requires full precision with no rounding at that
 * layer. Rounding one into cents to store it would violate that. Per-unit
 * values stay floats, are computed at comparison time, and are never persisted.
 */

/**
 * An integer count of minor currency units.
 *
 * Branded so a bare `number` cannot be passed where a stored amount is
 * expected: `49800` and `498.00` are both numbers, and mixing them up is a
 * 100x error that no test would obviously catch.
 */
export type MinorUnits = number & { readonly __brand: unique symbol };

/** Minor units per major unit. EUR and every currency this project handles. */
const MINOR_UNITS_PER_MAJOR = 100;

export class MoneyConversionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MoneyConversionError";
  }
}

/**
 * Converts a decimal amount to minor units, rounding half away from zero.
 *
 * The `toFixed` step before rounding is not decoration: `268.99 * 100` is
 * `26898.999999999996` in binary floating point, and rounding that directly
 * still lands on 26899 — but `1.005 * 100` is `100.49999999999999`, which
 * rounds to 100 rather than the intended 101. Normalising the product first
 * removes the representation artifact before the rounding decision is made.
 */
export function toMinorUnits(amount: number): MinorUnits {
  if (!Number.isFinite(amount)) {
    throw new MoneyConversionError(
      `Cannot convert a non-finite amount to minor units: ${amount}`,
    );
  }

  const scaled = Number((amount * MINOR_UNITS_PER_MAJOR).toFixed(4));
  const rounded = Math.sign(scaled) * Math.round(Math.abs(scaled));

  // Math.sign(0) * … yields -0 for negative-zero inputs; normalise it away.
  return (rounded === 0 ? 0 : rounded) as MinorUnits;
}

/** Converts stored minor units back to a decimal amount. */
export function fromMinorUnits(minor: MinorUnits): number {
  if (!Number.isInteger(minor)) {
    throw new MoneyConversionError(
      `Stored minor units must be an integer, got: ${minor}`,
    );
  }
  return minor / MINOR_UNITS_PER_MAJOR;
}

/**
 * Asserts that a raw number read from storage is a valid minor-unit amount.
 * Use at the storage boundary, where the value arrives untyped.
 */
export function asMinorUnits(value: number): MinorUnits {
  if (!Number.isInteger(value)) {
    throw new MoneyConversionError(
      `Value read from storage is not an integer minor-unit amount: ${value}`,
    );
  }
  return value as MinorUnits;
}

const GROUPED = /^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/;
const PLAIN = /^\d+(?:[.,]\d{1,2})?$/;

/**
 * Reads an amount as typed: „480“, „480,50“, „1.299,00“ — and „480.50“.
 *
 * A dot groups thousands only where three digits follow it. Simply dropping
 * every dot turned „480.50“ into 48050, a target any offer meets.
 *
 * Returns `null` for anything else instead of the part that looked like a
 * number.
 */
export function parseAmount(text: string): number | null {
  const compact = text.replace(/[\s€]/g, "");

  if (GROUPED.test(compact)) {
    return Number(compact.replaceAll(".", "").replace(",", "."));
  }
  return PLAIN.test(compact) ? Number(compact.replace(",", ".")) : null;
}
