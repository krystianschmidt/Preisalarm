import { describe, expect, it } from "vitest";

import { MATCHED_ATTRIBUTE_KEYS } from "../../src/lib/match/attributes";
import { guardProducedSpec, MAX_SEARCH_QUERIES } from "../../src/lib/llm/guard";

/** What a well-behaved model would produce. */
function produced(overrides: Record<string, unknown> = {}) {
  return {
    type: "category",
    title: "Winterreifen 205/55 R16",
    category: "Winterreifen",
    requiredAttributes: { size: "205/55 R16", season: "winter" },
    brandAllowlist: ["Continental", "Michelin"],
    quantity: 4,
    condition: "new",
    priceThreshold: { scope: "total", amount: 480, currency: "EUR" },
    searchQueries: ["Winterreifen 205/55 R16 Continental"],
    ...overrides,
  };
}

describe("what the model produces must survive the worker", () => {
  it("accepts a well-formed specification", () => {
    const result = guardProducedSpec(produced());

    expect(result.ok).toBe(true);
    if (result.ok) expect(result.spec.title).toBe("Winterreifen 205/55 R16");
  });

  it("rejects something the schema refuses, naming the field", () => {
    // The model satisfies a JSON Schema; the worker reads through parseSpec.
    // Anything passing the first and failing the second would be stored and
    // then unreadable — listed on every screen, processed by nothing.
    const result = guardProducedSpec(produced({ quantity: -3 }));

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.fieldPaths.join()).toContain("quantity");
  });

  it("rejects a non-object outright", () => {
    expect(guardProducedSpec("winterreifen").ok).toBe(false);
    expect(guardProducedSpec(null).ok).toBe(false);
  });

  it("never repairs — a rejection returns no spec at all", () => {
    const result = guardProducedSpec(produced({ searchQueries: [] }));

    expect(result.ok).toBe(false);
    // Filling in a default would produce a product the user never agreed to.
    expect("spec" in result).toBe(false);
  });
});

describe("attribute keys the matcher cannot check", () => {
  it("rejects an invented required attribute and names it", () => {
    // The sharpest failure this change can cause: a key with no matcher
    // escalates EVERY offer to uncertain, and no answer in the review queue
    // helps, because the specification is what cannot be checked.
    const result = guardProducedSpec(
      produced({
        requiredAttributes: { size: "205/55 R16", farbe: "schwarz" },
      }),
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toContain("farbe");
      expect(result.fieldPaths).toContain("requiredAttributes.farbe");
    }
  });

  it("names what is checkable, so the message is actionable", () => {
    const result = guardProducedSpec(
      produced({ requiredAttributes: { tragfaehigkeit: "hoch" } }),
    );

    if (!result.ok) {
      for (const key of MATCHED_ATTRIBUTE_KEYS) {
        expect(result.message).toContain(key);
      }
    }
  });

  it.each(MATCHED_ATTRIBUTE_KEYS)("accepts the checkable key %s", (key) => {
    const result = guardProducedSpec(
      produced({ requiredAttributes: { [key]: "winter" } }),
    );

    expect(result.ok).toBe(true);
  });

  it("does not restrict optional attributes", () => {
    // They do not gate a match, so an unknown key there is harmless.
    const result = guardProducedSpec(
      produced({
        optionalAttributes: { farbe: "schwarz", laufrichtung: "ja" },
      }),
    );

    expect(result.ok).toBe(true);
  });

  it("accepts a specification with no required attributes", () => {
    const result = guardProducedSpec(produced({ requiredAttributes: {} }));

    expect(result.ok).toBe(true);
  });
});

describe("the search budget", () => {
  it("accepts the maximum", () => {
    const queries = Array.from(
      { length: MAX_SEARCH_QUERIES },
      (_, index) => `Anfrage ${index}`,
    );

    expect(guardProducedSpec(produced({ searchQueries: queries })).ok).toBe(
      true,
    );
  });

  it("rejects one more than the maximum", () => {
    // Every query is a metered search spent on every run, forever. One product
    // at five daily queries is already ~150 searches a month against ~100.
    const queries = Array.from(
      { length: MAX_SEARCH_QUERIES + 1 },
      (_, index) => `Anfrage ${index}`,
    );

    const result = guardProducedSpec(produced({ searchQueries: queries }));

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.fieldPaths).toContain("searchQueries");
  });

  it("rejects none — a product that is never searched looks active", () => {
    expect(guardProducedSpec(produced({ searchQueries: [] })).ok).toBe(false);
  });
});

describe("the seed's own specifications", () => {
  it("passes the guard, so the fixtures and this path agree", () => {
    const concrete = guardProducedSpec({
      type: "concrete",
      title: "Sony WH-1000XM5 Kopfhörer (schwarz)",
      category: "Kopfhörer",
      quantity: 1,
      priceThreshold: { scope: "total", amount: 279, currency: "EUR" },
      searchQueries: ["Sony WH-1000XM5 schwarz"],
      matchRules: { mustInclude: ["WH-1000XM5"], mustMatchBrand: false },
    });

    expect(concrete.ok).toBe(true);
  });
});
