import { describe, expect, it } from "vitest";

import { guardProducedSpec } from "../../src/lib/llm/guard";
import { MATCHED_ATTRIBUTE_KEYS } from "../../src/lib/match/attributes";
import {
  MAX_SEARCH_QUERIES,
  guardSpec,
  guardSpecInput,
} from "../../src/lib/spec-guard";
import { amendSpec, validateSpec } from "../../src/lib/spec";
import { READABLE_VALUES } from "../helpers/attributes";

const base = validateSpec({
  type: "category",
  title: "Winterreifen 205/55 R16",
  category: "Winterreifen",
  requiredAttributes: { size: "205/55 R16" },
  quantity: 4,
  searchQueries: ["Winterreifen 205/55 R16"],
});

describe("guarding an amendment", () => {
  it("accepts a sharpened specification", () => {
    const result = guardSpec(
      amendSpec(base, {
        requiredAttributes: { size: "205/55 R16", season: "winter" },
      }),
    );

    expect(result.ok).toBe(true);
  });

  it("refuses an uncheckable required attribute and names the key", () => {
    // The sharpest failure an edit can cause: such a key escalates every offer
    // for this product forever, and no review answer clears it.
    const result = guardSpec(
      amendSpec(base, { requiredAttributes: { farbe: "schwarz" } }),
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toContain("farbe");
    expect(result.fieldPaths).toContain("requiredAttributes.farbe");
  });

  it("refuses more search queries than a run can afford", () => {
    const tooMany = Array.from(
      { length: MAX_SEARCH_QUERIES + 1 },
      (_, index) => `Anfrage ${index}`,
    );

    const result = guardSpec(amendSpec(base, { searchQueries: tooMany }));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.fieldPaths).toContain("searchQueries");
  });

  it("accepts exactly the cap", () => {
    const atCap = Array.from(
      { length: MAX_SEARCH_QUERIES },
      (_, index) => `Anfrage ${index}`,
    );

    expect(guardSpec(amendSpec(base, { searchQueries: atCap })).ok).toBe(true);
  });
});

describe("a constraint that would do nothing, or shut everything out", () => {
  it.each([
    ["size", "XL"],
    ["size", "E27"],
    ["season", "Sommer"],
    ["condition", "neuwertig"],
    ["load_index", "hoch"],
  ])("refuses the unreadable value %s=%s", (key, value) => {
    // It has a matcher, so the key check passes it — and it rules out nothing,
    // or, for a closed set of values, every offer that states one.
    const result = guardSpec(
      amendSpec(base, { requiredAttributes: { [key]: value } }),
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toContain(value);
    expect(result.fieldPaths).toEqual([`requiredAttributes.${key}`]);
  });

  it("reads a value whatever its case and spacing", () => {
    const spec = amendSpec(base, {
      requiredAttributes: { size: "205/55R16", season: " Winter " },
    });

    expect(guardSpec(spec).ok).toBe(true);
  });

  it("refuses a condition that contradicts itself", () => {
    // „new" is the default, so saying „used" only as an attribute is enough to
    // turn away every used offer and every new one.
    const result = guardSpec(
      amendSpec(base, { requiredAttributes: { condition: "used" } }),
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toContain("widerspricht sich");
  });

  it.each([
    ["Pflichtbegriffe", { matchRules: { mustInclude: ["R16", " "] } }],
    ["Marken", { brandAllowlist: [""], matchRules: { mustMatchBrand: true } }],
    ["Suchanfragen", { searchQueries: ["Winterreifen", " "] }],
  ])("refuses a blank entry under %s", (label, patch) => {
    // Every title contains the empty string: the rule passes everything while
    // the specification counts as one that can tell offers apart.
    const result = guardSpecInput({ ...base, ...patch });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain(label);
  });

  it("refuses „only these brands“ without a brand", () => {
    const result = guardSpec(
      amendSpec(base, {
        brandAllowlist: [],
        matchRules: { mustInclude: [], mustMatchBrand: true },
      }),
    );

    expect(result.ok).toBe(false);
  });

  it("refuses a currency that is none", () => {
    // Every price of the product is formatted with it, and formatting throws.
    const target = { scope: "total", amount: 480, currency: "€" } as const;
    const result = guardSpec(amendSpec(base, { priceThreshold: target }));

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain("€");
  });
});

describe("one rule, both paths", () => {
  it("every key the matcher table covers is accepted by both", () => {
    // Derivation, not a second list: adding a matcher must reach the chat and
    // the editing path without either being edited again.
    for (const key of MATCHED_ATTRIBUTE_KEYS) {
      const spec = amendSpec(base, {
        requiredAttributes: { [key]: READABLE_VALUES[key]! },
      });

      expect(guardSpec(spec).ok, `guardSpec rejected ${key}`).toBe(true);
      expect(
        guardProducedSpec(spec).ok,
        `guardProducedSpec rejected ${key}`,
      ).toBe(true);
    }
  });

  it("a key the table does not cover is refused by both", () => {
    const spec = amendSpec(base, {
      requiredAttributes: { erfundenes_merkmal: "x" },
    });

    expect(guardSpec(spec).ok).toBe(false);
    expect(guardProducedSpec(spec).ok).toBe(false);
  });

  it("the chat's guard is the shared one", () => {
    // Not a tautology worth skipping: the previous arrangement had the rules
    // inside the chat's module, where an edit path would have had to copy them.
    expect(guardProducedSpec).toBe(guardSpecInput);
  });
});

describe("guarding shapeless input", () => {
  it("rejects something that is not a specification at all", () => {
    const result = guardSpecInput({ title: "nur ein Titel" });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.fieldPaths.length).toBeGreaterThan(0);
  });

  it("explains a refusal in German, with the names used on screen", () => {
    const result = guardSpecInput({
      ...base,
      title: "",
      quantity: 0,
      searchQueries: [],
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toContain("Titel: darf nicht leer sein");
    expect(result.message).toContain("Menge: muss eine ganze Zahl ab 1 sein");
    expect(result.message).toContain("Suchanfragen: braucht mindestens einen");
  });

  it("returns the validated specification when it passes", () => {
    const result = guardSpecInput({
      type: "concrete",
      title: "Sony WH-1000XM5",
      category: "Kopfhörer",
      searchQueries: ["Sony WH-1000XM5"],
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // Defaults applied, so what is guarded is what would be stored.
    expect(result.spec.quantity).toBe(1);
    expect(result.spec.condition).toBe("new");
  });
});
