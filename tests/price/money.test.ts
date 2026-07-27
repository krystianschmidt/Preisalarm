import { describe, expect, it } from "vitest";

import {
  MoneyConversionError,
  asMinorUnits,
  formatMinorUnits,
  fromMinorUnits,
  toMinorUnits,
} from "../../src/lib/price/money";

describe("conversion to minor units", () => {
  it("converts a whole amount", () => {
    expect(toMinorUnits(498.0)).toBe(49800);
  });

  it("converts an amount with minor units", () => {
    expect(toMinorUnits(268.99)).toBe(26899);
  });

  it("converts zero", () => {
    expect(toMinorUnits(0)).toBe(0);
    expect(Object.is(toMinorUnits(0), -0)).toBe(false);
  });

  it("survives binary representation artifacts", () => {
    // 268.99 * 100 is 26898.999999999996 in floating point.
    expect(toMinorUnits(268.99)).toBe(26899);
    // 1.005 * 100 is 100.49999999999999 — a naive round gives 100.
    expect(toMinorUnits(1.005)).toBe(101);
  });

  it("rounds half away from zero", () => {
    expect(toMinorUnits(1.115)).toBe(112);
    expect(toMinorUnits(-1.115)).toBe(-112);
  });

  it("rounds a value with more than two decimals predictably", () => {
    expect(toMinorUnits(33.333333)).toBe(3333);
    expect(toMinorUnits(33.336)).toBe(3334);
  });

  it("rejects a non-finite amount", () => {
    expect(() => toMinorUnits(Number.NaN)).toThrowError(MoneyConversionError);
    expect(() => toMinorUnits(Number.POSITIVE_INFINITY)).toThrowError(
      MoneyConversionError,
    );
  });
});

describe("conversion from minor units", () => {
  it("round trips a whole amount", () => {
    expect(fromMinorUnits(toMinorUnits(498.0))).toBe(498.0);
  });

  it("round trips an amount with minor units", () => {
    expect(fromMinorUnits(toMinorUnits(268.99))).toBe(268.99);
  });

  it("round trips the mockup example prices", () => {
    for (const amount of [512.4, 268.99, 199.0, 480.0, 279.0, 180.0]) {
      expect(fromMinorUnits(toMinorUnits(amount))).toBe(amount);
    }
  });

  it("rejects a non-integer stored value", () => {
    expect(() => fromMinorUnits(124.5 as never)).toThrowError(
      MoneyConversionError,
    );
  });
});

describe("storage boundary assertion", () => {
  it("accepts an integer read from storage", () => {
    expect(asMinorUnits(49800)).toBe(49800);
  });

  it("rejects a float read from storage", () => {
    // This is the shape of the bug the branded type exists to catch: a
    // per-unit value that leaked into a column expecting minor units.
    expect(() => asMinorUnits(124.5)).toThrowError(MoneyConversionError);
  });
});

describe("module scope", () => {
  it("offers no way to store a per-unit value", () => {
    // Per-unit prices are fractional by nature and must never be persisted;
    // this module converts stored amounts only. 100 € across 3 items has no
    // exact minor-unit representation, and rounding it would violate the
    // no-rounding requirement of price-unit-resolution.
    const perUnit = 100 / 3;
    expect(() => asMinorUnits(perUnit)).toThrowError(MoneyConversionError);
  });
});

describe("presentation", () => {
  it("formats for German locale", () => {
    const formatted = formatMinorUnits(toMinorUnits(512.4));
    expect(formatted).toContain("512,40");
    expect(formatted).toContain("€");
  });
});
