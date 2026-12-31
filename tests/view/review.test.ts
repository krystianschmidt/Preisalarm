import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { resolveReviewItem } from "../../src/db/mutations";
import { products, reviewItems } from "../../src/db/schema";
import { serializeCandidate } from "../../src/lib/review/candidate";
import { serializeSpec, validateSpec } from "../../src/lib/spec";
import { toMinorUnits } from "../../src/lib/price/money";
import { loadReviewQueue } from "../../src/lib/view/review";
import { createTempDatabase, type TempDatabase } from "../db/helpers";

const tyreSpec = validateSpec({
  type: "category",
  title: "Winterreifen 205/55 R16",
  category: "Winterreifen",
  requiredAttributes: { size: "205/55 R16", season: "winter" },
  brandAllowlist: ["Continental", "Michelin"],
  quantity: 4,
  condition: "new",
  priceThreshold: { scope: "total", amount: 480 },
  searchQueries: ["Winterreifen 205/55 R16"],
  matchRules: { mustInclude: ["205/55"], mustMatchBrand: true },
});

/** No required attributes and no brands: nothing to decide an offer against. */
const vagueSpec = validateSpec({
  type: "category",
  title: "Laufschuhe Herren 44",
  category: "Laufschuhe",
  quantity: 1,
  priceThreshold: { scope: "total", amount: 90 },
  searchQueries: ["Laufschuhe Herren 44"],
});

let ctx: TempDatabase;

beforeEach(() => {
  ctx = createTempDatabase();
});
afterEach(() => {
  ctx.cleanup();
});

function insertProduct(spec = tyreSpec) {
  return ctx.db
    .insert(products)
    .values({
      title: spec.title,
      type: spec.type,
      specJson: serializeSpec(spec),
      thresholdAmount: toMinorUnits(spec.priceThreshold!.amount),
      thresholdScope: "total",
      createdAt: new Date(),
    })
    .returning()
    .get();
}

function insertItem(
  productId: number,
  options: {
    rule?: string | null;
    detail?: string | null;
    title?: string;
    price?: number | null;
    bundleCount?: number | null;
    url?: string;
    secondHand?: boolean;
  } = {},
) {
  return ctx.db
    .insert(reviewItems)
    .values({
      productId,
      candidateJson: serializeCandidate({
        title: options.title ?? "4x Continental TS860 205/55 R16 91H",
        price: options.price === undefined ? 498 : options.price,
        currency: "EUR",
        merchant: "Reifen24",
        url: options.url ?? "https://example.test/offer",
        secondHand: options.secondHand ?? false,
        bundleCount:
          options.bundleCount === undefined ? 4 : options.bundleCount,
      }),
      question: "Passt das?",
      reasonRule:
        options.rule === undefined ? "uncheckable-attribute" : options.rule,
      reasonDetail:
        options.detail === undefined
          ? JSON.stringify({ attribute: "load_index", required: "91H" })
          : options.detail,
      status: "open",
      createdAt: new Date(),
    })
    .returning()
    .get();
}

// ---------------------------------------------------------------------------

describe("the price a question shows", () => {
  it("is what the merchant published, not a derived figure", () => {
    // The unit is frequently the thing in doubt, so a per-unit price or a
    // delta against the target would be an invented number.
    const product = insertProduct();
    insertItem(product.id, { price: 498 });

    const queue = loadReviewQueue(ctx.db);

    expect(queue.offerQuestions[0]?.price).toContain("498");
    expect(queue.offerQuestions[0]?.price).not.toContain("124");
  });

  it("says so when there is no price at all", () => {
    const product = insertProduct();
    insertItem(product.id, { price: null });

    expect(loadReviewQueue(ctx.db).offerQuestions[0]?.price).toBeNull();
  });

  it("shows the offer title exactly as published", () => {
    const product = insertProduct();
    const title = "4x  CONTINENTAL TS860   205/55 R16 91H";
    insertItem(product.id, { title });

    expect(loadReviewQueue(ctx.db).offerQuestions[0]?.offerTitle).toBe(title);
  });
});

