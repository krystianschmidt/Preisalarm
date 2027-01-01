import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { disregardPricePoint } from "../../src/db/decisions";
import { pricePoints, products, reviewItems } from "../../src/db/schema";
import { writeSetting } from "../../src/db/settings";
import { toMinorUnits } from "../../src/lib/price/money";
import { serializeSpec, validateSpec } from "../../src/lib/spec";
import { loadDashboard } from "../../src/lib/view/dashboard";
import { loadProductDetail } from "../../src/lib/view/detail";
import {
  buildProductSummary,
  loadProductSummaries,
  shortSpecLine,
  formatMoment,
} from "../../src/lib/view/product";
import { sparklinePath } from "../../src/lib/ui/sparkline";
import { comparisonValueOf } from "../../src/lib/price/stored";
import { createTempDatabase, type TempDatabase } from "../db/helpers";
import { euroOffer, find, track } from "../helpers/finds";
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

/** One run: every offer it recorded carries the same timestamp. */
function insertRun(
  productId: number,
  daysAgo: number,
  offers: Array<{ amount: number; bundleCount?: number; merchant?: string }>,
) {
  const timestamp = new Date(Date.now() - daysAgo * 86_400_000);
  return offers.map(({ amount, bundleCount = 4, merchant = "ReifenDirekt" }) =>
    ctx.db
      .insert(pricePoints)
      .values({
        productId,
        timestamp,
        source: merchant,
        url: `https://example.test/${productId}/${merchant}`,
        price: toMinorUnits(amount),
        rawTitle: "4x Continental TS860 205/55 R16",
        bundleCount,
      })
      .returning()
      .get(),
  );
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

  it("says how often a product is searched", () => {
    const rhythm = (overrides: object) => {
      const { id } = insertProduct(sonySpec, overrides);
      return loadProductSummaries(ctx.db, {}).find((entry) => entry.id === id)
        ?.rhythm;
    };

    expect(rhythm({})).toBe("täglich");
    expect(rhythm({ searchInterval: "weekly" })).toBe("wöchentlich");
    expect(rhythm({ searchInterval: "manual" })).toBe("nur auf Wunsch");
    // Nothing searches these at all, and their state says so.
    for (const status of ["paused", "done"]) {
      expect(rhythm({ searchInterval: "manual", status })).toBeNull();
    }

    // With the times that are set, not with what applied before.
    writeSetting(ctx.db, "schedule", { times: ["06:00", "18:00"] });
    expect(rhythm({})).toBe("2× täglich");
    expect(rhythm({ searchInterval: "daily" })).toBe("täglich");
  });

  it("says beside the messages when none comes by itself", () => {
    const onRequestOnly = (overrides: object) => {
      const { id } = insertProduct(sonySpec, overrides);
      return loadProductDetail(ctx.db, id)?.alert.onRequestOnly;
    };

    expect(onRequestOnly({ searchInterval: "weekly" })).toBe(false);
    expect(onRequestOnly({ searchInterval: "manual" })).toBe(true);
    expect(onRequestOnly({ searchInterval: "manual", status: "paused" })).toBe(
      false,
    );
  });

  it("knows whether a message can be about an advertisement", () => {
    const searchesAds = (sources: object) =>
      loadProductDetail(
        ctx.db,
        insertProduct(validateSpec({ ...sonySpec, sources })).id,
      )?.alert.searchesAds;

    expect(searchesAds({})).toBe(false);
    expect(searchesAds({ classifieds: true })).toBe(true);
  });

  it("keeps paused ahead of every other status", () => {
    const row = insertProduct(sonySpec, { status: "paused" });
    const points = [insertPoint(row.id, 268.99, 1)];

    expect(
      buildProductSummary({ row, points, openReviewCount: 1 }).statusToken,
    ).toBe("pausiert");
  });
});

