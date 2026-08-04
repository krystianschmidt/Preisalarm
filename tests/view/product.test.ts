import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { pricePoints, products, reviewItems } from "../../src/db/schema";
import { toMinorUnits } from "../../src/lib/price/money";
import { serializeSpec, validateSpec } from "../../src/lib/spec";
import { buildDashboard, loadDashboard } from "../../src/lib/view/dashboard";
import { loadProductDetail } from "../../src/lib/view/detail";
import {
  buildProductSummary,
  loadProductSummaries,
  shortSpecLine,
  sparklinePath,
} from "../../src/lib/view/product";
import { comparisonValueOf } from "../../src/lib/price/stored";
import { createTempDatabase, type TempDatabase } from "../db/helpers";
import { normalizeSpaces } from "../helpers/text";

const tyreSpec = validateSpec({
  type: "category",
  title: "Winterreifen 205/55 R16",
  category: "Winterreifen",
  requiredAttributes: { size: "205/55 R16", season: "winter" },
  brandAllowlist: ["Continental", "Michelin", "Goodyear"],
  quantity: 4,
  priceThreshold: { scope: "total", amount: 480 },
  searchQueries: ["Winterreifen 205/55 R16 Continental"],
});

const sonySpec = validateSpec({
  type: "concrete",
  title: "Sony WH-1000XM5",
  category: "Kopfhörer",
  quantity: 1,
  priceThreshold: { scope: "total", amount: 279 },
  searchQueries: ["Sony WH-1000XM5"],
});

let ctx: TempDatabase;

beforeEach(() => {
  ctx = createTempDatabase();
});
afterEach(() => {
  ctx.cleanup();
});

function insertProduct(spec: typeof tyreSpec, overrides = {}) {
  return ctx.db
    .insert(products)
    .values({
      title: spec.title,
      type: spec.type,
      specJson: serializeSpec(spec),
      thresholdAmount: spec.priceThreshold
        ? toMinorUnits(spec.priceThreshold.amount)
        : null,
      thresholdScope: spec.priceThreshold?.scope ?? null,
      createdAt: new Date(),
      ...overrides,
    })
    .returning()
    .get();
}

function insertPoint(
  productId: number,
  amount: number,
  bundleCount: number | null,
  daysAgo = 0,
) {
  return ctx.db
    .insert(pricePoints)
    .values({
      productId,
      timestamp: new Date(Date.now() - daysAgo * 86_400_000),
      source: "ReifenDirekt",
      url: `https://example.test/${productId}/${amount}`,
      price: toMinorUnits(amount),
      rawTitle: "4x Continental TS860 205/55 R16",
      bundleCount,
    })
    .returning()
    .get();
}

// ---------------------------------------------------------------------------

describe("comparison basis", () => {
  it("multiplies a per-unit price by the desired quantity for a total target", () => {
    // 498 € covering four items → 124.50 per unit → 498 on the total basis.
    expect(comparisonValueOf({ price: 49800, bundleCount: 4 }, tyreSpec)).toBe(
      498,
    );
  });

  it("scales a single-item offer up to the desired quantity", () => {
    // 118 € for one tyre → four would cost 472 €, under the 480 € target.
    expect(comparisonValueOf({ price: 11800, bundleCount: 1 }, tyreSpec)).toBe(
      472,
    );
  });

  it("uses the per-unit value for a per-unit target", () => {
    const perUnitSpec = validateSpec({
      ...tyreSpec,
      priceThreshold: { scope: "per_unit", amount: 120 },
    });
    expect(
      comparisonValueOf({ price: 49800, bundleCount: 4 }, perUnitSpec),
    ).toBe(124.5);
  });

  it("returns null when the bundle count is unknown", () => {
    expect(
      comparisonValueOf({ price: 49800, bundleCount: null }, tyreSpec),
    ).toBeNull();
  });
});

