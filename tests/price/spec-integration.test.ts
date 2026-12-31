import { describe, expect, it } from "vitest";

import {
  comparisonValue,
  resolveOfferForSpec,
  type ResolvedUnit,
  type UnitResolution,
} from "../../src/lib/price/unit";
import { validateSpec } from "../../src/lib/spec";

const winterTyres = validateSpec({
  type: "category",
  title: "Winterreifen 205/55 R16",
  category: "Winterreifen",
  requiredAttributes: { size: "205/55 R16", season: "winter" },
  brandAllowlist: ["Continental", "Michelin", "Goodyear"],
  quantity: 4,
  priceThreshold: { scope: "total", amount: 480 },
  searchQueries: ["Winterreifen 205/55 R16 Continental"],
  matchRules: { mustInclude: ["205/55", "R16"], mustMatchBrand: true },
});

const sonyHeadphones = validateSpec({
  type: "concrete",
  title: "Sony WH-1000XM5 Kopfhörer (schwarz)",
  category: "Kopfhörer",
  priceThreshold: { scope: "total", amount: 279 },
  searchQueries: ["Sony WH-1000XM5 schwarz"],
});

function expectResolved(result: UnitResolution): ResolvedUnit {
  if (result.verdict !== "resolved") {
    throw new Error(`expected resolved, got unknown (${result.reason})`);
  }
  return result;
}

describe("resolving an offer against a real specification", () => {
  it("takes the desired quantity from the specification", () => {
    const result = expectResolved(
      resolveOfferForSpec(winterTyres, {
        price: 498,
        rawTitle: "4x Continental TS860 205/55 R16 91H",
      }),
    );

    expect(result.desiredQuantity).toBe(4);
    expect(result.bundleCount).toBe(4);
    expect(result.perUnitPrice).toBe(124.5);
  });

  it("judges an offer by what the wanted quantity would cost", () => {
    const set = expectResolved(
      resolveOfferForSpec(winterTyres, {
        price: 512.4,
        rawTitle: "4x Continental TS860 205/55 R16 91H",
      }),
    );
    expect(comparisonValue(set, "total")).toBeCloseTo(512.4, 10);

    // Single tyres at 118 € each: four would cost 472 €.
    const single = expectResolved(
      resolveOfferForSpec(winterTyres, {
        price: 118,
        rawTitle: "Continental TS860 205/55 R16 91H 1 Stück",
      }),
    );
    expect(comparisonValue(single, "total")).toBe(472);
  });

  it("escalates an unmarked offer for a multi-quantity specification", () => {
    const result = resolveOfferForSpec(winterTyres, {
      price: 124,
      rawTitle: "Continental TS860 205/55 R16 91H",
    });

    expect(result).toMatchObject({
      verdict: "unknown",
      reason: "absent-marker",
    });
  });

  it("resolves a single-quantity specification without a marker", () => {
    const result = expectResolved(
      resolveOfferForSpec(sonyHeadphones, {
        price: 268.99,
        rawTitle: "Sony WH-1000XM5 Kopfhörer schwarz",
      }),
    );

    expect(result.bundleCount).toBe(1);
    expect(comparisonValue(result, "total")).toBe(268.99);
  });
});
