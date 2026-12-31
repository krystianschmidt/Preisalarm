import { describe, expect, it } from "vitest";

import { makeDeltaView } from "../../src/lib/price/format";
import { buildDashboard } from "../../src/lib/view/dashboard";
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

const savingOf = (view: ReturnType<typeof buildDashboard>) =>
  normalizeSpaces(view.kpis[3]?.value ?? "");

// ---------------------------------------------------------------------------
// What the saving figure actually covers
// ---------------------------------------------------------------------------

describe("the distance-to-target total", () => {
  it("sums the gap of every comparable product above its target", () => {
    const view = buildDashboard(
      [comparable(480, 32.4), comparable(279, 10.6, { id: 2 })],
      0,
    );

    expect(savingOf(view)).toBe("43,00 €");
  });

  it("leaves out a product already at or below its target", () => {
    const view = buildDashboard(
      [comparable(480, 32.4), comparable(279, -10, { id: 2 })],
      0,
    );

    expect(savingOf(view)).toBe("32,40 €");
  });

  it("leaves out a product tracked without a target", () => {
    // A legitimate, documented state: tracked, never alerting. There is no
    // gap to a target that does not exist.
    const view = buildDashboard(
      [
        comparable(480, 32.4),
        summary({ id: 2, currentComparisonValue: 199, gapToTarget: null }),
      ],
      0,
    );

    expect(savingOf(view)).toBe("32,40 €");
  });

  it("leaves out a product whose offers could not be attributed", () => {
    // The sharp case: this product is on screen in the attention panel at the
    // same moment it is missing from the total.
    const view = buildDashboard(
      [
        comparable(480, 32.4),
        summary({
          id: 2,
          currentComparisonValue: null,
          gapToTarget: null,
          awaitingClarification: true,
        }),
      ],
      0,
    );

    expect(savingOf(view)).toBe("32,40 €");
  });

  it("does not count an omitted product as a zero contribution", () => {
    // Adding it as zero would give the same sum and hide the exclusion, which
    // is the opposite of stating it.
    const withOmission = buildDashboard(
      [comparable(480, 32.4), summary({ id: 2 })],
      0,
    );
    const alone = buildDashboard([comparable(480, 32.4)], 0);

    expect(savingOf(withOmission)).toBe(savingOf(alone));
    expect(withOmission.savingCoverage.counted).toBe(1);
    expect(withOmission.savingCoverage.total).toBe(2);
  });

  it("states how many products it was drawn from", () => {
    const view = buildDashboard(
      [
        comparable(480, 32.4),
        comparable(279, 5, { id: 2 }),
        summary({ id: 3 }),
      ],
      0,
    );

    expect(view.savingCoverage).toEqual({ counted: 2, total: 3 });
  });

  it("says so in the caption rather than implying the whole portfolio", () => {
    const partial = buildDashboard(
      [comparable(480, 32.4), summary({ id: 2 })],
      0,
    );

    expect(partial.kpis[3]?.caption).toContain("1");
    expect(partial.kpis[3]?.caption).toContain("2");
    // The phrase that made the claim.
    expect(partial.kpis[3]?.caption).not.toContain("allen Zielen");
  });

  it("never adds up two currencies", () => {
    // Printed with a euro sign, 32,40 € and 100 CHF used to read „132,40 €“.
    const view = buildDashboard(
      [
        comparable(480, 32.4),
        comparable(279, 5, { id: 2 }),
        comparable(900, 100, { id: 3, currency: "CHF" }),
      ],
      0,
    );

    expect(savingOf(view)).toBe("37,40 €");
    expect(view.savingCoverage).toEqual({ counted: 2, total: 3 });
  });

  it("is stated in the currency the products are priced in", () => {
    const francs = { currency: "CHF" };

    expect(savingOf(buildDashboard([comparable(900, 100, francs)], 0))).toBe(
      "100,00 CHF",
    );
    // Also when nothing is short of its target: the zero is a price as well.
    expect(savingOf(buildDashboard([comparable(900, -1, francs)], 0))).toBe(
      "0,00 CHF",
    );
  });

  it("does not qualify a figure that covers everything", () => {
    const complete = buildDashboard(
      [comparable(480, 32.4), comparable(279, 5, { id: 2 })],
      0,
    );

    expect(complete.savingCoverage).toEqual({ counted: 2, total: 2 });
    expect(complete.kpis[3]?.caption).not.toMatch(/von \d/);
  });
});