describe("product summary", () => {
  it("shows the current price on the target's basis, with a unit label", () => {
    const row = insertProduct(tyreSpec);
    const points = [insertPoint(row.id, 512.4, 4)];

    const summary = buildProductSummary({ row, points, openReviewCount: 0 });

    expect(normalizeSpaces(summary.price?.formatted ?? "")).toBe("512,40 €");
    expect(summary.price?.unitLabel).toBe("für 4 Stück");
    expect(summary.delta?.targetReached).toBe(false);
    expect(summary.statusToken).toBe("aktiv");
  });

  it("marks a product below target as reached", () => {
    const row = insertProduct(sonySpec);
    const points = [insertPoint(row.id, 268.99, 1)];

    const summary = buildProductSummary({ row, points, openReviewCount: 0 });

    expect(summary.delta?.targetReached).toBe(true);
    expect(summary.statusToken).toBe("ziel");
    expect(summary.price?.unitLabel).toBeNull();
  });

  it("reports price-unknown rather than zero when there is no history", () => {
    const row = insertProduct(sonySpec);

    const summary = buildProductSummary({
      row,
      points: [],
      openReviewCount: 0,
    });

    expect(summary.price).toBeNull();
    expect(summary.delta).toBeNull();
    expect(summary.sparkline).toBeNull();
    expect(summary.awaitingClarification).toBe(false);
  });

  it("distinguishes unresolved offers from having no offers", () => {
    const row = insertProduct(tyreSpec);
    const points = [insertPoint(row.id, 124, null)];

    const summary = buildProductSummary({ row, points, openReviewCount: 0 });

    expect(summary.price).toBeNull();
    expect(summary.awaitingClarification).toBe(true);
  });

  it("takes the review status when a review is open", () => {
    const row = insertProduct(tyreSpec);
    const points = [insertPoint(row.id, 512.4, 4)];

    const summary = buildProductSummary({ row, points, openReviewCount: 1 });

    expect(summary.statusToken).toBe("review");
    expect(summary.hasOpenReview).toBe(true);
  });

  it("keeps paused ahead of every other status", () => {
    const row = insertProduct(sonySpec, { status: "paused" });
    const points = [insertPoint(row.id, 268.99, 1)];

    expect(
      buildProductSummary({ row, points, openReviewCount: 1 }).statusToken,
    ).toBe("pausiert");
  });
});

describe("sparkline", () => {
  it("needs at least two points", () => {
    expect(sparklinePath([100])).toBeNull();
    expect(sparklinePath([])).toBeNull();
  });

  it("draws a lower price higher on screen", () => {
    const path = sparklinePath([200, 100], 74, 24);
    expect(path).toBe("M0.00,0.00 L74.00,24.00");
  });
});

describe("short spec line", () => {
  it("summarises a category product", () => {
    expect(shortSpecLine(tyreSpec)).toContain("205/55 R16");
    expect(shortSpecLine(tyreSpec)).toContain("4 Stk");
  });

  it("falls back to the category for a bare spec", () => {
    expect(shortSpecLine(sonySpec)).toBe("Kopfhörer");
  });
});

describe("dashboard", () => {
  it("counts active, reached and open reviews from stored data", () => {
    const tyres = insertProduct(tyreSpec);
    insertPoint(tyres.id, 512.4, 4);

    const sony = insertProduct(sonySpec);
    insertPoint(sony.id, 268.99, 1);

    insertProduct(sonySpec, { title: "Pausiert", status: "paused" });

    ctx.db
      .insert(reviewItems)
      .values({
        productId: tyres.id,
        candidateJson: "{}",
        question: "Passt das?",
        createdAt: new Date(),
      })
      .run();

    const summaries = loadProductSummaries(ctx.db);
    const view = buildDashboard(summaries, 1);

    expect(view.kpis[0]?.value).toBe("2"); // active
    expect(view.kpis[1]?.value).toBe("1"); // reached target
    expect(view.kpis[2]?.value).toBe("1"); // open reviews
  });

  it("excludes reached products from the saving potential", () => {
    const tyres = insertProduct(tyreSpec);
    insertPoint(tyres.id, 512.4, 4); // 32,40 € above target

    const sony = insertProduct(sonySpec);
    insertPoint(sony.id, 268.99, 1); // already reached — contributes nothing

    const view = buildDashboard(loadProductSummaries(ctx.db), 0);
    const potential = normalizeSpaces(view.kpis[3]?.value ?? "");

    expect(potential).toBe("32,40 €");
  });

  it("reports an empty portfolio", () => {
    expect(buildDashboard([], 0).isEmpty).toBe(true);
  });

  it("reads the open review count from the database", () => {
    // The one thing `buildDashboard` cannot verify: every test above hands it
    // a count, so a wiring mistake — querying the wrong status, or forgetting
    // to query — would pass all of them and show zero on screen.
    const tyres = insertProduct(tyreSpec);
    insertPoint(tyres.id, 512.4, 4);

    ctx.db
      .insert(reviewItems)
      .values([
        {
          productId: tyres.id,
          candidateJson: "{}",
          question: "Passt das?",
          status: "open",
          createdAt: new Date(),
        },
        {
          productId: tyres.id,
          candidateJson: "{}",
          question: "Und das?",
          status: "resolved",
          createdAt: new Date(),
        },
      ])
      .run();

    // One open, one answered: an answered question is not outstanding work.
    expect(loadDashboard(ctx.db).kpis[2]?.value).toBe("1");
  });
});