describe("a run with several offers", () => {
  it("costs what its cheapest offer costs", () => {
    // Every point of a run carries the same timestamp, so "the newest" was
    // whichever offer the provider listed last — here the most expensive one.
    const row = insertProduct(tyreSpec);
    const points = insertRun(row.id, 0, [
      { amount: 498, merchant: "Reifen24" },
      { amount: 459, merchant: "PneuStore" },
      { amount: 512, merchant: "ReifenDirekt" },
    ]);

    const summary = buildProductSummary({ row, points, openReviewCount: 0 });

    expect(normalizeSpaces(summary.price?.formatted ?? "")).toBe("459,00 €");
    expect(summary.currentComparisonValue).toBe(459);
    expect(summary.delta?.targetReached).toBe(true);
    expect(summary.statusToken).toBe("ziel");
  });

  it("does not draw its merchants as a price movement", () => {
    // Two runs at an unchanged best price are flat. Plotting every offer drew
    // the spread between merchants as if the price had gone up and down.
    const row = insertProduct(tyreSpec);
    const points = [
      ...insertRun(row.id, 1, [{ amount: 459 }, { amount: 512 }]),
      ...insertRun(row.id, 0, [{ amount: 459 }, { amount: 540 }]),
    ];

    const summary = buildProductSummary({ row, points, openReviewCount: 0 });

    expect(summary.sparkline).toBe(sparklinePath([459, 459]));
    expect(summary.sparklineTrend).toBeNull();
  });

  it("is one point in the chart", () => {
    const row = insertProduct(tyreSpec);
    insertRun(row.id, 2, [{ amount: 545 }, { amount: 560 }]);
    insertRun(row.id, 1, [{ amount: 530 }, { amount: 512.4 }]);

    const detail = loadProductDetail(ctx.db, row.id);

    expect(detail?.chart.points.map((p) => p.value)).toEqual([545, 512.4]);
  });

  it("is not yet a history, however many offers it found", () => {
    // Five offers at one moment are one measurement of the price. A line
    // through them would show a course that never happened.
    const row = insertProduct(tyreSpec);
    insertRun(row.id, 0, [{ amount: 545 }, { amount: 530 }, { amount: 512 }]);

    expect(loadProductDetail(ctx.db, row.id)?.chart.tooFewPoints).toBe(true);
  });

  it("agrees between the list, the detail screen and the dashboard", () => {
    const row = insertProduct(tyreSpec);
    insertRun(row.id, 0, [{ amount: 500 }, { amount: 540 }]);

    const listed = loadProductSummaries(ctx.db)[0];
    const figures = loadProductDetail(ctx.db, row.id)?.keyFigures ?? [];
    const best = figures.find((figure) => figure.label === "Bester Preis");

    expect(listed?.currentComparisonValue).toBe(500);
    expect(best?.kind === "price" && best.view?.formatted).toBe(
      listed?.price?.formatted,
    );
    // 20 € above the target of 480 €, not 60 €.
    expect(normalizeSpaces(loadDashboard(ctx.db).kpis[3]?.value ?? "")).toBe(
      "20,00 €",
    );
  });
});

describe("what the list says about the price", () => {
  const summaryOf = (row: ReturnType<typeof insertProduct>) =>
    loadProductSummaries(ctx.db).find((summary) => summary.id === row.id)!;

  it("measures the gap for everything the user wants to buy", () => {
    // 5,49 € against 4,50 € is 99 cents a bulb, and six are to be bought.
    const bulbs = insertProduct(
      validateSpec({
        ...tyreSpec,
        title: "LED-Lampen",
        quantity: 6,
        priceThreshold: { scope: "per_unit", amount: 4.5 },
      }),
    );
    insertPoint(bulbs.id, 32.94, 6);

    expect(summaryOf(bulbs).gapToTarget).toBeCloseTo(5.94, 5);
    expect(normalizeSpaces(loadDashboard(ctx.db).kpis[3]?.value ?? "")).toBe(
      "5,94 €",
    );
  });

  it("has no gap without a price or without a target", () => {
    const unmeasured = insertProduct(tyreSpec);
    const { priceThreshold: _, ...withoutTarget } = tyreSpec;
    const untargeted = insertProduct(validateSpec(withoutTarget));
    insertPoint(untargeted.id, 512, 4);

    expect(summaryOf(unmeasured).gapToTarget).toBeNull();
    expect(summaryOf(untargeted).gapToTarget).toBeNull();
  });

  it("draws the trend from the first measurement to the last", () => {
    const row = insertProduct(tyreSpec);
    insertPoint(row.id, 500, 4, 2);
    insertPoint(row.id, 560, 4, 1);
    insertPoint(row.id, 550, 4, 0);

    expect(summaryOf(row).sparklineTrend).toBe("up");
  });

  it("knows since when the price has been at or below the target", () => {
    const row = insertProduct(tyreSpec);
    insertPoint(row.id, 470, 4, 4);
    insertPoint(row.id, 500, 4, 3);
    const reached = insertPoint(row.id, 480, 4, 2);
    insertPoint(row.id, 475, 4, 0);

    // Not day 4: it went above the target in between.
    expect(summaryOf(row).atTargetSince).toEqual(reached.timestamp);
  });

  it("does not count from a target it left again", () => {
    const row = insertProduct(tyreSpec);
    insertPoint(row.id, 470, 4, 1);
    insertPoint(row.id, 500, 4, 0);

    expect(summaryOf(row).atTargetSince).toBeNull();
  });

  it("says when the price was measured", () => {
    const row = insertProduct(tyreSpec);
    insertPoint(row.id, 512, 4, 2);
    const last = insertPoint(row.id, 512, 4, 1);

    expect(summaryOf(row).lastMeasuredAt).toEqual(last.timestamp);
    expect(summaryOf(row).measuredLabel).toBe(formatMoment(last.timestamp));
  });

  it("says a withdrawn measurement was withdrawn, not that nobody searched", () => {
    const row = insertProduct(tyreSpec);
    const point = insertPoint(row.id, 89, 4);
    disregardPricePoint(ctx.db, row.id, point.id, "wrong-product");

    const detail = loadProductDetail(ctx.db, row.id);
    const best = detail?.keyFigures.find(
      (figure) => figure.label === "Bester Preis",
    );

    expect(summaryOf(row).measuredLabel).toBe("Messung verworfen");
    // Opening the product must not tell a different story.
    expect(best?.kind === "price" && best.emptyLabel).toBe("Messung verworfen");
  });
});

