import { describe, expect, it } from "vitest";

import {
  SpecValidationError,
  amendMatchRules,
  amendSpec,
  assistantBasis,
  parseSpec,
  searchesPerRun,
  serializeSpec,
  usedQueryOf,
  validateSpec,
  verdictsMayChange,
  type ProductSpec,
  type SpecPatch,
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
    expect((error as SpecValidationError).fieldPaths.join(",")).toContain(
      field,
    );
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
    expectFieldError(
      () => validateSpec({ ...winterTyres, type: "fuzzy" }),
      "type",
    );
  });

  it("rejects an empty title", () => {
    expectFieldError(
      () => validateSpec({ ...winterTyres, title: "" }),
      "title",
    );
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
    expect(spec.notes).toBe("");
    expect(spec.matchRules).toEqual({
      mustInclude: [],
      mustIncludeAny: [],
      mustExclude: [],
      mustMatchBrand: false,
      excludeMerchants: [],
    });
    // Searched where it always was, until somebody asks for more.
    expect(spec.sources).toEqual({
      ebay: false,
      classifieds: false,
      stores: false,
    });
    expect(spec.quality).toEqual({ priority: "balanced" });
  });

  it("reads a specification stored before any of these fields existed", () => {
    const stored = JSON.stringify({
      ...winterTyres,
      matchRules: { mustInclude: ["205/55"], mustMatchBrand: true },
    });

    const spec = parseSpec(stored);
    expect(spec.matchRules.mustInclude).toEqual(["205/55"]);
    expect(spec.matchRules.mustExclude).toEqual([]);
    expect(searchesPerRun(spec)).toBe(3);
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

describe("threshold amendment", () => {
  it("replaces only the threshold", () => {
    const original = validateSpec(winterTyres);
    const amended = amendSpec(original, {
      priceThreshold: {
        scope: "per_unit",
        amount: 120,
        currency: "EUR",
      },
    });

    expect(amended.priceThreshold).toEqual({
      scope: "per_unit",
      amount: 120,
      currency: "EUR",
    });
  });

  it("preserves every other field byte-for-byte", () => {
    const original = validateSpec(winterTyres);
    const amended = amendSpec(original, {
      priceThreshold: {
        scope: "total",
        amount: 450,
        currency: "EUR",
      },
    });

    // These fields never appear in the edit form. Reconstructing a spec from
    // form values instead of amending would silently drop them — and the
    // result would still validate, because they all have defaults.
    expect(amended.searchQueries).toEqual(original.searchQueries);
    expect(amended.matchRules).toEqual(original.matchRules);
    expect(amended.requiredAttributes).toEqual(original.requiredAttributes);
    expect(amended.optionalAttributes).toEqual(original.optionalAttributes);
    expect(amended.brandAllowlist).toEqual(original.brandAllowlist);
    expect(amended.quantity).toBe(original.quantity);
    expect(amended.condition).toBe(original.condition);
    expect(amended.type).toBe(original.type);
    expect(amended.title).toBe(original.title);
    expect(amended.category).toBe(original.category);
  });

  it("removes the threshold and stays valid", () => {
    const amended = amendSpec(validateSpec(winterTyres), {
      priceThreshold: null,
    });

    expect(amended.priceThreshold).toBeUndefined();
    expect(() => validateSpec(amended)).not.toThrow();
    expect(amended.searchQueries).toHaveLength(3);
  });

  it("rejects a zero amount", () => {
    expectFieldError(
      () =>
        amendSpec(validateSpec(winterTyres), {
          priceThreshold: {
            scope: "total",
            amount: 0,
            currency: "EUR",
          },
        }),
      "amount",
    );
  });

  it("rejects a negative amount", () => {
    expectFieldError(
      () =>
        amendSpec(validateSpec(winterTyres), {
          priceThreshold: {
            scope: "total",
            amount: -1,
            currency: "EUR",
          },
        }),
      "amount",
    );
  });

  it("rejects a non-numeric amount", () => {
    expectFieldError(
      () =>
        amendSpec(validateSpec(winterTyres), {
          priceThreshold: {
            scope: "total",
            amount: Number.NaN,
            currency: "EUR",
          },
        }),
      "amount",
    );
  });

  it("does not mutate the original", () => {
    const original = validateSpec(winterTyres);
    amendSpec(original, {
      priceThreshold: {
        scope: "per_unit",
        amount: 120,
        currency: "EUR",
      },
    });

    expect(original.priceThreshold?.scope).toBe("total");
    expect(original.priceThreshold?.amount).toBe(480);
  });
});

// ---------------------------------------------------------------------------
// General amendment
// ---------------------------------------------------------------------------

describe("amendment preserves what the patch does not name", () => {
  it("keeps every untouched field when one is changed", () => {
    const original = validateSpec(winterTyres);
    const amended = amendSpec(original, { condition: "any" });

    expect(amended.condition).toBe("any");
    // The four fields a reconstruction from a form would drop — each has a
    // default, so their loss would validate and go unreported.
    expect(amended.searchQueries).toEqual(original.searchQueries);
    expect(amended.matchRules).toEqual(original.matchRules);
    expect(amended.requiredAttributes).toEqual(original.requiredAttributes);
    expect(amended.optionalAttributes).toEqual(original.optionalAttributes);
    expect(amended.brandAllowlist).toEqual(original.brandAllowlist);
    expect(amended.priceThreshold).toEqual(original.priceThreshold);
    expect(amended.title).toBe(original.title);
    expect(amended.category).toBe(original.category);
    expect(amended.quantity).toBe(original.quantity);
  });

  it("an empty patch changes nothing", () => {
    const original = validateSpec(winterTyres);
    expect(amendSpec(original, {})).toEqual(original);
  });

  it("sharpens an under-specified product without inventing anything else", () => {
    // The case the review queue cannot otherwise settle: no required
    // attributes, no brand allowlist, so nothing discriminates.
    const vague = validateSpec({
      type: "category",
      title: "Winterreifen",
      category: "Winterreifen",
      searchQueries: ["Winterreifen 205/55 R16"],
    });

    const amended = amendSpec(vague, {
      requiredAttributes: { size: "205/55 R16", season: "winter" },
      brandAllowlist: ["Continental"],
    });

    expect(amended.requiredAttributes).toEqual({
      size: "205/55 R16",
      season: "winter",
    });
    expect(amended.brandAllowlist).toEqual(["Continental"]);
    expect(amended.searchQueries).toEqual(vague.searchQueries);
  });

  it("does not mutate the original", () => {
    const original = validateSpec(winterTyres);
    amendSpec(original, { quantity: 2, brandAllowlist: [] });

    expect(original.quantity).toBe(4);
    expect(original.brandAllowlist).toEqual([
      "Continental",
      "Michelin",
      "Goodyear",
    ]);
  });

  it("removes the threshold when the patch says null", () => {
    const amended = amendSpec(validateSpec(winterTyres), {
      priceThreshold: null,
    });

    expect(amended.priceThreshold).toBeUndefined();
    expect(amended.searchQueries).toHaveLength(3);
  });

  it("leaves the threshold alone when the patch omits it", () => {
    const amended = amendSpec(validateSpec(winterTyres), { title: "Neu" });
    expect(amended.priceThreshold?.amount).toBe(480);
  });
});

describe("the two amounts that may be missing", () => {
  const used = amendSpec(validateSpec(winterTyres), {
    condition: "any",
    usedMaxPrice: 200,
  });

  it("stay when a patch leaves them out", () => {
    expect(amendSpec(used, { title: "Neu" })).toMatchObject({
      usedMaxPrice: 200,
      priceThreshold: { amount: 480 },
    });
  });

  it("go when a patch says null", () => {
    const without = amendSpec(used, {
      usedMaxPrice: null,
      priceThreshold: null,
    });
    // Gone, not „undefined“: what is stored must not differ from what is read.
    expect(Object.keys(without)).not.toContain("usedMaxPrice");
    expect(Object.keys(without)).not.toContain("priceThreshold");
  });
});

describe("what a change means for offers already found", () => {
  const before = validateSpec({
    ...winterTyres,
    condition: "any",
    optionalAttributes: {},
  });

  it.each<[string, SpecPatch]>([
    ["a word", { matchRules: { ...before.matchRules, mustExclude: ["Set"] } }],
    ["the target", { priceThreshold: { scope: "total", amount: 300 } }],
    ["the limit for used goods", { usedMaxPrice: 200 }],
    ["the minimum rating", { quality: { ...before.quality, minRating: 4 } }],
    ["what matters", { notes: "Laufleistung vor Nässe" }],
  ])("%s has them judged again", (_name, patch) => {
    expect(verdictsMayChange(before, amendSpec(before, patch))).toBe(true);
  });

  it.each<[string, SpecPatch]>([
    ["a query", { searchQueries: ["Winterreifen 205/55 R16"] }],
    ["a source", { sources: { ...before.sources, ebay: true } }],
    ["the priority", { quality: { priority: "quality" } }],
  ])("%s does not", (_name, patch) => {
    expect(verdictsMayChange(before, amendSpec(before, patch))).toBe(false);
  });

  it("only what the assistant is told makes it read again", () => {
    // Teaching a rule one word would otherwise be paid for with every title.
    const word = amendMatchRules(before, { add: "91H" });
    expect(assistantBasis(word)).toBe(assistantBasis(before));

    const wish = amendSpec(before, { notes: "Kein Runflat" });
    expect(assistantBasis(wish)).not.toBe(assistantBasis(before));
  });
});

describe("what a run asks for", () => {
  it("counts one search per query and per further source", () => {
    const spec = validateSpec(winterTyres);
    const everywhere = { ebay: true, classifieds: true, stores: true };

    expect(searchesPerRun(spec)).toBe(3);
    expect(searchesPerRun({ ...spec, sources: everywhere })).toBe(6);
  });

  it("asks eBay and Kleinanzeigen the first query unless told otherwise", () => {
    const spec = validateSpec(winterTyres);

    expect(usedQueryOf(spec)).toBe("Winterreifen 205/55 R16 Continental");
    expect(usedQueryOf({ ...spec, usedQuery: " " })).toBe(usedQueryOf(spec));
    expect(usedQueryOf({ ...spec, usedQuery: "Winterreifen 16 Zoll" })).toBe(
      "Winterreifen 16 Zoll",
    );
  });
});

describe("amendment cannot change the product type", () => {
  it("ignores a type arriving from an untyped boundary", () => {
    // The patch type excludes it; this covers the runtime path, where a form
    // body is `unknown` until something decides otherwise.
    const original = validateSpec(winterTyres);
    const amended = amendSpec(original, {
      type: "concrete",
      title: "Umbenannt",
    } as never);

    expect(amended.type).toBe("category");
    expect(amended.title).toBe("Umbenannt");
  });
});

describe("amendment is rejected, never repaired", () => {
  it("rejects an invalid value and names the field", () => {
    expectFieldError(
      () => amendSpec(validateSpec(winterTyres), { quantity: 0 }),
      "quantity",
    );
  });

  it("rejects an empty search query list rather than defaulting it", () => {
    // `searchQueries` has a minimum of one and no default: a product that
    // cannot be searched for holds a scheduling slot forever.
    expectFieldError(
      () => amendSpec(validateSpec(winterTyres), { searchQueries: [] }),
      "searchQueries",
    );
  });

  it("rejects a blank title rather than falling back to the old one", () => {
    expectFieldError(
      () => amendSpec(validateSpec(winterTyres), { title: "" }),
      "title",
    );
  });

  it("applies none of a multi-field patch when one field is invalid", () => {
    const original = validateSpec(winterTyres);

    expect(() =>
      amendSpec(original, {
        condition: "any",
        brandAllowlist: ["Pirelli"],
        quantity: -1,
      }),
    ).toThrow(SpecValidationError);

    // The original is untouched, which is the only guarantee available: the
    // function returns a copy, so a partial application would surface as a
    // returned value nobody rejected.
    expect(original.condition).toBe("new");
    expect(original.quantity).toBe(4);
  });

  it("rejects a threshold amount of zero through the general path too", () => {
    expectFieldError(
      () =>
        amendSpec(validateSpec(winterTyres), {
          priceThreshold: { scope: "total", amount: 0 },
        }),
      "amount",
    );
  });
});