describe("detail view", () => {
  it("shows the complete stored specification without promoting descriptions", () => {
    const spec = validateSpec({
      ...tyreSpec,
      optionalAttributes: { load_index: "91", laufrichtung: "ja" },
      searchQueries: [
        "Winterreifen 205/55 R16 Continental",
        "Michelin 205/55 R16 Winterreifen",
      ],
      matchRules: {
        mustInclude: ["R16", "91H"],
        mustMatchBrand: true,
      },
    });
    const row = insertProduct(spec);

    ctx.db
      .insert(reviewItems)
      .values({
        productId: row.id,
        candidateJson: "{}",
        question: "Soll 91H künftig verpflichtend sein?",
        status: "resolved",
        decision: "confirmed",
        decidedAt: new Date(),
        learnedToken: "91H",
        createdAt: new Date(),
      })
      .run();

    const entries = loadProductDetail(ctx.db, row.id)?.spec ?? [];
    const valueOf = (label: string) =>
      entries.find((entry) => entry.label === label);

    expect(valueOf("Größe")?.value).toBe("205/55 R16");
    expect(valueOf("Größe")?.note).toBeUndefined();
    expect(valueOf("Weitere Merkmale")).toEqual({
      label: "Weitere Merkmale",
      value: "Lastindex: 91 · laufrichtung: ja",
      note: "Beschreibend, nicht geprüft",
    });
    expect(valueOf("Suchanfragen")?.value).toBe(
      "Winterreifen 205/55 R16 Continental · Michelin 205/55 R16 Winterreifen",
    );
    expect(valueOf("Pflichtbegriffe")?.value).toBe("R16, 91H");
    expect(valueOf("Marke muss passen")?.value).toBe("ja");
    expect(valueOf("Davon aus Reviews")?.value).toBe("91H");
    expect(valueOf("Davon aus Reviews")?.value).not.toContain("R16");
  });

  it("does not fabricate an optional-attribute group", () => {
    const row = insertProduct(sonySpec);
    const entries = loadProductDetail(ctx.db, row.id)?.spec ?? [];

    expect(
      entries.find((entry) => entry.label === "Weitere Merkmale"),
    ).toBeUndefined();
    expect(entries.every((entry) => entry.note === undefined)).toBe(true);
  });

  it("plots the chart on the same basis as the target line", () => {
    const row = insertProduct(tyreSpec);
    insertPoint(row.id, 545, 4, 2);
    insertPoint(row.id, 512.4, 4, 1);

    const detail = loadProductDetail(ctx.db, row.id);

    expect(detail).not.toBeNull();
    expect(detail?.chart.targetValue).toBe(480);
    expect(detail?.chart.points.map((p) => p.value)).toEqual([545, 512.4]);
    expect(detail?.chart.tooFewPoints).toBe(false);
  });

  it("gives every monetary key figure its unit", () => {
    // The KPI row had no test at all, which is how it came to print
    // „Bester Preis 5,49 €" beside „Preisziel 4,50 €" for a product wanting
    // six — two amounts on different bases, neither saying which.
    const perUnit = validateSpec({
      type: "category",
      title: "LED-Lampen E27",
      category: "Leuchtmittel",
      quantity: 6,
      priceThreshold: { scope: "per_unit", amount: 4.5 },
      searchQueries: ["LED E27"],
    });
    const row = insertProduct(perUnit);
    insertPoint(row.id, 6.49 * 6, 6, 2);
    insertPoint(row.id, 5.49 * 6, 6, 1);

    const figures = loadProductDetail(ctx.db, row.id)?.keyFigures ?? [];
    const prices = figures.filter((figure) => figure.kind === "price");

    expect(prices.length).toBeGreaterThan(0);
    for (const figure of prices) {
      expect(figure.view?.unitLabel, `${figure.label} has no unit`).toBe(
        "pro Stück",
      );
    }
  });

  it("says a product has no target rather than showing a dash", () => {
    // „—" is what an unknown value looks like. A product tracked without a
    // target is a decision, not a gap, and the KPI row used to render both
    // identically.
    const noTarget = validateSpec({
      type: "concrete",
      title: "Ohne Ziel",
      category: "Test",
      searchQueries: ["x"],
    });
    const row = insertProduct(noTarget);
    insertPoint(row.id, 159.9, 1);

    const figures = loadProductDetail(ctx.db, row.id)?.keyFigures ?? [];
    const target = figures.find((figure) => figure.label === "Preisziel");
    const delta = figures.find((figure) => figure.label === "Delta zum Ziel");

    expect(target?.kind).toBe("price");
    expect(target?.kind === "price" && target.emptyLabel).toBe("kein Ziel");
    // The delta is absent for the same reason, and says so rather than
    // leaving the reader to infer it from the cell next door.
    expect(delta?.kind === "text" && delta.value).toBe("kein Ziel");
  });

  it("distinguishes an unmeasured product from one without a target", () => {
    // The two absences look the same and mean different things: one needs
    // patience, the other is how the product was configured.
    const row = insertProduct(tyreSpec); // has a target, no price points

    const figures = loadProductDetail(ctx.db, row.id)?.keyFigures ?? [];
    const best = figures.find((figure) => figure.label === "Bester Preis");
    const delta = figures.find((figure) => figure.label === "Delta zum Ziel");

    expect(best?.kind === "price" && best.view).toBeNull();
    // Asserted as a distinction, not as a particular word. The label used to
    // be a fixed "noch nicht gemessen" for every unmeasured product; it now
    // says which of four situations applies, and this product — never reached
    // by a run — is "noch nicht gesucht". What the test is for is that it does
    // not read as the configured absence next door.
    expect(best?.kind === "price" && best.emptyLabel).not.toBe("kein Ziel");
    expect(delta?.kind === "text" && delta.value).not.toBe("kein Ziel");
    expect(best?.kind === "price" && best.emptyLabel).toBe(
      "noch nicht gesucht",
    );
  });

  it("carries the unit into the chart's target label", () => {
    const row = insertProduct(tyreSpec);
    insertPoint(row.id, 545, 4, 2);
    insertPoint(row.id, 512.4, 4, 1);

    // Drawn into an SVG, so it is a string — built from the paired value, not
    // concatenated, which is where the label would get left off.
    expect(loadProductDetail(ctx.db, row.id)?.chart.targetLabel).toContain(
      "für 4 Stück",
    );
  });

  it("gives a percentage no unit to carry", () => {
    // The discriminant is what keeps a non-price out of the price branch.
    const row = insertProduct(tyreSpec);
    insertPoint(row.id, 512.4, 4);

    const figures = loadProductDetail(ctx.db, row.id)?.keyFigures ?? [];
    const delta = figures.find((figure) => figure.label === "Delta zum Ziel");

    expect(delta?.kind).toBe("text");
  });

  it("flags too little history for a line", () => {
    const row = insertProduct(tyreSpec);
    insertPoint(row.id, 512.4, 4);

    expect(loadProductDetail(ctx.db, row.id)?.chart.tooFewPoints).toBe(true);
  });

  it("omits the target line for a product without a threshold", () => {
    const noTarget = validateSpec({
      type: "concrete",
      title: "Ohne Ziel",
      category: "Test",
      searchQueries: ["x"],
    });
    const row = insertProduct(noTarget);
    insertPoint(row.id, 50, 1, 2);
    insertPoint(row.id, 40, 1, 1);

    const detail = loadProductDetail(ctx.db, row.id);

    expect(detail?.chart.targetValue).toBeNull();
    expect(detail?.summary.delta).toBeNull();
  });

  it("presents an unresolved offer as needing review with no price", () => {
    const row = insertProduct(tyreSpec);
    insertPoint(row.id, 124, null);

    const offer = loadProductDetail(ctx.db, row.id)?.offers[0];

    expect(offer?.matchState).toBe("needs-review");
    expect(offer?.price).toBeNull();
    expect(offer?.reviewReason).toBeTruthy();
  });

  it("labels an offer with its own bundle count", () => {
    const row = insertProduct(tyreSpec);
    insertPoint(row.id, 240, 2);

    const offer = loadProductDetail(ctx.db, row.id)?.offers[0];

    expect(offer?.price?.unitLabel).toBe("2 Stück im Angebot");
    expect(offer?.quantityMismatch).toBe(true);
  });

  it("returns null for an unknown product", () => {
    expect(loadProductDetail(ctx.db, 9999)).toBeNull();
  });
});