// ---------------------------------------------------------------------------
// The list whose failure mode is silence
// ---------------------------------------------------------------------------

describe("the attention list", () => {
  it("surfaces a product with an outstanding review", () => {
    const view = buildDashboard([summary({ hasOpenReview: true })], 1);

    expect(view.attention).toHaveLength(1);
    expect(view.attention[0]?.reason).toMatch(/prüfung/i);
  });

  it("surfaces a product whose price has risen", () => {
    const view = buildDashboard(
      [comparable(480, 32.4, { priceRose: true })],
      0,
    );

    expect(view.attention).toHaveLength(1);
    expect(view.attention[0]?.reason).toMatch(/gestiegen/i);
  });

  it("does not call an old rise news", () => {
    // Dearer than on the first day, unchanged or falling since: the line in
    // the list says so, but there is nothing to react to.
    const view = buildDashboard(
      [comparable(480, 32.4, { sparklineTrend: "up", priceRose: false })],
      0,
    );

    expect(view.attention).toHaveLength(0);
  });

  it("does not report a paused product's last rise forever", () => {
    // Nobody measures it any more, so the entry could never go away.
    const view = buildDashboard(
      [comparable(480, 32.4, { priceRose: true, status: "paused" })],
      0,
    );

    expect(view.attention).toHaveLength(0);
  });

  it("states the distance to target with a risen price when one is known", () => {
    const view = buildDashboard(
      [comparable(480, 32.4, { priceRose: true })],
      0,
    );

    // The delta is what turns "it rose" into "and it is this far off".
    expect(view.attention[0]?.reason).toMatch(/%/);
  });

  it("does not surface a risen price that is still at or below target", () => {
    // Nothing needs attention: the target is met, whichever way it moved.
    const view = buildDashboard([comparable(480, -20, { priceRose: true })], 0);

    expect(view.attention).toHaveLength(0);
  });

  it("surfaces a product whose offers could not be attributed", () => {
    const view = buildDashboard([summary({ awaitingClarification: true })], 0);

    expect(view.attention).toHaveLength(1);
    expect(view.attention[0]?.reason).toMatch(/zuzuordnen/i);
  });

  it("gives the three reasons different wording", () => {
    // They call for different responses — answer a review, watch a price,
    // sharpen a specification. Shared wording would be a defect.
    const view = buildDashboard(
      [
        summary({ id: 1, hasOpenReview: true }),
        comparable(480, 32.4, { id: 2, priceRose: true }),
        summary({ id: 3, awaitingClarification: true }),
      ],
      1,
    );

    const reasons = view.attention.map((entry) => entry.reason);
    expect(reasons).toHaveLength(3);
    expect(new Set(reasons).size).toBe(3);
  });

  it("lists a product once per reason it actually has", () => {
    // Two reasons on one product are two things to do, not one.
    const view = buildDashboard(
      [summary({ hasOpenReview: true, awaitingClarification: true })],
      1,
    );

    expect(view.attention).toHaveLength(2);
    expect(view.attention.every((entry) => entry.productId === 1)).toBe(true);
  });

  it("is empty when nothing needs attention", () => {
    const view = buildDashboard([comparable(480, -20)], 0);

    expect(view.attention).toHaveLength(0);
  });
});

describe("recently reached targets", () => {
  it("names the most recent first, and since when", () => {
    const reachedOn = (id: number, day: string) =>
      comparable(480, -20, { id, atTargetSince: new Date(day) });

    const view = buildDashboard(
      [
        reachedOn(1, "2025-12-30T06:00:00"),
        reachedOn(2, "2026-01-02T06:00:00"),
        comparable(480, 20, { id: 3 }),
      ],
      0,
    );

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
    const view = buildDashboard(
      [summary(), summary({ id: 2, status: "paused" })],
      0,
    );

    expect(view.kpis[0]?.value).toBe("1");
    expect(view.kpis[0]?.caption).toContain("1");
  });

  it("says all products are active when none is paused", () => {
    expect(buildDashboard([summary()], 0).kpis[0]?.caption).toContain("alle");
  });

  it("reports an empty portfolio", () => {
    expect(buildDashboard([], 0).isEmpty).toBe(true);
  });

  it("caps the watchlist at five", () => {
    const many = Array.from({ length: 8 }, (_, index) =>
      summary({ id: index + 1 }),
    );

    expect(buildDashboard(many, 0).watchlist).toHaveLength(5);
  });
});
