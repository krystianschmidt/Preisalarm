import { describe, expect, it } from "vitest";

import { SEED_SPECS } from "../../src/db/seed";
import { MATCHED_ATTRIBUTE_KEYS } from "../../src/lib/match/attributes";
import { amendSpec, validateSpec, type SpecPatch } from "../../src/lib/spec";
import {
  MAX_SEARCH_QUERIES,
  describeAttributesInWords,
  describeCheckableAttributes,
  guardSpec,
  guardSpecInput,
} from "../../src/lib/spec-guard";
import { attributeLabel } from "../../src/lib/spec-labels";
import { READABLE_VALUES } from "../helpers/attributes";

const base = validateSpec({
  type: "category",
  title: "Winterreifen 205/55 R16",
  category: "Winterreifen",
  requiredAttributes: { size: "205/55 R16" },
  quantity: 4,
  priceThreshold: { scope: "total", amount: 480 },
  searchQueries: ["Winterreifen 205/55 R16"],
});

/** What becomes of the specification with this changed. */
const amended = (patch: SpecPatch) => guardSpec(amendSpec(base, patch));

/** Why it is refused, and for which fields. */
function refusalOf(result: ReturnType<typeof guardSpec>) {
  if (result.ok) throw new Error("was accepted");
  return result;
}

const queries = (count: number) =>
  Array.from({ length: count }, (_, index) => `Anfrage ${index}`);

describe("input without a shape", () => {
  it("comes back validated, with its defaults", () => {
    const result = guardSpecInput({
      type: "concrete",
      title: "Sony WH-1000XM5",
      category: "Kopfhörer",
      searchQueries: ["Sony WH-1000XM5"],
    });

    expect(result).toMatchObject({
      ok: true,
      spec: { quantity: 1, condition: "new" },
    });
  });

  it.each([["winterreifen"], [null], [{ title: "nur ein Titel" }]])(
    "refuses %j",
    (input) => {
      expect(guardSpecInput(input).ok).toBe(false);
    },
  );

  it("explains a refusal in German, with the names used on screen", () => {
    const { message, fieldPaths } = refusalOf(
      guardSpecInput({ ...base, title: "", quantity: 0, searchQueries: [] }),
    );

    expect(message).toContain("Titel: darf nicht leer sein");
    expect(message).toContain("Menge: muss eine ganze Zahl ab 1 sein");
    expect(message).toContain("Suchanfragen: braucht mindestens einen");
    expect(fieldPaths).toEqual(["title", "quantity", "searchQueries"]);
  });

  it("never repairs — a refusal carries no specification", () => {
    // Filling in a default would produce a product the user never agreed to.
    expect(guardSpecInput({ ...base, searchQueries: [] })).not.toHaveProperty(
      "spec",
    );
  });
});

describe("what must be true of a title", () => {
  it.each(MATCHED_ATTRIBUTE_KEYS)("may be asked under the key %s", (key) => {
    // `condition` is stated twice then, which is fine while both agree.
    const result = amended({
      requiredAttributes: { [key]: READABLE_VALUES[key]! },
    });
    expect(result.ok).toBe(true);
  });

  it("may be any measure under any name", () => {
    expect(
      amended({ requiredAttributes: { breite: "60 cm", speicher: "256GB" } })
        .ok,
    ).toBe(true);
  });

  it("is refused where nothing could check it, with what could", () => {
    // Such a key escalates every offer for this product, forever, and no
    // answer in the review queue clears it.
    const { message, fieldPaths } = refusalOf(
      amended({ requiredAttributes: { size: "205/55 R16", farbe: "rot" } }),
    );

    expect(message).toContain("„farbe“");
    for (const key of MATCHED_ATTRIBUTE_KEYS) {
      expect(message).toContain(attributeLabel(key));
    }
    expect(fieldPaths).toEqual(["requiredAttributes.farbe"]);
  });

  it.each([
    ["size", "XL"],
    ["size", "E27"],
    ["season", "Sommer"],
    ["condition", "neuwertig"],
    ["load_index", "hoch"],
  ])("is refused with a value nobody can read: %s=%s", (key, value) => {
    // It has a matcher, so the key check passes it — and it rules out nothing,
    // or, for a closed set of values, every offer that states one.
    const { message, fieldPaths } = refusalOf(
      amended({ requiredAttributes: { [key]: value } }),
    );

    expect(message).toContain(value);
    expect(message).toContain(attributeLabel(key));
    expect(fieldPaths).toEqual([`requiredAttributes.${key}`]);
  });

  it("is read whatever its case and spacing", () => {
    expect(
      amended({ requiredAttributes: { size: "205/55R16", season: " Winter " } })
        .ok,
    ).toBe(true);
  });

  it("may describe without being checked", () => {
    expect(amended({ optionalAttributes: { farbe: "schwarz" } }).ok).toBe(true);
  });
});