describe("sparkline", () => {
  it("needs at least two points", () => {
    expect(sparklinePath([100])).toBeNull();
    expect(sparklinePath([])).toBeNull();
  });

  it("falls when the price falls", () => {
    const path = sparklinePath([200, 100]);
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

    const view = loadDashboard(ctx.db);

    expect(view.kpis[0]?.value).toBe("2"); // active
    expect(view.kpis[1]?.value).toBe("1"); // reached target
    expect(view.kpis[2]?.value).toBe("1"); // open reviews
  });

  it("excludes reached products from the saving potential", () => {
    const tyres = insertProduct(tyreSpec);
    insertPoint(tyres.id, 512.4, 4); // 32,40 € above target

    const sony = insertProduct(sonySpec);
    insertPoint(sony.id, 268.99, 1); // already reached — contributes nothing

    const view = loadDashboard(ctx.db);
    const potential = normalizeSpaces(view.kpis[3]?.value ?? "");

    expect(potential).toBe("32,40 €");
  });

  it("reports an empty portfolio", () => {
    expect(loadDashboard(ctx.db).isEmpty).toBe(true);
  });

  it("counts open questions only, not the answered ones", () => {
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
      value: "Lastindex: 91 · Laufrichtung: ja",
      note: "Liest nur die KI-Hilfe",
    });
    expect(valueOf("Suchanfragen")?.value).toBe(
      "Winterreifen 205/55 R16 Continental · Michelin 205/55 R16 Winterreifen",
    );
    expect(valueOf("Muss im Titel stehen")?.value).toBe("R16, 91H");
    expect(valueOf("Marken")?.note).toBe("Andere fallen weg");
    expect(valueOf("Davon aus Antworten")?.value).toBe("91H");
    expect(valueOf("Davon aus Antworten")?.value).not.toContain("R16");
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
    const delta = figures.find((figure) => figure.label === "Abstand zum Ziel");

    expect(target?.kind).toBe("price");
    expect(target?.kind === "price" && target.emptyLabel).toBe("kein Ziel");
    // The delta is absent for the same reason, and says so rather than
    // leaving the reader to infer it from the cell next door.
    expect(delta).toMatchObject({ value: null, emptyLabel: "kein Ziel" });
  });

  it("distinguishes an unmeasured product from one without a target", () => {
    // The two absences look the same and mean different things: one needs
    // patience, the other is how the product was configured.
    const row = insertProduct(tyreSpec); // has a target, no price points

    const figures = loadProductDetail(ctx.db, row.id)?.keyFigures ?? [];
    const best = figures.find((figure) => figure.label === "Bester Preis");
    const delta = figures.find((figure) => figure.label === "Abstand zum Ziel");

    expect(best?.kind === "price" && best.view).toBeNull();
    // Asserted as a distinction, not as a particular word. The label used to
    // be a fixed "noch nicht gemessen" for every unmeasured product; it now
    // says which of four situations applies, and this product — never reached
    // by a run — is "noch nicht gesucht". What the test is for is that it does
    // not read as the configured absence next door.
    expect(best?.kind === "price" && best.emptyLabel).not.toBe("kein Ziel");
    expect(delta).toMatchObject({
      value: null,
      emptyLabel: "noch nicht gesucht",
    });
    expect(best?.kind === "price" && best.emptyLabel).toBe(
      "noch nicht gesucht",
    );
  });

  it("prepares what the chart says about a point, in the product's currency", () => {
    // The tooltip used to print a bare number followed by „€", whatever the
    // product was priced in and however many pieces it covered.
    const row = insertProduct(tyreSpec, { currency: "CHF" });
    insertPoint(row.id, 545, 4, 1);
    insertPoint(row.id, 1512.4, 4, 0);

    const chart = loadProductDetail(ctx.db, row.id)!.chart;

    expect(chart.points.map((point) => normalizeSpaces(point.price))).toEqual([
      "545,00 CHF für 4 Stück",
      "1.512,40 CHF für 4 Stück",
    ]);
    expect(chart.currencySymbol).toBe("CHF");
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
    const delta = figures.find((figure) => figure.label === "Abstand zum Ziel");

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

  it("dates the best price, which may be older than the last run", () => {
    const row = insertProduct(tyreSpec);
    const point = insertPoint(row.id, 480, 4, 12);

    const [best, target] = loadProductDetail(ctx.db, row.id)?.keyFigures ?? [];

    expect(best).toMatchObject({
      label: "Bester Preis",
      note: `Stand ${formatMoment(point.timestamp)}`,
    });
    expect(target).not.toHaveProperty("note");
  });

  it("says beside the target what has to be reckoned with", () => {
    const { matchRules } = sonySpec;
    const id = track(ctx.db, {
      ...sonySpec,
      matchRules: { ...matchRules, mustInclude: ["WH-1000XM5"] },
    });
    const target = () =>
      loadProductDetail(ctx.db, id)?.keyFigures.find(
        ({ label }) => label === "Preisziel",
      );
    const offer = (price: number) =>
      euroOffer("Sony WH-1000XM5", price, { merchant: `Shop ${price}` });

    find(ctx.db, id, [offer(330), offer(340), offer(349), offer(355)]);
    expect(target()).not.toHaveProperty("note");

    find(ctx.db, id, [offer(369)]);
    const figure = target();
    expect(figure?.kind === "price" && normalizeSpaces(figure.note ?? "")).toBe(
      "Üblich sind etwa 349,00 €",
    );
  });

  it("returns null for an unknown product", () => {
    expect(loadProductDetail(ctx.db, 9999)).toBeNull();
  });
});