describe("asking for the unit", () => {
  it("asks when the classification resolved none", () => {
    const product = insertProduct();
    insertItem(product.id, { bundleCount: null });

    expect(loadReviewQueue(ctx.db).offerQuestions[0]?.needsBundleCount).toBe(
      true,
    );
  });

  it("does not ask when the unit was never in doubt", () => {
    const product = insertProduct();
    insertItem(product.id, { bundleCount: 4 });

    expect(loadReviewQueue(ctx.db).offerQuestions[0]?.needsBundleCount).toBe(
      false,
    );
  });
});

describe("offering to learn a rule", () => {
  it("offers the token the question was about", () => {
    const product = insertProduct();
    insertItem(product.id, {
      title: "4x Continental TS860 205/55 R16 91H",
      detail: JSON.stringify({ attribute: "load_index", required: "91H" }),
    });

    expect(loadReviewQueue(ctx.db).offerQuestions[0]?.learnableToken).toBe(
      "91H",
    );
  });

  it("offers nothing when the value is not in the title", () => {
    // A rule no offer satisfies would silently reject everything.
    const product = insertProduct();
    insertItem(product.id, {
      title: "4x Continental TS860 205/55 R16",
      detail: JSON.stringify({ attribute: "load_index", required: "94V" }),
    });

    expect(
      loadReviewQueue(ctx.db).offerQuestions[0]?.learnableToken,
    ).toBeNull();
  });

  it("offers nothing when the question is not about an attribute", () => {
    const product = insertProduct();
    insertItem(product.id, {
      rule: "unresolved-unit",
      detail: JSON.stringify({ detail: "absent-marker" }),
      bundleCount: null,
    });

    expect(
      loadReviewQueue(ctx.db).offerQuestions[0]?.learnableToken,
    ).toBeNull();
  });
});

describe("an under-specified product", () => {
  function insertVagueWithOffers(count: number) {
    const product = insertProduct(vagueSpec);
    for (let i = 0; i < count; i += 1) {
      insertItem(product.id, {
        rule: "not-discriminating",
        detail: null,
        title: `Laufschuh Modell ${i}`,
        url: `https://example.test/schuh/${i}`,
      });
    }
    return product;
  }

  it("asks once for the product, not once per offer", () => {
    // Answering these individually would be a treadmill: nothing about the
    // offer is in doubt, so the next one asks again unchanged.
    const product = insertVagueWithOffers(3);

    const queue = loadReviewQueue(ctx.db);

    expect(queue.specQuestions).toHaveLength(1);
    expect(queue.specQuestions[0]?.productId).toBe(product.id);
    expect(queue.specQuestions[0]?.reviewItemIds).toHaveLength(3);
  });

  it("keeps them out of the answerable cards", () => {
    insertVagueWithOffers(2);

    expect(loadReviewQueue(ctx.db).offerQuestions).toHaveLength(0);
  });

  it("lists the affected offers as evidence", () => {
    // So a misclassified reason is still visible rather than swallowed by a
    // product-level message.
    insertVagueWithOffers(2);

    expect(loadReviewQueue(ctx.db).specQuestions[0]?.offers).toHaveLength(2);
  });

  it("counts every open item, grouped or not", () => {
    const vague = insertVagueWithOffers(3);
    expect(vague.id).toBeGreaterThan(0);
    const tyres = insertProduct();
    insertItem(tyres.id);

    expect(loadReviewQueue(ctx.db).openCount).toBe(4);
  });

  it("groups per product, not across products", () => {
    insertVagueWithOffers(2);
    insertVagueWithOffers(2);

    expect(loadReviewQueue(ctx.db).specQuestions).toHaveLength(2);
  });
});

describe("rows that cannot be read", () => {
  it("still lists a question whose candidate is corrupt", () => {
    // One bad row must not hide every other question on the screen.
    const product = insertProduct();
    ctx.db
      .insert(reviewItems)
      .values({
        productId: product.id,
        candidateJson: "{ kaputt",
        question: "Passt das?",
        status: "open",
        createdAt: new Date(),
      })
      .run();
    insertItem(product.id);

    const queue = loadReviewQueue(ctx.db);

    expect(queue.offerQuestions).toHaveLength(2);
    expect(queue.offerQuestions.some((q) => q.price === null)).toBe(true);
  });

  it("treats an item without a stored reason as an ordinary question", () => {
    const product = insertProduct();
    insertItem(product.id, { rule: null, detail: null });

    const queue = loadReviewQueue(ctx.db);

    expect(queue.offerQuestions).toHaveLength(1);
    expect(queue.specQuestions).toHaveLength(0);
  });
});

