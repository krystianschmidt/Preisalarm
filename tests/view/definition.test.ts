import { describe, expect, it } from "vitest";

import {
  OPEN_PANEL,
  STARTING_SUGGESTIONS,
  describeSpec,
} from "../../src/lib/view/definition";
import { validateSpec } from "../../src/lib/spec";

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

function valueOf(fields: ReturnType<typeof describeSpec>, label: string) {
  return fields.find((field) => field.label === label)?.value;
}

describe("the panel before anything is settled", () => {
  it("lists the fields that will be filled, each marked open", () => {
    // „Open" and „empty" are different claims. The two-tool design has no
    // half-filled intermediate, so the panel promises what is coming rather
    // than faking a progression the conversation does not have.
    expect(OPEN_PANEL.length).toBeGreaterThan(0);
    for (const field of OPEN_PANEL) {
      expect(field.value, `${field.label} should be open`).toBeNull();
      expect(field.label.trim()).not.toBe("");
    }
  });

  it("promises nothing the filled panel does not deliver", () => {
    // A field listed as coming and then absent would be a promise broken at
    // the moment the user is asked to agree.
    const filled = describeSpec(tyres).map((field) => field.label);

    for (const field of OPEN_PANEL) {
      expect(filled, `${field.label} was promised`).toContain(field.label);
    }
  });

  it("offers starting suggestions for the empty state", () => {
    expect(STARTING_SUGGESTIONS.length).toBeGreaterThan(0);
    for (const suggestion of STARTING_SUGGESTIONS) {
      expect(suggestion.trim()).not.toBe("");
    }
  });
});

describe("what the user is shown before agreeing", () => {
  it("shows the title, type and category as stored", () => {
    const fields = describeSpec(tyres);

    expect(valueOf(fields, "Titel")).toBe("Winterreifen 205/55 R16");
    expect(valueOf(fields, "Typ")).toBe("Kategorie");
    expect(valueOf(fields, "Kategorie")).toBe("Winterreifen");
  });

  it("labels a concrete product as concrete", () => {
    const sony = validateSpec({
      type: "concrete",
      title: "Sony WH-1000XM5",
      category: "Kopfhörer",
      searchQueries: ["Sony WH-1000XM5"],
    });

    expect(valueOf(describeSpec(sony), "Typ")).toBe("Konkret");
  });

  it("shows every required attribute, since each one constrains matching", () => {
    const fields = describeSpec(tyres);

    expect(valueOf(fields, "Größe")).toBe("205/55 R16");
    expect(valueOf(fields, "Saison")).toBe("winter");
  });

  it("falls back to the key when an attribute has no German label", () => {
    // The chat can only produce keys the matcher table covers, but a new
    // matcher arrives before its label does — and an unlabelled constraint
    // must still be visible rather than silently dropped.
    const spec = validateSpec({
      ...tyres,
      requiredAttributes: { tragfaehigkeit: "91" },
    });

    expect(valueOf(describeSpec(spec), "tragfaehigkeit")).toBe("91");
  });

  it("shows the brand allowlist when there is one", () => {
    expect(valueOf(describeSpec(tyres), "Marken")).toBe(
      "Continental, Michelin",
    );
  });

  it("omits the brand row entirely when there is no allowlist", () => {
    // An empty row would read as „no brand restriction was decided" rather
    // than „any brand is fine".
    const spec = validateSpec({ ...tyres, brandAllowlist: [] });

    expect(describeSpec(spec).some((field) => field.label === "Marken")).toBe(
      false,
    );
  });

  it("shows the match tokens when the chat produced any", () => {
    expect(valueOf(describeSpec(tyres), "Pflichtbegriffe")).toBe("205/55, R16");
  });
});

describe("the price target, which is where a misreading costs money", () => {
  it("states the amount together with what it covers", () => {
    // For four tyres a set price and a per-item price differ by a factor of
    // four. The amount is never shown without its unit.
    const value = valueOf(describeSpec(tyres), "Preisziel");

    expect(value).toContain("480");
    expect(value).toContain("für alle 4");
  });

  it("says per item when the target is per item", () => {
    const spec = validateSpec({
      ...tyres,
      priceThreshold: { scope: "per_unit", amount: 120, currency: "EUR" },
    });

    const value = valueOf(describeSpec(spec), "Preisziel");
    expect(value).toContain("120");
    expect(value).toContain("pro Stück");
  });

  it("says a product without a target is tracked but silent", () => {
    // Not a blank: the user is agreeing to a product that will never notify,
    // and that is a decision rather than a missing value.
    const { priceThreshold: _omitted, ...withoutTarget } = tyres;
    const spec = validateSpec(withoutTarget);

    const value = valueOf(describeSpec(spec), "Preisziel");
    expect(value).toContain("kein Ziel");
    expect(value).toContain("meldet aber nicht");
  });

  it("shows the quantity the target refers to", () => {
    expect(valueOf(describeSpec(tyres), "Menge")).toBe("4 Stück");
  });

  it("shows a single item as one, not as a bare number", () => {
    const spec = validateSpec({ ...tyres, quantity: 1 });

    expect(valueOf(describeSpec(spec), "Menge")).toBe("1 Stück");
  });
});

describe("what will actually be searched for", () => {
  it("lists every query, because each one costs quota on every run", () => {
    const spec = validateSpec({
      ...tyres,
      searchQueries: ["Winterreifen Continental", "Winterreifen Michelin"],
    });

    const value = valueOf(describeSpec(spec), "Suchanfragen");
    expect(value).toContain("Winterreifen Continental");
    expect(value).toContain("Winterreifen Michelin");
  });
});
