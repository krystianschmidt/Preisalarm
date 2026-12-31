import { describe, expect, it } from "vitest";

import { validateSpec } from "../../src/lib/spec";
import { describeSpec } from "../../src/lib/view/spec-entries";

/** The showcase category product: four tyres, a set target, brands, tokens. */
const tyres = validateSpec({
  type: "category",
  title: "Winterreifen 205/55 R16",
  category: "Winterreifen",
  requiredAttributes: { size: "205/55 R16", season: "winter" },
  brandAllowlist: ["Continental", "Michelin"],
  quantity: 4,
  priceThreshold: { scope: "total", amount: 480, currency: "EUR" },
  searchQueries: ["Winterreifen 205/55 R16 Continental"],
  matchRules: { mustInclude: ["205/55", "R16"], mustMatchBrand: true },
});

function entryOf(spec: Parameters<typeof describeSpec>[0], label: string) {
  return describeSpec(spec).find((entry) => entry.label === label);
}

function valueOf(spec: Parameters<typeof describeSpec>[0], label: string) {
  return entryOf(spec, label)?.value;
}

describe("what a specification says about the product", () => {
  it("shows type and category as stored", () => {
    expect(valueOf(tyres, "Typ")).toBe("Kategorie");
    expect(valueOf({ ...tyres, type: "concrete" }, "Typ")).toBe("Konkret");
    expect(valueOf(tyres, "Kategorie")).toBe("Winterreifen");
  });

  it("shows every required attribute, in German", () => {
    expect(valueOf(tyres, "Größe")).toBe("205/55 R16");
    expect(valueOf(tyres, "Saison")).toBe("Winter");
  });

  it("falls back to the key when an attribute has no German label", () => {
    // A stored specification may carry a key the guard refuses today, and an
    // unlabelled constraint must still be visible rather than dropped.
    const spec = { ...tyres, requiredAttributes: { tragfaehigkeit: "91" } };

    expect(valueOf(spec, "tragfaehigkeit")).toBe("91");
  });

  it("states the condition, which turns offers away without being asked for", () => {
    expect(valueOf(tyres, "Zustand")).toBe("Neu");
    expect(valueOf({ ...tyres, condition: "any" }, "Zustand")).toBe("Egal");
  });

  it("states the condition once when the attribute repeats it", () => {
    const spec = {
      ...tyres,
      condition: "used" as const,
      requiredAttributes: { condition: "used" },
    };

    expect(
      describeSpec(spec).filter((entry) => entry.label === "Zustand"),
    ).toEqual([{ label: "Zustand", value: "Gebraucht" }]);
  });

  it("shows both conditions when a stored specification contradicts itself", () => {
    // Such a product turns away every offer. Showing one of the two would
    // hide the reason.
    const spec = { ...tyres, requiredAttributes: { condition: "used" } };

    expect(
      describeSpec(spec)
        .filter((entry) => entry.label === "Zustand")
        .map((entry) => entry.value),
    ).toEqual(["Gebraucht", "Neu"]);
  });

  it("shows the quantity in words", () => {
    expect(valueOf(tyres, "Menge")).toBe("4 Stück");
    expect(valueOf({ ...tyres, quantity: 1 }, "Menge")).toBe("1 Stück");
  });
});

describe("what is shown and has no effect", () => {
  it("marks optional attributes as not checked", () => {
    const spec = {
      ...tyres,
      optionalAttributes: { load_index: "91", laufrichtung: "ja" },
    };

    expect(entryOf(spec, "Weitere Merkmale")).toEqual({
      label: "Weitere Merkmale",
      value: "Lastindex: 91 · laufrichtung: ja",
      note: "Beschreibend, nicht geprüft",
    });
    expect(entryOf(tyres, "Weitere Merkmale")).toBeUndefined();
  });

  it("marks brands as not checked when the rule is off", () => {
    // „Marken: Continental, Michelin“ reads as a restriction. Without the
    // rule every other brand is accepted just the same.
    const spec = {
      ...tyres,
      matchRules: { ...tyres.matchRules, mustMatchBrand: false },
    };

    expect(entryOf(spec, "Marken")?.note).toBe("Beschreibend, nicht geprüft");
    expect(entryOf(spec, "Marke muss passen")).toBeUndefined();

    expect(entryOf(tyres, "Marken")).toEqual({
      label: "Marken",
      value: "Continental, Michelin",
    });
    expect(valueOf(tyres, "Marke muss passen")).toBe("ja");
  });

  it("omits the brand row entirely when there is no allowlist", () => {
    // An empty row would read as „no brand restriction was decided" rather
    // than „any brand is fine".
    expect(entryOf({ ...tyres, brandAllowlist: [] }, "Marken")).toBeUndefined();
  });
});

describe("the price target, which is where a misreading costs money", () => {
  it("states the amount together with what it covers", () => {
    // For four tyres a set price and a per-item price differ by a factor of
    // four. The amount is never shown without its unit.
    expect(valueOf(tyres, "Preisziel")).toMatch(/^480,00\s€ für 4 Stück$/);
  });

  it("says per item when the target is per item", () => {
    const spec = {
      ...tyres,
      priceThreshold: {
        scope: "per_unit" as const,
        amount: 120,
        currency: "EUR",
      },
    };

    expect(valueOf(spec, "Preisziel")).toMatch(/^120,00\s€ pro Stück$/);
  });

  it("needs no unit for a single item", () => {
    expect(valueOf({ ...tyres, quantity: 1 }, "Preisziel")).toMatch(
      /^480,00\s€$/,
    );
  });

  it("says a product without a target is tracked but silent", () => {
    // Not a blank: the user is agreeing to a product that will never notify,
    // and that is a decision rather than a missing value.
    const { priceThreshold: _omitted, ...withoutTarget } = tyres;

    const value = valueOf(withoutTarget, "Preisziel");
    expect(value).toContain("kein Ziel");
    expect(value).toContain("meldet aber nicht");
  });
});

describe("what will be searched for and demanded", () => {
  it("lists every query, because each one costs quota on every run", () => {
    const spec = {
      ...tyres,
      searchQueries: ["Winterreifen Continental", "Winterreifen Michelin"],
    };

    expect(valueOf(spec, "Suchanfragen")).toBe(
      "Winterreifen Continental · Winterreifen Michelin",
    );
  });

  it("shows the tokens, and which of them a review answer added", () => {
    expect(valueOf(tyres, "Pflichtbegriffe")).toBe("205/55, R16");
    expect(entryOf(tyres, "Davon aus Antworten")).toBeUndefined();

    // A token that was learned and has since been removed is not shown.
    const entries = describeSpec(tyres, ["R16", "91H"]);
    expect(
      entries.find((entry) => entry.label === "Davon aus Antworten")?.value,
    ).toBe("R16");
  });
});