describe("review reason reflects the actual cause", () => {
  function insertUnresolvedPoint(
    productId: number,
    reason: string | null,
    price = 129,
  ) {
    return ctx.db
      .insert(pricePoints)
      .values({
        productId,
        timestamp: new Date(),
        source: "Reifen24",
        url: `https://example.test/${reason ?? "legacy"}`,
        price: toMinorUnits(price),
        rawTitle: "Continental TS860 205/55 R16 91H",
        bundleCount: null,
        unresolvedReason: reason,
      })
      .returning()
      .get();
  }

  it("names conflicting quantity information, not an absent marker", () => {
    const row = insertProduct(tyreSpec);
    insertUnresolvedPoint(row.id, "conflicting-markers");

    const offer = loadProductDetail(ctx.db, row.id)?.offers[0];

    expect(offer?.matchState).toBe("needs-review");
    expect(offer?.reviewReason).toContain("Widersprüchliche");
    // The defect: every unresolved offer reported this instead.
    expect(offer?.reviewReason).not.toContain("pro Stück oder pro Satz");
  });

  it("names a missing price rather than an unclear unit", () => {
    const row = insertProduct(tyreSpec);
    insertUnresolvedPoint(row.id, "missing-price");

    const offer = loadProductDetail(ctx.db, row.id)?.offers[0];

    expect(offer?.reviewReason).toContain("Kein Preis");
    expect(offer?.reviewReason).not.toContain("pro Stück oder pro Satz");
  });

  it("still reports the absent-marker case correctly", () => {
    const row = insertProduct(tyreSpec);
    insertUnresolvedPoint(row.id, "absent-marker");

    expect(
      loadProductDetail(ctx.db, row.id)?.offers[0]?.reviewReason,
    ).toContain("pro Stück oder pro Satz");
  });

  it("says so plainly for a row written before the column existed", () => {
    const row = insertProduct(tyreSpec);
    insertUnresolvedPoint(row.id, null);

    const offer = loadProductDetail(ctx.db, row.id)?.offers[0];

    // Not a guess, and not silence.
    expect(offer?.reviewReason).toBe("Grund nicht aufgezeichnet");
  });

  it("distinguishes two offers that failed for different reasons", () => {
    const row = insertProduct(tyreSpec);
    insertUnresolvedPoint(row.id, "conflicting-markers", 129);
    insertUnresolvedPoint(row.id, "implausible-count", 268);

    const reasons = loadProductDetail(ctx.db, row.id)?.offers.map(
      (o) => o.reviewReason,
    );

    expect(new Set(reasons).size).toBe(2);
  });
});
