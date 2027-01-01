import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  MIN_PLAUSIBLE_FACTOR,
  describeRejection,
  describeUncertainty,
  isDiscriminating,
  objectionKey,
  objectionsTo,
  type JudgedOffer,
  type RejectReason,
  type UncertainReason,
} from "../../src/lib/match/filter";
import { detectCondition } from "../../src/lib/match/attributes";
import { resolveOfferForSpec } from "../../src/lib/price/unit";
import type { OfferPage } from "../../src/lib/search/offer";
import { validateSpec, type ProductSpec } from "../../src/lib/spec";
import { aPage } from "../helpers/finds";

const CORPUS = join(
  resolve(dirname(fileURLToPath(import.meta.url)), "../.."),
  "fixtures",
  "offers",
);

const tyreSpec = validateSpec({
  type: "category",
  title: "Winterreifen 205/55 R16",
  category: "Winterreifen",
  requiredAttributes: { size: "205/55 R16", season: "winter" },
  brandAllowlist: ["Continental", "Michelin", "Goodyear"],
  quantity: 4,
  condition: "new",
  priceThreshold: { scope: "total", amount: 480 },
  searchQueries: ["Winterreifen 205/55 R16 Continental"],
  matchRules: { mustInclude: ["205/55", "R16"], mustMatchBrand: true },
});

/** What the rules make of an offer on their own. */
type Classification =
  | { verdict: "accept" }
  | { verdict: "reject"; reason: RejectReason }
  | { verdict: "uncertain"; reason: UncertainReason };

/** The question an undecided offer raises. */
function questionAbout(result: Classification): string {
  if (result.verdict !== "uncertain") throw new Error(result.verdict);
  return describeUncertainty(result.reason);
}

/** What a listing says besides its title: an ordinary new offer in euros. */
const ordinary: Omit<JudgedOffer, "rawTitle"> = {
  currency: "EUR",
  secondHand: false,
  monthlyRate: false,
};

/** The first objection decides, as it does in `decideOffer`. */
function classify(
  spec: ProductSpec,
  rawTitle: string,
  price: number | null,
  listing: Partial<typeof ordinary> = {},
  trackedIn = "EUR",
): Classification {
  const resolution = resolveOfferForSpec(spec, { price, rawTitle });
  const {
    rejections: [rejection],
    doubts: [doubt],
  } = objectionsTo(
    spec,
    { rawTitle, ...ordinary, ...listing },
    resolution,
    trackedIn,
  );

  if (rejection !== undefined) return { verdict: "reject", reason: rejection };
  return doubt === undefined
    ? { verdict: "accept" }
    : { verdict: "uncertain", reason: doubt };
}

function ruleOf(result: Classification): string | null {
  if (result.verdict === "accept") return null;
  return result.reason.rule;
}

// ---------------------------------------------------------------------------
// Corpus
// ---------------------------------------------------------------------------

interface CorpusEntry {
  rawTitle: string;
  price: number;
  expect: { verdict: string; rule?: string };
  note: string;
}

function loadCorpus(filename: string): CorpusEntry[] {
  return JSON.parse(
    readFileSync(join(CORPUS, filename), "utf8"),
  ) as CorpusEntry[];
}

describe("curated offer corpus — category product", () => {
  it.each(loadCorpus("tyre-offers.json"))(
    "$rawTitle → $expect.verdict",
    (entry) => {
      const result = classify(tyreSpec, entry.rawTitle, entry.price);

      expect(result.verdict, entry.note).toBe(entry.expect.verdict);
      if (entry.expect.rule !== undefined) {
        expect(ruleOf(result), entry.note).toBe(entry.expect.rule);
      }
    },
  );
});

/**
 * A concrete product exercises different edges: quantity 1 means no bundle
 * marker is needed, so nothing lands in `uncertain` on unit grounds, and the
 * near-miss is a model year rather than a dimension.
 */
const sonySpec = validateSpec({
  type: "concrete",
  title: "Sony WH-1000XM5 Kopfhörer (schwarz)",
  category: "Kopfhörer",
  quantity: 1,
  condition: "new",
  priceThreshold: { scope: "total", amount: 279 },
  searchQueries: ["Sony WH-1000XM5 schwarz"],
  matchRules: { mustInclude: ["WH-1000XM5"], mustMatchBrand: false },
});

describe("curated offer corpus — concrete product", () => {
  it.each(loadCorpus("concrete-offers.json"))(
    "$rawTitle → $expect.verdict",
    (entry) => {
      const result = classify(sonySpec, entry.rawTitle, entry.price);

      expect(result.verdict, entry.note).toBe(entry.expect.verdict);
      if (entry.expect.rule !== undefined) {
        expect(ruleOf(result), entry.note).toBe(entry.expect.rule);
      }
    },
  );
});

// ---------------------------------------------------------------------------
// Three-verdict contract
// ---------------------------------------------------------------------------