describe("answered questions", () => {
  it("leave the open list and appear with their decision", () => {
    const product = insertProduct();
    const item = insertItem(product.id);

    resolveReviewItem(ctx.db, item.id, { decision: "rejected" });
    const queue = loadReviewQueue(ctx.db);

    expect(queue.offerQuestions).toHaveLength(0);
    expect(queue.openCount).toBe(0);
    expect(queue.answered).toHaveLength(1);
    expect(queue.answered[0]?.decision).toBe("rejected");
    expect(queue.answered[0]?.decisionLabel).toBe("Verworfen");
  });

  it("stay reachable, because a rejected offer is on no other screen", () => {
    const product = insertProduct();
    const item = insertItem(product.id);
    resolveReviewItem(ctx.db, item.id, { decision: "rejected" });

    expect(loadReviewQueue(ctx.db).answered[0]?.id).toBe(item.id);
  });
});

describe("the Soll/Ist comparison", () => {
  function comparisonOf(
    requiredAttributes: Record<string, string>,
    item: Parameters<typeof insertItem>[1],
  ) {
    const product = insertProduct({ ...tyreSpec, requiredAttributes });
    insertItem(product.id, item);
    return loadReviewQueue(ctx.db).offerQuestions[0]?.comparison ?? [];
  }

  it("lists the specification's required attributes, in German", () => {
    const rows = comparisonOf(
      { size: "205/55 R16", season: "winter" },
      { title: "4x Continental Winterreifen 205/55 R16" },
    );

    expect(rows).toEqual([
      {
        label: "Größe",
        wanted: "205/55 R16",
        found: "205/55 R16",
        state: "ok",
      },
      { label: "Saison", wanted: "Winter", found: "Winter", state: "ok" },
      {
        label: "Marke",
        wanted: "Continental, Michelin",
        found: "Continental",
        state: "ok",
      },
      { label: "Menge", wanted: "4 Stück", found: "4 Stück", state: "ok" },
    ]);
  });

  it("reads a title the way the filter reads it", () => {
    // The card used to look for the value as text. Neither of these contains
    // it, and the filter had accepted both.
    const rows = comparisonOf(
      { size: "205/55 R16", season: "all" },
      { title: "4x Continental Allwetterreifen 205/55R16" },
    );

    expect(rows[0]).toMatchObject({ found: "205/55 R16", state: "ok" });
    expect(rows[1]).toMatchObject({ found: "Ganzjahr", state: "ok" });
  });

  it("points at what the offer does not say", () => {
    const rows = comparisonOf(
      { season: "winter" },
      { title: "4x Continental TS860 205/55 R16", bundleCount: null },
    );

    expect(rows[0]).toMatchObject({
      found: "nicht angegeben",
      state: "unclear",
    });
    expect(rows.at(-1)).toMatchObject({ found: "unklar", state: "unclear" });
  });

  it("knows a used offer by the provider's mark", () => {
    const product = insertProduct({
      ...tyreSpec,
      condition: "used",
      requiredAttributes: { condition: "used" },
    });
    insertItem(product.id, { secondHand: true });

    expect(
      loadReviewQueue(ctx.db).offerQuestions[0]?.comparison[0],
    ).toMatchObject({ label: "Zustand", found: "Gebraucht", state: "ok" });
  });

  it("leaves the attribute nobody can check open, whatever the title says", () => {
    // That is the question being asked. Finding the word in the title is a
    // hint for the user, not the answer.
    const detail = JSON.stringify({ attribute: "farbe", required: "schwarz" });

    expect(
      comparisonOf({ farbe: "schwarz" }, { title: "Felge schwarz", detail })[0],
    ).toMatchObject({ label: "farbe", found: "schwarz", state: "unclear" });
  });
});