describe("why a measurement gives no price", () => {
  function insertUnresolvedPoint(
    productId: number,
    reason: string | null,
    price = 129,
  ) {
    return ctx.db
      .insert(pricePoints)
      .values({
        productId,
        timestamp: new Date("2026-07-30T06:00:00"),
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

  const latest = (productId: number) =>
    loadProductDetail(ctx.db, productId)?.measurements.latest ?? [];

  it("names conflicting quantity information, not an absent marker", () => {
    const row = insertProduct(tyreSpec);
    insertUnresolvedPoint(row.id, "conflicting-markers");

    const [measurement] = latest(row.id);

    expect(measurement?.state).toBe("unreadable");
    expect(measurement?.unreadable).toContain("Widersprüchliche");
    // The defect: every unresolved offer reported this instead.
    expect(measurement?.unreadable).not.toContain("pro Stück oder pro Satz");
  });

  it("names a missing price rather than an unclear unit", () => {
    const row = insertProduct(tyreSpec);
    insertUnresolvedPoint(row.id, "missing-price");

    const [measurement] = latest(row.id);

    expect(measurement?.unreadable).toContain("Kein Preis");
    expect(measurement?.unreadable).not.toContain("pro Stück oder pro Satz");
  });

  it("still reports the absent-marker case correctly", () => {
    const row = insertProduct(tyreSpec);
    insertUnresolvedPoint(row.id, "absent-marker");

    expect(latest(row.id)[0]?.unreadable).toContain("pro Stück oder pro Satz");
  });

  it("says so plainly for a row written before the column existed", () => {
    const row = insertProduct(tyreSpec);
    insertUnresolvedPoint(row.id, null);

    // Not a guess, and not silence.
    expect(latest(row.id)[0]?.unreadable).toBe("Grund nicht aufgezeichnet");
  });

  it("distinguishes two offers that failed for different reasons", () => {
    const row = insertProduct(tyreSpec);
    insertUnresolvedPoint(row.id, "conflicting-markers", 129);
    insertUnresolvedPoint(row.id, "implausible-count", 268);

    const reasons = latest(row.id).map((measurement) => measurement.unreadable);

    expect(new Set(reasons).size).toBe(2);
  });
});
