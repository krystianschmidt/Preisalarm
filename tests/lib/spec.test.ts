import { describe, expect, it } from "vitest";

import {
  SpecValidationError,
  parseSpec,
  serializeSpec,
  validateSpec,
  type ProductSpec,
} from "../../src/lib/spec";

/** The showcase category product from the design documents. */
const winterTyres = {
  type: "category",
  title: "Winterreifen 205/55 R16",
  category: "Winterreifen",
  requiredAttributes: { size: "205/55 R16", season: "winter" },
  optionalAttributes: { load_index: "91", speed_rating: "H" },
  brandAllowlist: ["Continental", "Michelin", "Goodyear"],
  quantity: 4,
  condition: "new",
  priceThreshold: { scope: "total", amount: 480, currency: "EUR" },
  searchQueries: [
    "Winterreifen 205/55 R16 Continental",
    "Winterreifen 205/55 R16 Michelin",
    "Winterreifen 205/55 R16 Goodyear",
  ],
  matchRules: { mustInclude: ["205/55", "R16"], mustMatchBrand: true },
};

/** The concrete product from the design documents. */
const sonyHeadphones = {
  type: "concrete",
  title: "Sony WH-1000XM5 Kopfhörer (schwarz)",
  category: "Kopfhörer",
  searchQueries: ["Sony WH-1000XM5 schwarz"],
  priceThreshold: { scope: "total", amount: 279 },
};

function expectFieldError(fn: () => unknown, field: string): void {
  try {
    fn();
    expect.unreachable(`expected a validation error mentioning ${field}`);
  } catch (error) {
    expect(error).toBeInstanceOf(SpecValidationError);
    expect((error as SpecValidationError).fieldPaths.join(",")).toContain(field);
  }
}

describe("specification schema", () => {
  it("accepts the winter-tyre category specification", () => {
    const spec = validateSpec(winterTyres);
    expect(spec.type).toBe("category");
    expect(spec.quantity).toBe(4);
    expect(spec.brandAllowlist).toHaveLength(3);
    expect(spec.searchQueries).toHaveLength(3);
  });

  it("accepts the Sony concrete specification", () => {
    const spec = validateSpec(sonyHeadphones);
    expect(spec.type).toBe("concrete");
    expect(spec.quantity).toBe(1);
  });

  it("rejects a specification with no search queries", () => {
    expectFieldError(
      () => validateSpec({ ...winterTyres, searchQueries: [] }),
      "searchQueries",
    );
  });

  it("rejects a specification with an unknown type", () => {
    expectFieldError(() => validateSpec({ ...winterTyres, type: "fuzzy" }), "type");
  });

  it("rejects an empty title", () => {
    expectFieldError(() => validateSpec({ ...winterTyres, title: "" }), "title");
  });

  it("rejects a blank search query", () => {
    expectFieldError(
      () => validateSpec({ ...winterTyres, searchQueries: [""] }),
      "searchQueries",
    );
  });
});

describe("defaults", () => {
  it("fills every omitted optional field", () => {
    const spec = validateSpec({
      type: "concrete",
      title: "LEGO Technic 42158",
      category: "Spielzeug",
      searchQueries: ["LEGO Technic 42158"],
    });

    expect(spec.quantity).toBe(1);
    expect(spec.condition).toBe("new");
    expect(spec.requiredAttributes).toEqual({});
    expect(spec.optionalAttributes).toEqual({});
    expect(spec.brandAllowlist).toEqual([]);
    expect(spec.matchRules).toEqual({ mustInclude: [], mustMatchBrand: false });
  });

  it("leaves no field of a validated specification undefined", () => {
    const spec = validateSpec({
      type: "concrete",
      title: "X",
      category: "Y",
      searchQueries: ["q"],
    });

    for (const [key, value] of Object.entries(spec)) {
      // priceThreshold is genuinely absent — tracked without alerting.
      if (key === "priceThreshold") continue;
      expect(value, `field ${key}`).toBeDefined();
    }
  });

  it("defaults the threshold currency to EUR", () => {
    const spec = validateSpec({
      ...sonyHeadphones,
      priceThreshold: { scope: "total", amount: 279 },
    });
    expect(spec.priceThreshold?.currency).toBe("EUR");
  });
});

describe("price threshold consistency", () => {
  it("rejects a threshold without a scope", () => {
    expectFieldError(
      () => validateSpec({ ...winterTyres, priceThreshold: { amount: 480 } }),
      "scope",
    );
  });

  it("rejects a zero threshold amount", () => {
    expectFieldError(
      () =>
        validateSpec({
          ...winterTyres,
          priceThreshold: { scope: "total", amount: 0 },
        }),
      "amount",
    );
  });

  it("rejects a negative threshold amount", () => {
    expectFieldError(
      () =>
        validateSpec({
          ...winterTyres,
          priceThreshold: { scope: "per_unit", amount: -5 },
        }),
      "amount",
    );
  });

  it("accepts a specification with no threshold at all", () => {
    const { priceThreshold: _omitted, ...withoutThreshold } = winterTyres;
    const spec = validateSpec(withoutThreshold);
    expect(spec.priceThreshold).toBeUndefined();
  });
});

describe("storage boundary", () => {
  it("round trips a specification including applied defaults", () => {
    const original = validateSpec(winterTyres);
    const restored = parseSpec(serializeSpec(original));
    expect(restored).toEqual(original);
  });

  it("round trips a specification that relied on defaults", () => {
    const minimal = {
      type: "concrete" as const,
      title: "X",
      category: "Y",
      searchQueries: ["q"],
    };
    const restored = parseSpec(serializeSpec(minimal));
    expect(restored.quantity).toBe(1);
    expect(restored.matchRules.mustInclude).toEqual([]);
  });

  it("rejects a stored specification missing a required field", () => {
    const corrupt = JSON.stringify({ type: "category", title: "X" });
    expectFieldError(() => parseSpec(corrupt), "category");
  });

  it("rejects a stored specification with a wrongly typed field", () => {
    const corrupt = JSON.stringify({ ...winterTyres, quantity: "vier" });
    expectFieldError(() => parseSpec(corrupt), "quantity");
  });

  it("rejects a stored value that is not JSON", () => {
    expect(() => parseSpec("{not json")).toThrowError(SpecValidationError);
  });

  it("returns nothing partial when validation fails", () => {
    let result: ProductSpec | undefined;
    try {
      result = parseSpec(JSON.stringify({ type: "category" }));
    } catch {
      // expected
    }
    expect(result).toBeUndefined();
  });
});
