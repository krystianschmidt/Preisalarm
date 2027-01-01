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
  it("says whether any product of a kind will do, or one model", () => {
    expect(valueOf(tyres, "Gesucht wird")).toBe("eine Produktart");
    expect(valueOf({ ...tyres, type: "concrete" }, "Gesucht wird")).toBe(
      "ein bestimmtes Modell",
    );
    expect(valueOf(tyres, "Produktart")).toBe("Winterreifen");
  });

  it("shows every required attribute, in German", () => {
    expect(valueOf(tyres, "Größe")).toBe("205/55 R16");
    expect(valueOf(tyres, "Saison")).toBe("Winter");
  });

  it("falls back to the key when an attribute has no German label", () => {
    // A stored specification may carry a key the guard refuses today, and an
    // unlabelled constraint must still be visible rather than dropped.
    const spec = { ...tyres, requiredAttributes: { tragfaehigkeit: "91" } };

    expect(valueOf(spec, "Tragfaehigkeit")).toBe("91");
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

describe("what no rule checks", () => {
  it("says who reads the wishes in the user's own words", () => {
    const spec = { ...tyres, notes: "Leise, und gut bei Nässe" };

    expect(entryOf(spec, "Worauf es ankommt")).toEqual({
      label: "Worauf es ankommt",
      value: "Leise, und gut bei Nässe",
      note: "Liest nur die KI-Hilfe",
    });
    expect(
      entryOf({ ...tyres, notes: "  " }, "Worauf es ankommt"),
    ).toBeUndefined();
  });

  it("marks optional attributes the same way", () => {
    const spec = {
      ...tyres,
      optionalAttributes: { load_index: "91", laufrichtung: "ja" },
    };

    expect(entryOf(spec, "Weitere Merkmale")).toEqual({
      label: "Weitere Merkmale",
      value: "Lastindex: 91 · Laufrichtung: ja",
      note: "Liest nur die KI-Hilfe",
    });
    expect(entryOf(tyres, "Weitere Merkmale")).toBeUndefined();
  });

  it("tells a wish for a brand from a condition", () => {
    // „Marken: Continental, Michelin“ reads as a restriction. Without the
    // rule every other brand is accepted just the same.
    const spec = {
      ...tyres,
      matchRules: { ...tyres.matchRules, mustMatchBrand: false },
    };

    expect(entryOf(spec, "Marken")?.note).toBe(
      "Zählen bei der Empfehlung mehr",
    );
    expect(entryOf(tyres, "Marken")).toEqual({
      label: "Marken",
      value: "Continental, Michelin",
      note: "Andere fallen weg",
    });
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

  it("says a product without a target is only watched", () => {
    // Not a blank: the user is agreeing to a product that will never notify,
    // and that is a decision rather than a missing value.
    const { priceThreshold: _omitted, ...withoutTarget } = tyres;

    expect(valueOf(withoutTarget, "Preisziel")).toBe(
      "kein Ziel, es wird nur beobachtet",
    );
  });

  it("means the limit for used goods on the same basis", () => {
    const perItem = {
      ...tyres,
      condition: "any" as const,
      priceThreshold: {
        scope: "per_unit" as const,
        amount: 120,
        currency: "EUR",
      },
    };

    expect(
      valueOf({ ...perItem, usedMaxPrice: 60 }, "Gebraucht höchstens"),
    ).toMatch(/^60,00\s€ pro Stück$/);
    expect(entryOf(perItem, "Gebraucht höchstens")).toBeUndefined();
    // Without new ones beside them, the target is the limit.
    expect(
      entryOf(
        { ...perItem, condition: "used", usedMaxPrice: 60 },
        "Gebraucht höchstens",
      ),
    ).toBeUndefined();
  });
});

describe("a name somebody made up", () => {
  it("reads like a word, and keeps its own capitals", () => {
    const entries = {
      ...tyres,
      requiredAttributes: { speicher: "256 GB", "eSIM-Steckplätze": "2 mm" },
    };
    expect(valueOf(entries, "Speicher")).toBe("256 GB");
    expect(entryOf(entries, "eSIM-Steckplätze")).toBeDefined();
  });
});

describe("what a recommendation goes by", () => {
  it.each([
    ["price", "nur der Preis zählt"],
    ["balanced", "Preis und Qualität"],
    ["quality", "Qualität vor Preis"],
  ] as const)("says it in words: %s", (priority, words) => {
    expect(entryOf({ ...tyres, quality: { priority } }, "Empfehlung")).toEqual({
      label: "Empfehlung",
      value: words,
    });
  });

  it("names the stars below which an offer is dropped", () => {
    const spec = {
      ...tyres,
      quality: { priority: "balanced" as const, minRating: 4 },
    };

    expect(entryOf(spec, "Empfehlung")?.note).toBe(
      "Unter 4,0 Sternen fällt weg",
    );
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
    expect(valueOf(tyres, "Muss im Titel stehen")).toBe("205/55, R16");
    expect(entryOf(tyres, "Davon aus Antworten")).toBeUndefined();

    // A token that was learned and has since been removed is not shown.
    const entries = describeSpec(tyres, ["R16", "91H"]);
    expect(
      entries.find((entry) => entry.label === "Davon aus Antworten")?.value,
    ).toBe("R16");
  });

  it("shows every rule that turns offers away", () => {
    // One that appears on no screen shows up only as offers that are missing.
    const spec = {
      ...tyres,
      matchRules: {
        ...tyres.matchRules,
        mustIncludeAny: ["TS860", "Alpin 6"],
        mustExclude: ["Felge", "Komplettrad"],
        excludeMerchants: ["Reifen24"],
      },
    };

    expect(valueOf(spec, "Eins davon im Titel")).toBe("TS860, Alpin 6");
    expect(valueOf(spec, "Darf nicht im Titel stehen")).toBe(
      "Felge, Komplettrad",
    );
    expect(valueOf(spec, "Nicht bei")).toBe("Reifen24");
    for (const label of [
      "Eins davon im Titel",
      "Darf nicht im Titel stehen",
      "Nicht bei",
    ]) {
      expect(entryOf(tyres, label)).toBeUndefined();
    }
  });

  it("says where it looks", () => {
    expect(valueOf(tyres, "Gesucht bei")).toBe("Google Shopping");
    expect(
      valueOf(
        {
          ...tyres,
          sources: { ebay: true, classifieds: true, stores: true },
        },
        "Gesucht bei",
      ),
    ).toBe(
      "Google Shopping, eBay, Kleinanzeigen, alle Händler zum besten Treffer",
    );
  });

  it("shows the words for used goods only where they are used", () => {
    const spec = {
      ...tyres,
      usedQuery: "205/55 R16 Winterreifen",
      sources: { ebay: false, classifieds: true, stores: false },
    };

    expect(valueOf(spec, "Suchworte für Gebrauchtes")).toBe(
      "205/55 R16 Winterreifen",
    );
    expect(
      entryOf(
        { ...spec, sources: { ...spec.sources, classifieds: false } },
        "Suchworte für Gebrauchtes",
      ),
    ).toBeUndefined();
  });
});
