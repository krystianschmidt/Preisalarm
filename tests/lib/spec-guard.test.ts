import { describe, expect, it } from "vitest";

import { guardProducedSpec } from "../../src/lib/llm/guard";
import { MATCHED_ATTRIBUTE_KEYS } from "../../src/lib/match/attributes";
import {
  MAX_SEARCH_QUERIES,
  guardSpec,
  guardSpecInput,
} from "../../src/lib/spec-guard";
import { amendSpec, validateSpec } from "../../src/lib/spec";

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

describe("one rule, both paths", () => {
  it("every key the matcher table covers is accepted by both", () => {
    // Derivation, not a second list: adding a matcher must reach the chat and
    // the editing path without either being edited again.
    for (const key of MATCHED_ATTRIBUTE_KEYS) {
      const spec = amendSpec(base, { requiredAttributes: { [key]: "x" } });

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
