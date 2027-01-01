import { describe, expect, it } from "vitest";

import type { ProductRunRecord } from "../../src/db/runs";
import {
  REJECTION_WORDING,
  absenceLabel,
  decideAbsence,
  describeRejectionRule,
} from "../../src/lib/view/absence";

function record(overrides: Partial<ProductRunRecord> = {}): ProductRunRecord {
  return {
    runsCovered: 3,
    runsWithoutResult: 3,
    offersSeen: 0,
    offersRejected: 0,
    offersDecided: 0,
    pricePointsWritten: 0,
    reviewItemsCreated: 0,
    queryFailures: 0,
    since: new Date("2026-07-01T06:00:00Z"),
    rejections: [],
    ...overrides,
  };
}

describe("which absence applies", () => {
  it("says nothing at all when the product has a price", () => {
    // The failure this guards: an empty-state sentence printed beside a
    // number, which reads as a contradiction rather than an explanation.
    expect(
      decideAbsence(record({ offersRejected: 4 }), {
        hasPrice: true,
        openQuestions: 0,
      }),
    ).toBeNull();
  });

  it("distinguishes never searched from searched and empty", () => {
    const fresh = decideAbsence(record({ runsCovered: 0, since: null }), {
      hasPrice: false,
      openQuestions: 0,
    });
    const empty = decideAbsence(record(), {
      hasPrice: false,
      openQuestions: 0,
    });

    expect(fresh).toEqual({ kind: "never-searched" });
    expect(empty?.kind).toBe("no-offers");
    // The whole point: these two must not read alike.
    expect(absenceLabel(fresh!)).not.toBe(absenceLabel(empty!));
  });

  it("distinguishes no offers from offers that were all rejected", () => {
    const noOffers = decideAbsence(record({ offersSeen: 0 }), {
      hasPrice: false,
      openQuestions: 0,
    });
    const rejected = decideAbsence(
      record({
        offersSeen: 12,
        offersRejected: 12,
        rejections: [{ rule: "brand", detail: "", count: 12 }],
      }),
      { hasPrice: false, openQuestions: 0 },
    );

    // Different edits: one points at the search queries, the other at the
    // constraints.
    expect(noOffers?.kind).toBe("no-offers");
    expect(rejected?.kind).toBe("all-rejected");
    expect(absenceLabel(noOffers!)).not.toBe(absenceLabel(rejected!));
  });

  it("carries the query failures, so an empty search is not read as an empty market", () => {
    const absence = decideAbsence(record({ queryFailures: 3 }), {
      hasPrice: false,
      openQuestions: 0,
    });

    expect(absence).toEqual({
      kind: "no-offers",
      basis: { runsCovered: 3, since: new Date("2026-07-01T06:00:00Z") },
      queryFailures: 3,
    });
  });

  it("lets an open question outrank everything the records say", () => {
    const absence = decideAbsence(
      record({
        offersSeen: 5,
        offersRejected: 4,
        rejections: [{ rule: "brand", detail: "", count: 4 }],
      }),
      { hasPrice: false, openQuestions: 1 },
    );

    // The one state that can be acted on immediately, in a place built for it.
    expect(absence).toEqual({ kind: "awaiting-review", openQuestions: 1 });
  });

  it("trusts an open question over an empty outcome table", () => {
    // A question can only exist because a run saw the offer. Reading "noch
    // nicht gesucht" while that question waits in the queue is the exact
    // contradiction this change exists to remove — and the seed produces it:
    // the running-shoe product has two open questions and no outcome rows.
    const absence = decideAbsence(record({ runsCovered: 0, since: null }), {
      hasPrice: false,
      openQuestions: 2,
    });

    expect(absence).toEqual({ kind: "awaiting-review", openQuestions: 2 });
  });

  it("says there are only advertisements, before it blames the rules", () => {
    // Something was found that may well be it. „Nichts passte“ would send the
    // reader to the specification instead of to the advertisements.
    const absence = decideAbsence(
      record({ offersSeen: 40, offersRejected: 37 }),
      { hasPrice: false, openQuestions: 0, ads: 3 },
    );

    expect(absence).toEqual({ kind: "only-ads", ads: 3 });
    expect(absenceLabel(absence!)).toBe("nur Anzeigen ohne Preis");
  });

  it("carries its basis on every variant that has one", () => {
    for (const absence of [
      decideAbsence(record(), { hasPrice: false, openQuestions: 0 }),
      decideAbsence(record({ offersSeen: 2, offersRejected: 2 }), {
        hasPrice: false,
        openQuestions: 0,
      }),
    ]) {
      expect(absence).not.toBeNull();
      expect(absence).toHaveProperty("basis.runsCovered", 3);
      expect(absence).toHaveProperty("basis.since");
    }
  });

  it("uses the record's own denominator, never the number of runs", () => {
    // Two runs recorded this product out of however many the worker ran. The
    // difference is "not reached", never "found nothing".
    const absence = decideAbsence(record({ runsCovered: 2 }), {
      hasPrice: false,
      openQuestions: 0,
    });

    expect(absence).toHaveProperty("basis.runsCovered", 2);
  });

  it("orders rejections as the record delivered them", () => {
    const absence = decideAbsence(
      record({
        offersSeen: 9,
        offersRejected: 9,
        rejections: [
          { rule: "brand", detail: "", count: 6 },
          { rule: "required-attributes", detail: "size", count: 3 },
        ],
      }),
      { hasPrice: false, openQuestions: 0 },
    );

    expect(absence).toMatchObject({
      kind: "all-rejected",
      offersSeen: 9,
      rejections: [
        { label: "Marke nicht in der Liste", count: 6 },
        { label: "Merkmal „Größe“ passte nicht", count: 3 },
      ],
    });
  });
});