describe("a rule that would do nothing, or shut everything out", () => {
  it("is a condition that contradicts itself", () => {
    // „new" is the default, so saying „used" only as an attribute is enough to
    // turn away every used offer and every new one.
    expect(
      refusalOf(amended({ requiredAttributes: { condition: "used" } })).message,
    ).toContain("widerspricht sich");
  });

  it.each([
    ["Muss im Titel stehen", { matchRules: { mustInclude: ["R16", " "] } }],
    ["Eins davon im Titel", { matchRules: { mustIncludeAny: ["–"] } }],
    ["Darf nicht im Titel stehen", { matchRules: { mustExclude: ["?"] } }],
    ["Nicht bei", { matchRules: { excludeMerchants: [""] } }],
    ["Marken", { brandAllowlist: [""], matchRules: { mustMatchBrand: true } }],
    ["Suchanfragen", { searchQueries: ["Winterreifen", " "] }],
  ])("is a blank entry under „%s“", (label, patch) => {
    // Every title contains the empty string: the rule passes everything while
    // the specification counts as one that can tell offers apart.
    expect(refusalOf(guardSpecInput({ ...base, ...patch })).message).toContain(
      label,
    );
  });

  it("is a word excluded that is one of several wanted", () => {
    const both = { mustInclude: ["PC oder Laptop"], mustExclude: ["Laptop"] };
    expect(
      refusalOf(amended({ matchRules: { ...base.matchRules, ...both } }))
        .fieldPaths,
    ).toContain("matchRules.mustExclude");
  });

  it("is „only these brands“ without a brand", () => {
    expect(
      refusalOf(
        amended({ matchRules: { ...base.matchRules, mustMatchBrand: true } }),
      ).fieldPaths,
    ).toContain("brandAllowlist");
  });

  it("is a limit for used goods while only new ones are wanted", () => {
    expect(refusalOf(amended({ usedMaxPrice: 200 })).fieldPaths).toContain(
      "usedMaxPrice",
    );
    expect(amended({ usedMaxPrice: 200, condition: "any" }).ok).toBe(true);
  });

  it("is a currency that is none", () => {
    // Every price of the product is formatted with it, and formatting throws.
    const target = { scope: "total", amount: 480, currency: "€" } as const;
    expect(refusalOf(amended({ priceThreshold: target })).message).toContain(
      "€",
    );
  });
});

describe("a rule that turns away what is searched for", () => {
  const rules = (matchRules: Partial<typeof base.matchRules>, title: string) =>
    guardSpecInput({
      type: "category",
      title,
      category: title,
      searchQueries: [title],
      matchRules,
    });

  it("is a short word hidden in the middle of the one that is meant", () => {
    const { message } = refusalOf(
      rules({ mustInclude: ["Rad"] }, "Fahrradkorb aus Weide"),
    );
    expect(message).toContain("„Rad“");
    expect(message).toContain("„Fahrradkorb“");
    // At its end it is recognised.
    expect(rules({ mustInclude: ["Rad"] }, "Kinderfahrrad").ok).toBe(true);
  });

  it("is a list of alternatives only if all of them are hidden", () => {
    expect(rules({ mustIncludeAny: ["Rad"] }, "Fahrradkorb").ok).toBe(false);
    expect(
      rules({ mustIncludeAny: ["Rad", "Fahrrad"] }, "Fahrradkorb").ok,
    ).toBe(true);
  });

  it("is an excluded word that is also required, or in every query", () => {
    expect(
      refusalOf(
        rules(
          { mustInclude: ["Galaxy S24"], mustExclude: ["S24"] },
          "Galaxy S24",
        ),
      ).message,
    ).toContain("„S24“");
    expect(rules({ mustExclude: ["Kinder"] }, "Kinderfahrrad").ok).toBe(false);
  });

  it("is not a word that no query names", () => {
    // It may well stand in the titles the search returns.
    expect(rules({ mustInclude: ["R16"] }, "Winterreifen").ok).toBe(true);
    expect(rules({ mustExclude: ["Pro Max"] }, "Telefon 18 Pro").ok).toBe(true);
  });
});

describe("how many searches a product may take", () => {
  it("stops at the maximum", () => {
    expect(amended({ searchQueries: queries(MAX_SEARCH_QUERIES) }).ok).toBe(
      true,
    );
    expect(
      refusalOf(amended({ searchQueries: queries(MAX_SEARCH_QUERIES + 1) }))
        .fieldPaths,
    ).toEqual(["searchQueries"]);
  });
});

describe("what can be checked, in words", () => {
  it("names every key to the model, and to the user in German", () => {
    const forModel = describeCheckableAttributes().join("\n");
    const forUser = describeAttributesInWords().join("\n");

    for (const key of MATCHED_ATTRIBUTE_KEYS) {
      expect(forModel).toContain(`${key}:`);
      // The form asks for the condition by itself.
      if (key === "condition") continue;
      expect(forUser).toContain(attributeLabel(key));
    }
    expect(forUser).not.toMatch(/winter\b|size|load_index/);
  });
});

describe("the seed's own specifications", () => {
  it.each(SEED_SPECS.map((spec) => [spec.title, spec] as const))(
    "could have been created in the app: %s",
    (_title, spec) => {
      // The seed writes past the guard. One of its products carried a size no
      // matcher can read, shown on screen as a requirement.
      const result = guardSpecInput(spec);
      expect(result.ok ? null : result.message).toBeNull();
    },
  );
});
