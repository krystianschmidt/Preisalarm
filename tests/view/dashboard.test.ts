import { describe, expect, it } from "vitest";

import { makeDeltaView } from "../../src/lib/price/format";
import {
  buildDashboard,
  type DashboardFacts,
  type DashboardView,
} from "../../src/lib/view/dashboard";
import type { ProductSummary } from "../../src/lib/view/product";
import { makeSummary as summary } from "../helpers/summary";
import { normalizeSpaces } from "../helpers/text";

/**
 * `buildDashboard` is pure, so the branches are reachable directly.
 *
 * Constructing summaries by hand rather than through the database is what
 * makes the awkward states cheap to express — a product whose every offer has
 * an unresolved unit, or one tracked without a target. Both are legitimate
 * states that would need several rows each to reproduce through the database.
 */

/** A product with a comparable price and a target, above it by `gap`. */
function comparable(
  target: number,
  gap: number,
  rest: Partial<ProductSummary> = {},
) {
  const current = target + gap;
  return summary({
    currentComparisonValue: current,
    gapToTarget: gap,
    delta: makeDeltaView(current, target),
    ...rest,
  });
}

const build = (all: ProductSummary[], facts: Partial<DashboardFacts> = {}) =>
  buildDashboard(all, {
    openReviewCount: 0,
    news: [],
    problem: null,
    ...facts,
  });

const savingOf = (view: DashboardView) =>
  normalizeSpaces(view.kpis[3]?.value ?? "");

// ---------------------------------------------------------------------------
// What the saving figure actually covers
// ---------------------------------------------------------------------------

describe("the distance-to-target total", () => {
  it("sums the gap of every comparable product above its target", () => {
    const view = build([
      comparable(480, 32.4),
      comparable(279, 10.6, { id: 2 }),
    ]);

    expect(savingOf(view)).toBe("43,00 €");
  });

  it("leaves out a product already at or below its target", () => {
    const view = build([
      comparable(480, 32.4),
      comparable(279, -10, { id: 2 }),
    ]);

    expect(savingOf(view)).toBe("32,40 €");
  });

  it("leaves out a product tracked without a target", () => {
    // A legitimate, documented state: tracked, never alerting. There is no
    // gap to a target that does not exist.
    const view = build([
      comparable(480, 32.4),
      summary({ id: 2, currentComparisonValue: 199, gapToTarget: null }),
    ]);

    expect(savingOf(view)).toBe("32,40 €");
  });

  it("leaves out a product whose offers could not be attributed", () => {
    // The sharp case: this product is on screen in the attention panel at the
    // same moment it is missing from the total.
    const view = build([
      comparable(480, 32.4),
      summary({
        id: 2,
        currentComparisonValue: null,
        gapToTarget: null,
        awaitingClarification: true,
      }),
    ]);

    expect(savingOf(view)).toBe("32,40 €");
  });

  it("does not count an omitted product as a zero contribution", () => {
    // Adding it as zero would give the same sum and hide the exclusion, which
    // is the opposite of stating it.
    const withOmission = build([comparable(480, 32.4), summary({ id: 2 })]);
    const alone = build([comparable(480, 32.4)]);

    expect(savingOf(withOmission)).toBe(savingOf(alone));
    expect(withOmission.savingCoverage.counted).toBe(1);
    expect(withOmission.savingCoverage.total).toBe(2);
  });

  it("states how many products it was drawn from", () => {
    const view = build([
      comparable(480, 32.4),
      comparable(279, 5, { id: 2 }),
      summary({ id: 3 }),
    ]);

    expect(view.savingCoverage).toEqual({ counted: 2, total: 3 });
  });

  it("says so in the caption rather than implying the whole portfolio", () => {
    const partial = build([comparable(480, 32.4), summary({ id: 2 })]);

    expect(partial.kpis[3]?.caption).toContain("1");
    expect(partial.kpis[3]?.caption).toContain("2");
    // The phrase that made the claim.
    expect(partial.kpis[3]?.caption).not.toContain("allen Zielen");
  });

  it("never adds up two currencies", () => {
    // Printed with a euro sign, 32,40 € and 100 CHF used to read „132,40 €“.
    const view = build([
      comparable(480, 32.4),
      comparable(279, 5, { id: 2 }),
      comparable(900, 100, { id: 3, currency: "CHF" }),
    ]);

    expect(savingOf(view)).toBe("37,40 €");
    expect(view.savingCoverage).toEqual({ counted: 2, total: 3 });
  });

  it("is stated in the currency the products are priced in", () => {
    const francs = { currency: "CHF" };

    expect(savingOf(build([comparable(900, 100, francs)]))).toBe("100,00 CHF");
    // Also when nothing is short of its target: the zero is a price as well.
    expect(savingOf(build([comparable(900, -1, francs)]))).toBe("0,00 CHF");
  });

  it("does not qualify a figure that covers everything", () => {
    const complete = build([
      comparable(480, 32.4),
      comparable(279, 5, { id: 2 }),
    ]);

    expect(complete.savingCoverage).toEqual({ counted: 2, total: 2 });
    expect(complete.kpis[3]?.caption).not.toMatch(/von \d/);
  });
});