describe("wording a rejection rule", () => {
  it("covers every rule the filter can produce", () => {
    // Enumerated from the table, not written out a second time: a hand list
    // would pass while a newly added rule went unworded.
    const rules = Object.keys(REJECTION_WORDING);
    expect(rules.length).toBeGreaterThan(0);

    for (const rule of rules) {
      const text = describeRejectionRule(rule, "beispiel");
      expect(text).not.toBe("");
      expect(text).not.toBe("anderer Grund");
    }
  });

  it("says what the offer was, not merely what it did not state", () => {
    // The rule fires only on an offer that says the opposite. „Nicht als neu
    // ausgewiesen“ reads as if silence had been enough.
    expect(describeRejectionRule("condition", "new")).toBe(
      "gebraucht statt neu",
    );
    expect(describeRejectionRule("condition", "used")).toBe(
      "neu statt gebraucht",
    );
  });

  it("names the currency that was wanted", () => {
    expect(describeRejectionRule("currency", "EUR")).toContain("EUR");
  });

  it("names an unknown rule instead of dropping its count", () => {
    // A row written by a build that knew more. Silence here would make the
    // tally quietly stop adding up.
    expect(describeRejectionRule("etwas-neues", "")).toBe("anderer Grund");
  });

  it("does not claim a cause", () => {
    for (const [rule, detail] of [
      ["required-tokens", "205/55"],
      ["brand", ""],
      ["price", "below"],
    ] as [string, string][]) {
      const text = describeRejectionRule(rule, detail);
      // States what happened, never what is wrong with the specification.
      expect(text).not.toMatch(/zu eng|falsch|Fehler|korrigier/i);
    }
  });
});

// ---------------------------------------------------------------------------
// A read failure is not an absence
// ---------------------------------------------------------------------------

describe("a failed read never becomes an empty result", () => {
  it("propagates instead of degrading to 'never searched'", async () => {
    const { createTempDatabase } = await import("../db/helpers");
    const { loadProductSummaries } = await import("../../src/lib/view/product");
    const { products } = await import("../../src/db/schema");
    const { serializeSpec, validateSpec } = await import("../../src/lib/spec");

    const ctx = createTempDatabase();
    try {
      const spec = validateSpec({
        type: "concrete",
        title: "Sony WH-1000XM5",
        category: "Kopfhörer",
        searchQueries: ["Sony WH-1000XM5"],
      });
      ctx.db
        .insert(products)
        .values({
          title: spec.title,
          type: spec.type,
          specJson: serializeSpec(spec),
          createdAt: new Date(),
        })
        .run();

      // The table the run records live in, gone. A loader that swallowed this
      // would hand the list a product looking exactly like one no run has
      // reached — an error rendered as a fact about the product.
      ctx.db.run("DROP TABLE run_product_outcomes");

      expect(() => loadProductSummaries(ctx.db)).toThrow();
    } finally {
      ctx.cleanup();
    }
    // The imports above are deliberately lazy: this file otherwise tests pure
    // functions, and loading the database layer for all of them would be a cost
    // every case pays for the one that needs it. The catch is that a dynamic
    // import inside `it` is charged to the *test's* timeout — and the module
    // graph here pulls in Drizzle and better-sqlite3. Under a loaded parallel
    // run that alone exceeded the default five seconds and turned this into an
    // intermittently red suite. The budget is raised rather than the imports
    // hoisted, because nothing slow is being asserted here: the assertion is a
    // single synchronous call.
  }, 30_000);
});