describe("three-verdict classification", () => {
  it("accepts a clear match", () => {
    const result = classify(
      tyreSpec,
      "4x Continental TS860 205/55 R16 91H",
      498,
    );
    expect(result.verdict).toBe("accept");
  });

  it("rejects a clear mismatch", () => {
    const result = classify(
      tyreSpec,
      "4x Continental TS860 195/65 R15 91H",
      300,
    );
    expect(result).toMatchObject({
      verdict: "reject",
      reason: { rule: "required-tokens" },
    });
  });

  it("is repeatable", () => {
    const once = classify(tyreSpec, "4x Nexen Winguard 205/55 R16", 320);
    const twice = classify(tyreSpec, "4x Nexen Winguard 205/55 R16", 320);
    expect(once).toEqual(twice);
  });

  it("makes no network request", () => {
    // The suite replaces the global fetch with one that throws, so reaching
    // the network here would fail the test rather than pass silently.
    expect(() =>
      classify(tyreSpec, "4x Continental TS860 205/55 R16", 498),
    ).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// Required tokens
// ---------------------------------------------------------------------------

describe("required tokens", () => {
  it("rejects when a token is missing and names it", () => {
    const result = classify(tyreSpec, "4x Continental TS860 205/55 R17", 498);
    expect(result).toMatchObject({
      verdict: "reject",
      reason: { rule: "required-tokens", missingToken: "R16" },
    });
  });

  it("takes one of several for an entry that allows them", () => {
    const pc = validateSpec({
      type: "category",
      title: "Gaming-PC mit 32 GB",
      category: "Gaming-PC",
      quantity: 1,
      searchQueries: ["Gaming-PC 32 GB"],
      matchRules: { mustInclude: ["PC oder Rechner", "32 GB"] },
    });

    expect(classify(pc, "Norda Rechner 32 GB RAM", 500).verdict).toBe("accept");
    const result = classify(pc, "Norda Arbeitsspeicher 32 GB", 60);
    expect(
      result.verdict === "reject" && describeRejection(result.reason),
    ).toBe("„PC oder Rechner“ steht nicht im Titel");
  });

  it("accepts tokens in any order", () => {
    const byTokens = validateSpec({ ...tyreSpec, requiredAttributes: {} });
    const result = classify(byTokens, "4x Continental R16 205/55 91H", 498);
    expect(result.verdict).toBe("accept");
  });

  it("matches case-insensitively", () => {
    const result = classify(tyreSpec, "4x continental ts860 205/55 r16", 498);
    expect(result.verdict).toBe("accept");
  });
});

// ---------------------------------------------------------------------------
// Brand
// ---------------------------------------------------------------------------

describe("brand allowlist", () => {
  it("rejects a brand outside the allowlist", () => {
    const result = classify(tyreSpec, "4x Nexen Winguard 205/55 R16", 320);
    expect(result).toMatchObject({
      verdict: "reject",
      reason: { rule: "brand" },
    });
  });

  it("accepts a brand inside the allowlist", () => {
    expect(
      classify(tyreSpec, "4x Michelin Alpin 6 205/55 R16", 500).verdict,
    ).toBe("accept");
  });

  it("rejects nothing when a brand match is not demanded", () => {
    const relaxed = validateSpec({
      ...tyreSpec,
      matchRules: { mustInclude: ["205/55", "R16"], mustMatchBrand: false },
    });
    expect(classify(relaxed, "4x Nexen Winguard 205/55 R16", 320).verdict).toBe(
      "accept",
    );
  });

  it("treats an empty allowlist as any brand, not no brand", () => {
    const anyBrand = validateSpec({
      ...tyreSpec,
      brandAllowlist: [],
      matchRules: { mustInclude: ["205/55", "R16"], mustMatchBrand: true },
    });
    expect(
      classify(anyBrand, "4x Nexen Winguard 205/55 R16", 320).verdict,
    ).toBe("accept");
  });
});

// ---------------------------------------------------------------------------
// Condition
// ---------------------------------------------------------------------------

describe("condition", () => {
  it("detects explicit markers only", () => {
    expect(detectCondition("4x Continental gebraucht 6mm")).toBe("used");
    expect(detectCondition("4x Continental Neuware")).toBe("new");
    expect(detectCondition("4x Continental TS860 205/55 R16")).toBeNull();
  });

  it("believes the provider's mark where the title says nothing", () => {
    const result = classify(
      tyreSpec,
      "4x Continental TS860 205/55 R16 91H",
      300,
      { secondHand: true },
    );
    expect(result).toMatchObject({
      verdict: "reject",
      reason: { rule: "condition", required: "new", found: "used" },
    });
  });

  it("applies that mark to a required condition as well", () => {
    const viaAttribute = validateSpec({
      ...tyreSpec,
      condition: "any",
      requiredAttributes: { condition: "new" },
    });
    const result = classify(
      viaAttribute,
      "4x Continental TS860 205/55 R16 91H",
      300,
      { secondHand: true },
    );
    expect(result).toMatchObject({
      verdict: "reject",
      reason: { rule: "required-attributes", attribute: "condition" },
    });
  });

  it("rejects a used offer against a new-only specification", () => {
    const result = classify(
      tyreSpec,
      "4x Continental TS860 205/55 R16 gebraucht",
      200,
    );
    expect(result).toMatchObject({
      verdict: "reject",
      reason: { rule: "condition", required: "new", found: "used" },
    });
  });

  it("does not reject an unstated condition", () => {
    expect(
      classify(tyreSpec, "4x Continental TS860 205/55 R16 91H", 498).verdict,
    ).toBe("accept");
  });

  it("rejects nothing when any condition is accepted", () => {
    const anyCondition = validateSpec({ ...tyreSpec, condition: "any" });
    expect(
      classify(anyCondition, "4x Continental 205/55 R16 gebraucht", 200)
        .verdict,
    ).toBe("accept");
  });
});

// ---------------------------------------------------------------------------
// Price plausibility
// ---------------------------------------------------------------------------

describe("price plausibility", () => {
  it("rejects an implausibly cheap offer", () => {
    // A valve cap that satisfies every title rule.
    const result = classify(
      tyreSpec,
      "4x Ventilkappen Continental 205/55 R16",
      8.9,
    );
    expect(result).toMatchObject({
      verdict: "reject",
      reason: {
        rule: "price",
        comparisonValue: 8.9,
        limit: 480 * MIN_PLAUSIBLE_FACTOR,
      },
    });
  });

  it("does not reject an offer merely for exceeding the target", () => {
    // 512,40 € against a 480 € target is a good match that is not cheap
    // enough yet. Rejecting it would erase the history showing it approach.
    const result = classify(tyreSpec, "4x Michelin Alpin 6 205/55 R16", 512.4);
    expect(result.verdict).toBe("accept");
  });

  it("uses the threshold basis, not the raw offer price", () => {
    // One tyre at 118 €: four would cost 472 €, comfortably plausible. The
    // raw 118 € would fall below the band and be wrongly rejected.
    const result = classify(
      tyreSpec,
      "Continental TS860 205/55 R16 91H 1 Stück",
      118,
    );
    expect(result.verdict).toBe("accept");
  });

  it("rejects nothing for being expensive", () => {
    // With an upper bound, lowering the target emptied the product page.
    const result = classify(
      tyreSpec,
      "4x Continental TS860 205/55 R16",
      480 * 20,
    );
    expect(result.verdict).toBe("accept");
  });

  it("does not filter on price without a threshold", () => {
    const { priceThreshold: _none, ...rest } = tyreSpec;
    const noTarget = validateSpec(rest);

    expect(
      classify(noTarget, "4x Continental Ventilkappen 205/55 R16", 3).verdict,
    ).toBe("accept");
  });

  it("believes a price from a share of the target on", () => {
    const at = (price: number) =>
      classify(tyreSpec, "4x Continental TS860 205/55 R16", price).verdict;

    expect(at(480 * MIN_PLAUSIBLE_FACTOR)).toBe("accept");
    expect(at(480 * MIN_PLAUSIBLE_FACTOR - 1)).toBe("reject");
  });
});

// ---------------------------------------------------------------------------
// Unresolved price units
// ---------------------------------------------------------------------------

describe("unresolved price unit", () => {
  it("escalates when the title otherwise matches", () => {
    const result = classify(tyreSpec, "Continental TS860 205/55 R16 91H", 124);
    expect(result).toMatchObject({
      verdict: "uncertain",
      reason: { rule: "unresolved-unit" },
    });
  });

  it("still rejects when a price-independent rule failed", () => {
    // Wrong size AND an unresolved unit: the product is wrong either way.
    const result = classify(tyreSpec, "Continental TS860 205/60 R16 91H", 124);
    expect(result).toMatchObject({
      verdict: "reject",
      reason: { rule: "required-tokens" },
    });
  });

  it("escalates an offer with no price at all, and says that is why", () => {
    const result = classify(
      tyreSpec,
      "4x Continental TS860 205/55 R16 91H",
      null,
    );
    expect(result.verdict).toBe("uncertain");
    // It used to ask what the price covered — of an offer that has none.
    expect(questionAbout(result)).toContain("Kein Preis");
  });
});

// ---------------------------------------------------------------------------
// Prices that are no purchase price in the product's currency
// ---------------------------------------------------------------------------

describe("a price that cannot be compared", () => {
  const TITLE = "4x Continental TS860 205/55 R16 91H";

  it("rejects a monthly rate", () => {
    const result = classify(tyreSpec, TITLE, 120, { monthlyRate: true });
    expect(result).toMatchObject({
      verdict: "reject",
      reason: { rule: "monthly-rate" },
    });
  });

  it("does not ask what a monthly rate covers", () => {
    // No bundle marker, so this would otherwise become a question whose every
    // answer records the wrong price.
    const result = classify(
      tyreSpec,
      "Continental TS860 205/55 R16 91H",
      20.99,
      { monthlyRate: true },
    );
    expect(result.verdict).toBe("reject");
  });

  it("rejects a price in another currency", () => {
    const result = classify(tyreSpec, TITLE, 470, { currency: "CHF" });
    expect(result).toMatchObject({
      verdict: "reject",
      reason: { rule: "currency", required: "EUR" },
    });
  });

  it("compares with the currency the product is tracked in", () => {
    const francs = { currency: "CHF" };
    expect(classify(tyreSpec, TITLE, 470, francs, "CHF").verdict).toBe(
      "accept",
    );
    expect(classify(tyreSpec, TITLE, 470, {}, "CHF").verdict).toBe("reject");
  });

  it("does not reject a listing that shows no currency", () => {
    expect(classify(tyreSpec, TITLE, 470, { currency: null }).verdict).toBe(
      "accept",
    );
  });

  it("does not ask about an attribute when the price already rules it out", () => {
    // A rule that can reject goes before one that can only ask.
    const unchecked = validateSpec({
      ...tyreSpec,
      requiredAttributes: { farbe: "schwarz" },
    });
    expect(classify(unchecked, TITLE, 12)).toMatchObject({
      verdict: "reject",
      reason: { rule: "price" },
    });
    expect(classify(unchecked, TITLE, 470).verdict).toBe("uncertain");
  });

  it("still names the wrong product first", () => {
    const result = classify(tyreSpec, "4x Nexen Winguard 205/55 R16", 30, {
      monthlyRate: true,
    });
    expect(result).toMatchObject({ reason: { rule: "brand" } });
  });
});

// ---------------------------------------------------------------------------
// Escalation bias
// ---------------------------------------------------------------------------

describe("bias toward escalation", () => {
  const loose = validateSpec({
    type: "category",
    title: "Winterreifen",
    category: "Winterreifen",
    quantity: 1,
    searchQueries: ["Winterreifen"],
  });

  it("escalates when the specification cannot discriminate", () => {
    expect(isDiscriminating(loose)).toBe(false);

    const result = classify(loose, "Irgendein Winterreifen", 100);
    expect(result).toMatchObject({
      verdict: "uncertain",
      reason: { rule: "not-discriminating" },
    });
  });

  it("accepts once one discriminating rule exists", () => {
    const sharpened = validateSpec({
      ...loose,
      matchRules: { mustInclude: ["205/55"], mustMatchBrand: false },
    });

    expect(isDiscriminating(sharpened)).toBe(true);
    expect(classify(sharpened, "Winterreifen 205/55 R16", 100).verdict).toBe(
      "accept",
    );
  });

  it("counts a brand requirement as discriminating", () => {
    const brandOnly = validateSpec({
      ...loose,
      brandAllowlist: ["Continental"],
      matchRules: { mustInclude: [], mustMatchBrand: true },
    });

    expect(isDiscriminating(brandOnly)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Reasons
// ---------------------------------------------------------------------------

describe("every verdict carries its reason", () => {
  it("knows every objection, not only the one it reports", () => {
    // What a user's yes has to set aside.
    const rawTitle = "Nexen Winguard 205/60 R16 gebraucht";
    const resolution = resolveOfferForSpec(tyreSpec, { price: 60, rawTitle });
    const { rejections, doubts } = objectionsTo(
      tyreSpec,
      { rawTitle, ...ordinary },
      resolution,
      "EUR",
    );

    expect(rejections.map(({ rule }) => rule)).toEqual([
      "required-tokens",
      "required-attributes",
      "brand",
      "condition",
    ]);
    expect(doubts.map(({ rule }) => rule)).toEqual(["unresolved-unit"]);
  });

  it("explains every kind of rejection in words of its own", () => {
    const reasons: { [R in RejectReason["rule"]]: RejectReason } = {
      "excluded-term": { rule: "excluded-term", term: "Tasche" },
      "required-tokens": { rule: "required-tokens", missingToken: "R16" },
      "required-any": { rule: "required-any", terms: ["Reifen", "Rad"] },
      "required-attributes": {
        rule: "required-attributes",
        attribute: "season",
        required: "winter",
      },
      brand: { rule: "brand", allowed: ["Michelin"] },
      merchant: { rule: "merchant", merchant: "TyreMarket" },
      condition: { rule: "condition", required: "new", found: "used" },
      lookalike: { rule: "lookalike", marker: "defekt" },
      contract: { rule: "contract", by: "title" },
      "other-model": { rule: "other-model", model: "iPhone 16 Pro Max" },
      rating: { rule: "rating", minimum: 4.5 },
      "monthly-rate": { rule: "monthly-rate" },
      currency: { rule: "currency", required: "EUR" },
      price: { rule: "price", comparisonValue: 3, limit: 72 },
      "used-price": { rule: "used-price", limit: 300 },
      assistant: { rule: "assistant", verdict: "Das ist nur die Felge." },
      "not-worth-asking": {
        rule: "not-worth-asking",
        doubt: { rule: "assistant", doubt: "Nennt keine Größe." },
      },
    };
    const texts = Object.values(reasons).map(describeRejection);

    expect(new Set(texts).size).toBe(texts.length);
    expect(describeRejection(reasons["required-attributes"])).toBe(
      "Saison ist nicht Winter",
    );
    expect(describeRejection(reasons.rating)).toContain("4,5 Sterne");
  });

  it("says the same about the condition, whichever way it was asked for", () => {
    expect(
      describeRejection({
        rule: "required-attributes",
        attribute: "condition",
        required: "new",
      }),
    ).toBe(
      describeRejection({ rule: "condition", required: "new", found: "used" }),
    );
  });

  it("asks about every kind of doubt in a sentence of its own", () => {
    // Keyed by rule, so a new one does not compile until it is listed here.
    const doubts: { [R in UncertainReason["rule"]]: UncertainReason } = {
      "unresolved-unit": { rule: "unresolved-unit", detail: "absent-marker" },
      "not-discriminating": { rule: "not-discriminating" },
      "uncheckable-attribute": {
        rule: "uncheckable-attribute",
        attribute: "farbe",
        required: "rot",
      },
      "unstated-attribute": {
        rule: "unstated-attribute",
        attribute: "size",
        required: "205/55 R16",
      },
      assistant: {
        rule: "assistant",
        doubt: "Der Titel lässt offen, ob es ein Satz ist.",
      },
    };

    const questions = Object.values(doubts).map((doubt) =>
      describeUncertainty(doubt),
    );

    expect(new Set(questions).size).toBe(questions.length);
    for (const question of questions) expect(question).toMatch(/^[A-Z].+\.$/);
  });

  it("explains uncertainty without further interpretation", () => {
    const result = classify(tyreSpec, "Continental TS860 205/55 R16", 124);
    expect(questionAbout(result)).toContain("pro Stück");
  });
});

// ---------------------------------------------------------------------------
// Precedence
// ---------------------------------------------------------------------------

describe("rule precedence", () => {
  it("reports the same reason every run when two rules fail", () => {
    // Wrong size AND a disallowed brand.
    const first = classify(tyreSpec, "4x Nexen Winguard 205/60 R16", 300);
    const second = classify(tyreSpec, "4x Nexen Winguard 205/60 R16", 300);

    expect(first).toEqual(second);
    // Tokens are evaluated before brand, so the size is the reported problem.
    expect(ruleOf(first)).toBe("required-tokens");
  });

  it("prefers reject over uncertain for a wrong product", () => {
    const result = classify(tyreSpec, "Nexen Winguard 205/55 R16", 124);
    expect(result.verdict).toBe("reject");
  });
});

describe("required attributes", () => {
  it("rejects a contradicted attribute and names it", () => {
    const result = classify(
      tyreSpec,
      "4x Continental PremiumContact 6 205/55 R16 91V Sommerreifen",
      430,
    );

    expect(result).toMatchObject({
      verdict: "reject",
      reason: {
        rule: "required-attributes",
        attribute: "season",
        required: "winter",
      },
    });
  });

  it("does not reject an attribute the title says nothing about", () => {
    expect(
      classify(tyreSpec, "4x Continental TS860 205/55 R16 91H", 498).verdict,
    ).toBe("accept");
  });
});

describe("a title that leaves out what it should say", () => {
  // Such a listing usually stands for every size, at the price of the
  // cheapest — the false alarm that looks like a bargain.
  const byAttributes = validateSpec({
    ...tyreSpec,
    requiredAttributes: {
      size: "205/55 R16",
      season: "winter",
      condition: "new",
    },
    matchRules: { mustInclude: [], mustMatchBrand: true },
  });

  it("is asked about", () => {
    const result = classify(byAttributes, "4x Continental TS 870", 249);

    expect(result).toEqual({
      verdict: "uncertain",
      reason: {
        rule: "unstated-attribute",
        attribute: "size",
        required: "205/55 R16",
      },
    });
    expect(questionAbout(result)).toBe(
      "Der Titel sagt nichts zu „Größe“ — gesucht ist 205/55 R16.",
    );
  });

  it("is not asked about what titles rarely say", () => {
    // Neither the season nor the condition is in it.
    expect(
      classify(byAttributes, "4x Continental TS 870 205/55 R16", 498).verdict,
    ).toBe("accept");
  });

  it("is not blamed for a requirement nobody can read", () => {
    // Stored before such a value was refused. Asking would question every
    // offer there is.
    const unreadable = validateSpec({
      ...byAttributes,
      requiredAttributes: { size: "sehr groß" },
    });

    expect(
      classify(unreadable, "4x Continental TS 870 205/55 R16", 498).verdict,
    ).toBe("accept");
  });

  it("is rejected all the same when something else is wrong", () => {
    expect(
      ruleOf(classify(byAttributes, "4x Nexen Winguard Sport 2", 320)),
    ).toBe("brand");
  });
});

describe("an attribute with no matcher escalates", () => {
  const withUnknownAttribute = validateSpec({
    ...tyreSpec,
    requiredAttributes: { size: "205/55 R16", farbe: "schwarz" },
  });

  it("escalates and names the attribute", () => {
    const result = classify(
      withUnknownAttribute,
      "4x Continental TS860 205/55 R16 91H",
      498,
    );

    expect(result).toMatchObject({
      verdict: "uncertain",
      reason: { rule: "uncheckable-attribute", attribute: "farbe" },
    });
    expect(questionAbout(result)).toContain("Farbe");
  });

  it("does not mask a rejection from another rule", () => {
    // Wrong brand AND an uncheckable attribute: the offer is wrong regardless.
    const result = classify(
      withUnknownAttribute,
      "4x Nexen Winguard 205/55 R16 91H",
      320,
    );
    expect(result).toMatchObject({
      verdict: "reject",
      reason: { rule: "brand" },
    });
  });

  it("is outranked by a contradicted attribute", () => {
    // Reporting the uncheckable one would put the wrong question in the queue.
    const result = classify(
      withUnknownAttribute,
      "4x Continental 205/60 R16 92H",
      489,
    );
    expect(result.verdict).toBe("reject");
  });
});

describe("attributes count as discriminating", () => {
  const attributesOnly = validateSpec({
    type: "category",
    title: "Winterreifen 205/55 R16",
    category: "Winterreifen",
    requiredAttributes: { size: "205/55 R16", season: "winter" },
    quantity: 1,
    searchQueries: ["Winterreifen 205/55 R16"],
  });

  it("accepts a well-specified product with no tokens and no brand rule", () => {
    expect(isDiscriminating(attributesOnly)).toBe(true);
    expect(
      classify(attributesOnly, "Continental TS860 205/55 R16 Winterreifen", 130)
        .verdict,
    ).toBe("accept");
  });

  it("still escalates a specification with nothing at all", () => {
    const nothing = validateSpec({
      type: "category",
      title: "Winterreifen",
      category: "Winterreifen",
      quantity: 1,
      searchQueries: ["Winterreifen"],
    });

    expect(isDiscriminating(nothing)).toBe(false);
    expect(classify(nothing, "Irgendein Reifen", 100)).toMatchObject({
      verdict: "uncertain",
      reason: { rule: "not-discriminating" },
    });
  });

  it("rejects a wrong size on the attribute rule alone", () => {
    expect(
      classify(
        attributesOnly,
        "Continental TS860 205/60 R16 Winterreifen",
        130,
      ),
    ).toMatchObject({
      verdict: "reject",
      reason: { rule: "required-attributes", attribute: "size" },
    });
  });
});

// ---------------------------------------------------------------------------
// Words, sellers, ratings
// ---------------------------------------------------------------------------

describe("words of one's own", () => {
  const fridge = validateSpec({
    type: "category",
    title: "Kühlschrank 60 cm",
    category: "Kühlschränke",
    quantity: 1,
    searchQueries: ["Kühlschrank 60 cm"],
    matchRules: {
      mustIncludeAny: ["Kühlschrank", "Kühl-Gefrier-Kombination"],
      mustExclude: ["Camping"],
    },
  });

  it("take whatever a merchant calls it", () => {
    expect(classify(fridge, "Norda Kühlschrank KS 60", 299).verdict).toBe(
      "accept",
    );
    expect(
      classify(fridge, "Norda Kühl-Gefrierkombination KG 60", 399).verdict,
    ).toBe("accept");
    expect(classify(fridge, "Norda Gefrierschrank GS 60", 299)).toMatchObject({
      verdict: "reject",
      reason: { rule: "required-any" },
    });
  });

  it("are enough to tell offers apart", () => {
    expect(isDiscriminating(fridge)).toBe(true);
  });

  it("turn away what must not be in the title, and name it first", () => {
    expect(
      classify(fridge, "Camping Kühlschrank 12 V gebraucht", 99),
    ).toMatchObject({
      verdict: "reject",
      reason: { rule: "excluded-term", term: "Camping" },
    });
  });
});

describe("a seller the user does not want", () => {
  const spec = validateSpec({
    ...sonySpec,
    matchRules: { ...sonySpec.matchRules, excludeMerchants: ["TyreMarket"] },
  });
  const from = (merchant: string | null) =>
    classify(spec, "Sony WH-1000XM5 schwarz", 250, { merchant }).verdict;

  it("is recognised by name", () => {
    expect(from("TyreMarket")).toBe("reject");
    expect(from("tyremarket.de")).toBe("reject");
    expect(from("MediaShop")).toBe("accept");
  });

  it("is not assumed where the search names nobody", () => {
    expect(from(null)).toBe("accept");
  });
});

describe("what carries the name and is not the product", () => {
  it.each([
    "Sony WH-1000XM5 defekt, für Bastler",
    "Leerkarton Sony WH-1000XM5",
    "Tasche für Sony WH-1000XM5",
    "Ladekabel passend zu WH-1000XM5",
    "Sony WH-1000XM5 Ersatzteil Bügel",
    "Sony Ohrpolster für WH-1000XM5",
    "Sony WH-1000XM5 (For Parts) US-Ware",
    "Sony WH-1000XM5 **AS IS**",
    "Sony WH-1000XM5 not working",
    "Sony WH-1000XM5 spares or repairs",
    "Sony WH-1000XM5 zur Reparatur",
    "Sony WH-1000XM5 ausgeschlachtet",
    "Sony WH-1000XM5 Wasserschaden",
    "Sony WH-1000XM5 schwarz ohne Funktion",
    "Sony WH-1000XM5 1:1 Replika",
    "Sony WH-1000XM5 Originalverpackung ohne Inhalt",
    "Karton Sony WH-1000XM5 ohne Kopfhörer",
    "Sony WH-1000XM5 nur die Originalverpackung",
    "Sony WH-1000XM5 box only",
  ])("„%s“ is turned away at any price", (title) => {
    const spec = validateSpec({ ...sonySpec, condition: "any" });
    expect(classify(spec, title, 250)).toMatchObject({
      verdict: "reject",
      reason: { rule: "lookalike" },
    });
  });

  it.each([
    "Sony WH-1000XM5 Kopfhörer für unterwegs",
    "Sony WH-1000XM5 mit Tasche",
    "Sony WH-1000XM5, passend zu Sony Playern",
    "Sony WH-1000XM5 nur 2 Stunden getragen",
    "Sony WH-1000XM5 ohne Originalverpackung",
    "Sony WH-1000XM5 Broken White",
    // What is not wrong with it.
    "Sony WH-1000XM5 ohne Defekte",
    "Sony WH-1000XM5, kein Defekt, kein Wasserschaden",
  ])("„%s“ is the product", (title) => {
    const spec = validateSpec({ ...sonySpec, condition: "any" });
    expect(classify(spec, title, 250).verdict).toBe("accept");
  });

  it.each([
    ["Suche Sony WH-1000XM5", "Gesuch"],
    ["[SUCHE] Sony WH-1000XM5 schwarz", "Gesuch"],
    ["Ich suche Sony WH-1000XM5", "Gesuch"],
    ["Gesuch: Sony WH-1000XM5", "Gesuch"],
    ["Sony WH-1000XM5 gesucht", "Gesuch"],
    ["Ankauf Sony WH-1000XM5, sofort Bargeld", "Ankauf"],
    ["Wir kaufen Sony WH-1000XM5", "Ankauf"],
    ["Kaufe Sony WH-1000XM5", "Ankauf"],
    ["Tausche Sony WH-1000XM5 gegen Tablet", "Tausch"],
    ["Biete Tablet gegen Sony WH-1000XM5", "Tausch"],
  ])("„%s“ sells nothing: %s", (title, marker) => {
    const spec = validateSpec({ ...sonySpec, condition: "any" });
    expect(classify(spec, title, 250)).toMatchObject({
      verdict: "reject",
      reason: { rule: "lookalike", marker },
    });
  });

  it.each([
    "Biete Sony WH-1000XM5",
    "Biete Sony WH-1000XM5 gegen Gebot",
    "Sony WH-1000XM5, kein Tausch",
    "Sony WH-1000XM5 Tausch möglich",
    "Tausch möglich: Sony WH-1000XM5",
    "Tausche oder verkaufe Sony WH-1000XM5",
    "Verkauf/Tausch Sony WH-1000XM5",
    "Sony WH-1000XM5, neues Zuhause gesucht",
    "Sony WH-1000XM5 vom An- und Verkauf",
  ])("„%s“ can be bought", (title) => {
    const spec = validateSpec({ ...sonySpec, condition: "any" });
    expect(classify(spec, title, 250).verdict).toBe("accept");
  });

  it("is no wanted ad where the product is called so", () => {
    const game = validateSpec({
      ...sonySpec,
      title: "Norda Brettspiel „Gesucht“",
      category: "Brettspiel",
      priceThreshold: undefined,
      searchQueries: ["Norda Gesucht Brettspiel"],
      matchRules: { mustInclude: ["Gesucht"] },
    });
    expect(classify(game, "Norda „Gesucht“, das Brettspiel", 25).verdict).toBe(
      "accept",
    );
  });

  it("is known also where the product has a „für“ of its own", () => {
    const named = (title: string) =>
      validateSpec({
        ...sonySpec,
        type: "category",
        title,
        category: "Kopfhörer",
        searchQueries: [title],
        matchRules: { mustInclude: ["Kopfhörer"] },
      });
    const pads = "Ohrpolster für Kopfhörer";

    // What it is for says nothing about what it is.
    expect(ruleOf(classify(named("Kopfhörer für unterwegs"), pads, 250))).toBe(
      "lookalike",
    );
    expect(ruleOf(classify(named(pads), pads, 250))).toBeNull();
  });

  it("is known by the model that is asked for among a kind", () => {
    const cards = validateSpec({
      type: "category",
      title: "Grafikkarte für den Medienserver",
      category: "Grafikkarte",
      quantity: 1,
      searchQueries: ["RTX 5070"],
      matchRules: { mustInclude: ["RTX"], mustIncludeAny: ["5070", "4060 Ti"] },
    });
    const ruling = (title: string) => ruleOf(classify(cards, title, 90));

    expect(ruling("Norda Wasserkühler für RTX 5070")).toBe("lookalike");
    expect(ruling("Norda Backplate für RTX 4060 Ti")).toBe("lookalike");
    expect(ruling("Norda RTX 5070 für Medienserver")).toBeNull();
    // A size is what a tyre is made for.
    expect(
      classify(
        tyreSpec,
        "4 Winterreifen Continental passend für 205/55 R16",
        400,
      ).verdict,
    ).toBe("accept");
  });

  it("is no damage where something keeps it away", () => {
    const alarm = validateSpec({
      ...sonySpec,
      title: "Norda Alarmanlage N200",
      category: "Alarmanlage",
      searchQueries: ["Norda N200"],
      matchRules: { mustInclude: ["N200"] },
    });
    for (const title of [
      "Norda N200 Alarmanlage mit Glasbruchmelder",
      "Norda N200 Alarmanlage gegen Wasserschaden",
    ]) {
      expect(classify(alarm, title, 250).verdict).toBe("accept");
    }
  });

  it("is a whole that lacks what was asked for with it", () => {
    const wheels = validateSpec({
      type: "category",
      title: "Winterreifen auf Felgen",
      category: "Kompletträder",
      quantity: 1,
      searchQueries: ["Winterreifen auf Felgen"],
      matchRules: { mustInclude: ["Winterreifen"] },
    });
    const ruling = (title: string) => ruleOf(classify(wheels, title, 300));

    expect(ruling("Winterreifen ohne Felgen")).toBe("lookalike");
    expect(ruling("Winterreifen mit oder ohne Felgen")).toBeNull();
    // What is merely part of a word is not what was asked for.
    const drill = validateSpec({
      ...sonySpec,
      title: "Norda Akku-Bohrschrauber B18",
      category: "Akku-Bohrschrauber",
      searchQueries: ["Norda B18"],
      matchRules: { mustInclude: ["B18"] },
    });
    expect(ruleOf(classify(drill, "Norda B18 ohne Akku", 250))).toBeNull();
  });

  it("is what somebody may be looking for", () => {
    const pads = validateSpec({
      type: "category",
      title: "Ohrpolster für Sony WH-1000XM5",
      category: "Ersatzteil",
      quantity: 1,
      searchQueries: ["Ohrpolster WH-1000XM5"],
      matchRules: { mustInclude: ["Ohrpolster"] },
    });
    expect(
      classify(pads, "Ersatzteil: Ohrpolster für Sony WH-1000XM5", 15).verdict,
    ).toBe("accept");
  });
});

describe("a part of a computer", () => {
  /** Described by its number alone, as a chat does it. */
  const card = validateSpec({
    type: "concrete",
    title: "RTX 5070 12 GB (gebraucht)",
    category: "Grafikkarte",
    quantity: 1,
    condition: "used",
    priceThreshold: { scope: "total", amount: 400 },
    searchQueries: ["RTX 5070 12GB gebraucht"],
    matchRules: { mustInclude: ["5070"] },
  });

  it.each([
    ["MSI RTX 5070 Ventus 12GB, ohne Core & VRAM", "ohne core"],
    ["MSI RTX 5070 Ventus PCB no GPU", "ohne gpu"],
    ["Wasserkühler für NVIDIA RTX 5070", "für 5070"],
    ["Gaming PC, Ryzen 7, 32GB RAM, RTX 5070 12GB", "PC"],
    ["Gamer-PC mit Grafikkarte RTX 5070", "PC"],
    ["Norda Laptop 16 Zoll, RTX 5070, 1 TB", "Laptop"],
  ])("„%s“ is none of them for that price", (title, marker) => {
    expect(classify(card, title, 300)).toMatchObject({
      verdict: "reject",
      reason: { rule: "lookalike", marker },
    });
  });

  it.each([
    "PC-Grafikkarte MSI RTX 5070 12GB",
    "Grafikkarte PC MSI RTX 5070",
    "MSI RTX 5070 12GB für Gaming PC",
    "MSI RTX 5070 12GB PCIe 5.0 PC Gaming",
    "MSI RTX 5070 Ventus 3X 12GB mit GPU-Halter",
  ])("„%s“ is one", (title) => {
    expect(classify(card, title, 300).verdict).toBe("accept");
  });

  describe("where the computer is looked for", () => {
    const computer = validateSpec({
      ...card,
      type: "category",
      title: "PC mit RTX 5070 für den Keller",
      category: "Desktop-PC / Gaming-PC",
      searchQueries: ["Gaming PC RTX 5070"],
      matchRules: { mustIncludeAny: ["5070", "4060 Ti"] },
    });

    it.each([
      "MSI GeForce RTX 5070 Ventus 2X OC 12GB",
      "MSI RTX 5070 12GB Grafikkarte für Gaming PC",
      "PC-Grafikkarte Norda RTX 5070",
      // What the card is for, without a word like „für“.
      "MSI RTX 5070 Ventus 12GB Grafikkarte PC",
      "Norda GPU RTX 5070 12GB Gaming PC",
    ])("„%s“ is only a part of it", (title) => {
      expect(classify(computer, title, 400)).toMatchObject({
        verdict: "reject",
        reason: { rule: "lookalike", marker: "Grafikkarte" },
      });
    });

    it.each([
      "Gaming PC mit RTX 5070 Grafikkarte",
      "Norda Tower RTX 5070 32GB",
      "RTX 5070 12GB | Ryzen 7 5700X",
      "NORDAPC AMD R5 + RTX5070",
      "Grafikkarte RTX 5070, Gaming PC, 1TB",
      "GPU RTX 5070, Gaming PC, W11",
      "Gaming PC RTX 5070, mit oder ohne Grafikkarte",
      "Gaming PC RTX 5070, leicht aufrüstbar",
      "Norda Hunter X10, i5, RTX 5070, Bundle mit Keyboard",
      // Not every screen and not every such processor is that of a laptop.
      "Gaming PC RTX 5070 mit Monitor 17 Zoll",
      "Norda Mini PC 7940HS mit RTX 5070",
      "Gaming PC RTX 5070, kein Laptop",
    ])("„%s“ is one", (title) => {
      expect(classify(computer, title, 900).verdict).toBe("accept");
    });

    it.each([
      ["Gaming PC Ryzen 5, ohne Grafikkarte, RTX 5070 möglich", "Grafikkarte"],
      ["Aufrüst-Kit Ryzen 5, 16GB RAM, RTX 5070", "Aufrüst-Kit"],
      ["Bundle Mainboard, Ryzen 5, RTX 5070", "Bundle"],
    ])("„%s“ lacks something", (title, marker) => {
      const ruling = classify(computer, title, 400);
      expect(ruleOf(ruling)).toBe("lookalike");
      expect(JSON.stringify(ruling)).toContain(marker);
    });

    it.each([
      "Gaming Laptop PC RTX 5070 Ryzen 7",
      // Few of them call themselves one.
      "Norda Legion 5, Ryzen 7 5800H, 16GB RAM, RTX 5070",
      "Norda Victus 16 i5-11400H RTX 5070 512GB SSD",
      "Norda Mobile Workstation P16 i7-12800HX RTX 5070",
      'Norda Nitro 5 15,6" i7 RTX 5070 1TB SSD',
      "Norda Crawler 17.3 Zoll i7 RTX 5070",
    ])("„%s“ is a laptop", (title) => {
      const ruling = classify(computer, title, 400);
      expect(ruling).toMatchObject({
        verdict: "reject",
        reason: { rule: "lookalike", marker: "Laptop" },
      });
      // And welcome where one is looked for.
      const laptop = validateSpec({
        ...computer,
        title: "Laptop mit RTX 5070",
        category: "Gaming-Laptop",
        searchQueries: ["Gaming Laptop RTX 5070"],
      });
      expect(classify(laptop, title, 400).verdict).toBe("accept");
    });
  });

  it.each([
    ["Kopfhörer", "PC Headset 5070"],
    // The last noun says what it is.
    ["PC-Lautsprecher", "Norda 5070 Lautsprecher, PC und Laptop"],
    ["Headset für PC", "Norda 5070 Headset, PC und Laptop"],
    // A small one is built around the processor of a laptop.
    ["Mini-PC", "Norda 5070 Ryzen 7 5800H 16GB"],
  ])("is no matter for „%s“", (category, title) => {
    const spec = validateSpec({
      ...card,
      title: `${category} 5070`,
      category,
      searchQueries: [`${category} 5070`],
    });
    expect(classify(spec, title, 80).verdict).toBe("accept");
  });
});

describe("a phone that costs this only with a contract", () => {
  const phone = validateSpec({
    type: "concrete",
    title: "iPhone 16 Pro",
    category: "Smartphone",
    quantity: 1,
    condition: "new",
    priceThreshold: { scope: "total", amount: 900 },
    searchQueries: ["iPhone 16 Pro"],
    matchRules: { mustInclude: ["iPhone 16 Pro"] },
  });
  const reasonFor = (
    title: string,
    merchant: string | null = "Irgendein Laden",
    spec = phone,
  ) => {
    const result = classify(spec, title, 284, { merchant });
    return result.verdict === "reject" ? result.reason : null;
  };

  // The ways tariffs are written in real answers, behind another phone.
  it.each([
    "iPhone 16 Pro 256GB Schwarz mit Handyhelden Vertrag (im Telekom-Netz)",
    "iPhone 16 Pro 256 GB mit Vertrag · congstar Allnet Flat XL",
    "iPhone 16 Pro | 100GB Datenvolumen/5G",
    "iPhone 16 Pro mit otelo Start",
    "iPhone 16 Pro mit o2 Mobile Unlimited M",
    "iPhone 16 Pro mit Vodafone Smart Entry Spezial",
    "iPhone 16 Pro + Telekom Young",
    "iPhone 16 Pro inkl. Handytarif",
    "iPhone 16 Pro, Vertragslaufzeit 24 Monate",
  ])("„%s“ is turned away for it", (title) => {
    expect(reasonFor(title)).toEqual({ rule: "contract", by: "title" });
  });

  it.each([
    "iPhone 16 Pro ohne Vertrag",
    "iPhone 16 Pro 256GB ohne Simlock und Vertrag",
    "iPhone 16 Pro vertragsfrei, für Telekom, Vodafone und o2",
    "iPhone 16 Pro neu vom Vertragshändler",
    "iPhone 16 Pro mit Telekom Branding",
    "iPhone 16 Pro für alle Netze",
  ])("„%s“ is not", (title) => {
    expect(reasonFor(title)).toBeNull();
  });

  it("is known by its shop where the title leaves it unsaid", () => {
    expect(reasonFor("iPhone 16 Pro", "starmobile.de")).toEqual({
      rule: "contract",
      by: "merchant",
    });
    expect(reasonFor("iPhone 16 Pro ohne Vertrag", "o2")).toBeNull();
    // Somebody at eBay may call themselves anything.
    expect(reasonFor("iPhone 16 Pro", "eBay - telekom-freund")).toBeNull();
    // The same shops sell headphones, and those for the price they name.
    expect(reasonFor("Sony WH-1000XM5", "Telekom", sonySpec)).toBeNull();
  });

  it("is what somebody may be looking for", () => {
    const wanting = (title: string) =>
      validateSpec({ ...phone, title, searchQueries: [title] });
    const offer = "iPhone 16 Pro mit Vertrag, Allnet Flat";

    expect(reasonFor(offer, null, wanting("iPhone 16 Pro mit Vertrag"))).toBe(
      null,
    );
    // Naming it is not asking for it.
    expect(
      reasonFor(offer, null, wanting("iPhone 16 Pro ohne Vertrag")),
    ).toMatchObject({ rule: "contract" });
  });
});

describe("another model of the same name", () => {
  /** What is looked for, by the words that have to be in the title. */
  const one = (name: string, more: string[] = []) =>
    validateSpec({
      type: "concrete",
      title: name,
      category: "Elektronik",
      quantity: 1,
      searchQueries: [name, ...more],
      matchRules: { mustInclude: [name] },
    });
  const foundAs = (spec: ProductSpec, title: string) => {
    const result = classify(spec, title, 500);
    return result.verdict === "reject" && result.reason.rule === "other-model"
      ? result.reason.model
      : null;
  };

  it.each([
    ["iPhone 16 Pro", "Apple iPhone 16 Pro Max 256GB", "iPhone 16 Pro Max"],
    ["iPhone 16 Pro", "iPhone 16 Pro Max - 8GB / 256GB", "iPhone 16 Pro Max"],
    ["iPhone 16", "Apple iPhone 16e 128 GB Weiß", "iPhone 16e"],
    ["iPhone 16", "APPLE IPHONE 16 PLUS", "iPhone 16 Plus"],
    ["Galaxy S25", "Samsung Galaxy S25+ 5G", "Galaxy S25 Plus"],
    ["Galaxy S25", "Samsung Galaxy S25 FE 128GB", "Galaxy S25 FE"],
    ["Pixel 9", "Google Pixel 9a", "Pixel 9a"],
    ["Pixel 9 Pro", "Google Pixel 9 Pro XL", "Pixel 9 Pro XL"],
    ["RTX 5070", "MSI GeForce RTX 5070 Ti 16GB", "RTX 5070 TI"],
    ["RTX 5070", "MSI GeForce RTX 5070 Super OC", "RTX 5070 Super"],
    ["AirPods Pro", "Apple AirPods Pro Max", "AirPods Pro Max"],
  ])("somebody looking for „%s“ does not want „%s“", (name, title, model) => {
    expect(foundAs(one(name), title)).toBe(model);
  });

  it.each([
    ["iPhone 16 Pro", "iPhone 16 Pro 256 GB A-Ware"],
    ["iPhone 16", "iPhone 16 A-Ware, eSIM"],
    ["iPhone 16", "iPhone 16 pro Stück"],
    ["LG C4", "LG C4 Ultra HD OLED 55 Zoll"],
    ["GSR 18", "Bosch GSR 18 max. 55 Nm"],
    // Of a graphics card it is an edition, and the chip is the same.
    ["RTX 5070", "NVIDIA GeForce RTX 5070 FE 12GB"],
    ["RTX 5070", "Norda GeForce RTX 5070 Ultra OC"],
    ["RTX 5070", "MSI RTX 5070 Super Zustand"],
    // One device, whatever follows its number.
    ["WH-1000XM5", "Sony WH-1000XM5 Ultra Komfort"],
    // Both are named, and the one that is wanted is among them.
    ["iPhone 16", "iPhone 16 128GB (nicht iPhone 16 Pro)"],
  ])("for „%s“ is „%s“ the same", (name, title) => {
    expect(foundAs(one(name), title)).toBeNull();
  });

  it("is welcome where it was asked for as well, and among a kind", () => {
    const title = "Apple iPhone 16 Pro Max 256GB";
    expect(foundAs(one("iPhone 16 Pro", ["iPhone 16 Pro Max"]), title)).toBe(
      null,
    );
    expect(
      foundAs({ ...one("iPhone 16 Pro"), type: "category" }, title),
    ).toBeNull();
  });
});

describe("a minimum rating", () => {
  const spec = validateSpec({
    ...sonySpec,
    quality: { priority: "balanced", minRating: 4 },
  });
  const rated = (rating: number | null, reviews: number | null) =>
    classify(spec, "Sony WH-1000XM5 schwarz", 250, { rating, reviews }).verdict;

  it("turns away what is rated worse", () => {
    expect(rated(3.6, 120)).toBe("reject");
    expect(rated(4, 120)).toBe("accept");
  });

  it("says nothing about an offer nobody, or hardly anybody, has rated", () => {
    expect(rated(null, null)).toBe("accept");
    expect(rated(1, 2)).toBe("accept");
  });
});

describe("a limit for used goods", () => {
  const spec = validateSpec({
    ...sonySpec,
    condition: "any",
    usedMaxPrice: 180,
  });

  it("holds for used ones alone", () => {
    const at = (price: number, secondHand: boolean) =>
      classify(spec, "Sony WH-1000XM5 schwarz", price, { secondHand });

    expect(at(180, true).verdict).toBe("accept");
    expect(at(181, true)).toMatchObject({
      verdict: "reject",
      reason: { rule: "used-price", limit: 180 },
    });
    expect(at(250, false).verdict).toBe("accept");
  });

  it("says from where on a new one is preferred, and nothing without one", () => {
    // Nothing would be left to compare, and the page would know no price while
    // dozens are for sale. What is dear is answered by the target.
    const onlyUsed = { ...spec, condition: "used" as const };
    expect(
      classify(onlyUsed, "Sony WH-1000XM5 schwarz", 250, { secondHand: true })
        .verdict,
    ).toBe("accept");
  });

  it("is counted like the target", () => {
    const tyres = validateSpec({
      ...tyreSpec,
      condition: "any",
      usedMaxPrice: 200,
    });
    // 60 € a piece are 240 € for the four of them.
    expect(
      ruleOf(
        classify(tyres, "Continental 205/55 R16 1 Stück", 60, {
          secondHand: true,
        }),
      ),
    ).toBe("used-price");
  });
});

describe("a measure as a requirement", () => {
  const phone = validateSpec({
    type: "category",
    title: "Notebook 14 Zoll",
    category: "Notebooks",
    requiredAttributes: { speicher: "512 GB" },
    quantity: 1,
    searchQueries: ["Notebook 14 Zoll 512 GB"],
  });

  it("needs no matcher of its own", () => {
    expect(isDiscriminating(phone)).toBe(true);
    expect(classify(phone, "Norda Book 14 512GB", 500).verdict).toBe("accept");
    expect(classify(phone, "Norda Book 14 256 GB", 400)).toMatchObject({
      verdict: "reject",
      reason: { rule: "required-attributes", attribute: "speicher" },
    });
  });

  it("is asked about where the title leaves it out", () => {
    expect(classify(phone, "Norda Book 14", 400)).toMatchObject({
      verdict: "uncertain",
      reason: { rule: "unstated-attribute", attribute: "speicher" },
    });
  });
});

describe("the name of an objection", () => {
  it("carries what was asked for, so that a new wish is a new objection", () => {
    const unstated = (required: string) =>
      objectionKey({ rule: "unstated-attribute", attribute: "size", required });

    expect(unstated("205/55 R16")).not.toBe(unstated("225/45 R17"));
    expect(objectionKey({ rule: "rating", minimum: 4 })).not.toBe(
      objectionKey({ rule: "rating", minimum: 4.5 }),
    );
  });

  it("is the same whether the title is silent or says something else", () => {
    // „Doch, das passt“ to a listing without a size settles it either way.
    const about = { attribute: "size", required: "205/55 R16" };
    expect(objectionKey({ rule: "unstated-attribute", ...about })).toBe(
      objectionKey({ rule: "required-attributes", ...about }),
    );
  });
});

// ---------------------------------------------------------------------------
// The shop's own title
// ---------------------------------------------------------------------------

describe("an offer whose page somebody has looked at", () => {
  const card = validateSpec({
    type: "category",
    title: "Grafikkarte RTX 5070",
    category: "Grafikkarte",
    requiredAttributes: { speicher: "12 GB" },
    brandAllowlist: ["Norda"],
    priceThreshold: { scope: "total", amount: 600 },
    searchQueries: ["RTX 5070"],
    matchRules: {
      mustInclude: ["5070", "OC"],
      mustExclude: ["Kühler"],
      mustMatchBrand: true,
    },
  });
  const SHORT = "RTX 5070 Dual";

  const rulesOf = (page: Parameters<typeof aPage>[0], rawTitle = SHORT) => {
    const offer = { rawTitle, page: aPage(page) };
    const { rejections, doubts } = objectionsTo(
      card,
      { ...ordinary, ...offer },
      resolveOfferForSpec(card, { ...offer, price: 560 }),
      "EUR",
    );
    return [...rejections, ...doubts].map(({ rule }) => rule);
  };

  it("fits if the two titles together say what is asked for", () => {
    expect(rulesOf({})).toEqual([
      "required-tokens",
      "brand",
      "unstated-attribute",
    ]);
    expect(rulesOf({ title: "Norda GeForce 5070 OC 12 GB" })).toEqual([]);
  });

  it("is turned away by a wrong word in either of them", () => {
    const own = "Norda Kühler für RTX 5070 OC 12 GB";

    expect(rulesOf({ title: own })).toContain("excluded-term");
    expect(rulesOf({ title: "Norda 5070 OC 12 GB" }, own)).toContain(
      "excluded-term",
    );
  });

  describe("is asked about", () => {
    const question = (page: OfferPage | null) =>
      describeUncertainty(
        {
          rule: "unstated-attribute",
          attribute: "speicher",
          required: "12 GB",
        },
        page,
      );

    it("by what its title leaves out while nobody has looked", () => {
      expect(question(null)).toBe(
        "Der Titel sagt nichts zu „Speicher“ — gesucht ist 12 GB.",
      );
    });

    it("with the word that the page does not say it either", () => {
      expect(question(aPage())).toBe(
        "Weder der Titel noch die Seite des Angebots sagt etwas zu „Speicher“ — gesucht ist 12 GB.",
      );
    });

    it("with what stands there where that leaves it open", () => {
      expect(question(aPage({ facts: { Videospeicher: "8 GB, 12 GB" } }))).toBe(
        "Der Titel sagt nichts zu „Speicher“, auf der Seite steht 8 GB, 12 GB — gesucht ist 12 GB.",
      );
    });
  });
});