// ---------------------------------------------------------------------------
// The list whose failure mode is silence
// ---------------------------------------------------------------------------

describe("the attention list", () => {
  it("surfaces a product with an outstanding review", () => {
    const view = build([summary({ hasOpenReview: true })]);

    expect(view.attention).toHaveLength(1);
    expect(view.attention[0]?.reason).toBe("Frage offen");
  });

  it("leaves a price that only moved to the news", () => {
    // There is nothing to do about it, so it does not belong among what is.
    const view = build([comparable(480, 32.4, { sparklineTrend: "up" })]);

    expect(view.attention).toHaveLength(0);
  });

  it("surfaces a product whose offers could not be attributed", () => {
    const view = build([summary({ awaitingClarification: true })]);

    expect(view.attention).toHaveLength(1);
    expect(view.attention[0]?.reason).toMatch(/zuzuordnen/i);
  });

  it("gives the two reasons different wording and another place to go", () => {
    // One is answered, the other one is a description to be sharpened.
    const view = build([
      summary({ id: 1, hasOpenReview: true }),
      summary({ id: 3, awaitingClarification: true }),
    ]);

    expect(new Set(view.attention.map(({ reason }) => reason)).size).toBe(2);
    expect(view.attention.map(({ href }) => href)).toEqual([
      "/review#produkt-1",
      "/produkte/3",
    ]);
  });

  it("lists a product once per reason it actually has", () => {
    // Two reasons on one product are two things to do, not one.
    const view = build([
      summary({ hasOpenReview: true, awaitingClarification: true }),
    ]);

    expect(view.attention).toHaveLength(2);
    expect(view.attention.every((entry) => entry.productId === 1)).toBe(true);
  });

  it("is empty when nothing needs attention", () => {
    const view = build([comparable(480, -20)]);

    expect(view.attention).toHaveLength(0);
  });
});

describe("recently reached targets", () => {
  it("names the most recent first, and since when", () => {
    const reachedOn = (id: number, day: string) =>
      comparable(480, -20, { id, atTargetSince: new Date(day) });

    const view = build([
      reachedOn(1, "2025-12-30T06:00:00"),
      reachedOn(2, "2026-01-02T06:00:00"),
      comparable(480, 20, { id: 3 }),
    ]);

    expect(
      view.reachedTargets.map(({ product, since }) => [product.id, since]),
    ).toEqual([
      [2, "02.01., 06:00"],
      [1, "30.12., 06:00"],
    ]);
  });
});

describe("the rest of the summary", () => {
  it("counts active products and names how many are paused", () => {
    const view = build([summary(), summary({ id: 2, status: "paused" })]);

    expect(view.kpis[0]?.value).toBe("1");
    expect(view.kpis[0]?.caption).toContain("1");
  });

  it("says all products are active when none is paused", () => {
    expect(build([summary()]).kpis[0]?.caption).toContain("alle");
  });

  it("counts those nothing searches by itself, because they stay silent", () => {
    const onRequest = (id: number) => summary({ id, onRequestOnly: true });

    const view = build([summary(), onRequest(2), onRequest(3)]);
    expect(view.kpis[0]).toMatchObject({
      value: "3",
      caption: "2 nur auf Wunsch",
    });

    const paused = summary({ id: 4, status: "paused" });
    expect(build([summary(), onRequest(2), paused]).kpis[0]).toMatchObject({
      value: "2",
      caption: "1 nur auf Wunsch, 1 pausiert",
    });
  });

  it("reports an empty portfolio", () => {
    expect(build([]).isEmpty).toBe(true);
  });

  it("says how many are not on the short list", () => {
    const many = (count: number) =>
      Array.from({ length: count }, (_, index) => summary({ id: index + 1 }));

    expect(build(many(8))).toMatchObject({ unlisted: 0 });
    const view = build(many(11));
    expect(view.watchlist).toHaveLength(8);
    expect(view.unlisted).toBe(3);
  });

  it("leaves out what was bought, wherever it counts", () => {
    const bought = comparable(480, 30, {
      id: 2,
      status: "done",
      statusToken: "gekauft",
      atTargetSince: new Date("2027-01-02T06:00:00"),
      awaitingClarification: true,
    });
    const view = build([comparable(480, 32.4), bought]);

    expect(view.kpis[0]).toMatchObject({
      value: "1",
      caption: "alle Produkte aktiv",
    });
    expect(savingOf(view)).toBe("32,40 €");
    expect(view.attention).toEqual([]);
    expect(view.watchlist.map(({ id }) => id)).toEqual([1]);
    // But somebody who has bought everything is no newcomer.
    expect(build([bought]).isEmpty).toBe(false);
  });

  it("passes on why nothing is found at the moment", () => {
    const problem = { title: "Keine Suchen mehr übrig", text: "…" };
    expect(build([summary()], { problem }).problem).toEqual(problem);
  });
});
