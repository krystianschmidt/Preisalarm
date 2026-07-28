import { describe, expect, it } from "vitest";

import {
  describeUnknownReason,
  formatAmount,
  formatStored,
  makeDeltaView,
  makeOfferPriceView,
  makePriceView,
  makeUnitLabel,
} from "../../src/lib/price/format";
import { asMinorUnits } from "../../src/lib/price/money";

/** Non-breaking space, which Intl uses before the currency symbol. */
function normalize(text: string): string {
  return text.replace(/ /g, " ");
}

describe("currency formatting", () => {
  it("renders a stored amount as German currency", () => {
    expect(normalize(formatStored(asMinorUnits(51240)))).toBe("512,40 €");
  });

  it("keeps trailing zeros", () => {
    expect(normalize(formatStored(asMinorUnits(48000)))).toBe("480,00 €");
  });

  it("renders a derived per-unit amount", () => {
    expect(normalize(formatAmount(124.5))).toBe("124,50 €");
  });

  it("rounds only in the string, never in the value", () => {
    const perUnit = 100 / 3;
    expect(normalize(formatAmount(perUnit))).toBe("33,33 €");
    expect(perUnit).toBeCloseTo(33.333333, 6);
  });

  it("never emits a raw integer", () => {
    expect(normalize(formatStored(asMinorUnits(49800)))).not.toContain("49800");
  });
});

describe("unit label", () => {
  it("is required for a multi-quantity product", () => {
    expect(makeUnitLabel(4, "total")).toBe("für 4 Stück");
    expect(makeUnitLabel(4, "per_unit")).toBe("pro Stück");
  });

  it("is absent for a single-quantity product", () => {
    expect(makeUnitLabel(1, "total")).toBeNull();
    expect(makeUnitLabel(1, "per_unit")).toBeNull();
  });

  it("is bound to the price, not optional beside it", () => {
    const view = makePriceView({ amount: 512.4, quantity: 4 });
    expect(normalize(view.formatted)).toBe("512,40 €");
    expect(view.unitLabel).toBe("für 4 Stück");
  });

  it("states the offer's own bundle count", () => {
    expect(makeOfferPriceView(240, 2).unitLabel).toBe("2 Stück im Angebot");
    expect(makeOfferPriceView(268.99, 1).unitLabel).toBe("1 Stück");
  });
});

describe("delta against the target", () => {
  it("reports a price above target as an increase", () => {
    const delta = makeDeltaView(512.4, 480);

    expect(delta.fraction).toBeCloseTo(0.0675, 4);
    expect(delta.direction).toBe("up");
    expect(delta.targetReached).toBe(false);
    // 6.75 % sits exactly on the rounding boundary for one decimal place, so
    // either neighbour is correct. The sign and magnitude are what matter.
    expect(normalize(delta.formatted)).toMatch(/^\+6,[78] %$/);
  });

  it("reports a price below target as reached", () => {
    const delta = makeDeltaView(268.99, 279);

    expect(delta.fraction).toBeCloseTo(-0.0359, 4);
    expect(delta.direction).toBe("down");
    expect(delta.targetReached).toBe(true);
    expect(normalize(delta.formatted)).toBe("-3,6 %");
  });

  it("treats exactly on target as reached", () => {
    const delta = makeDeltaView(480, 480);

    expect(delta.direction).toBe("even");
    expect(delta.targetReached).toBe(true);
  });

  it("compares on the basis the caller supplies", () => {
    // 240 € for two tyres, wanting four: the comparison value is 480 €, not
    // 240 €. Passing the raw offer price here would call it a bargain.
    const perUnit = 240 / 2;
    const comparison = perUnit * 4;

    expect(makeDeltaView(comparison, 480).targetReached).toBe(true);
    expect(makeDeltaView(comparison, 480).direction).toBe("even");
  });
});

describe("unresolved offers", () => {
  it("explains why a unit could not be resolved", () => {
    expect(describeUnknownReason("absent-marker")).toContain("pro Stück");
    expect(describeUnknownReason("conflicting-markers")).toContain(
      "Widersprüchliche",
    );
    expect(describeUnknownReason("missing-price")).toContain("Kein Preis");
  });

  it("falls back for an unrecognised reason", () => {
    expect(describeUnknownReason("something-new")).toBeTruthy();
  });
});
