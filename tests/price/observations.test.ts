import { describe, expect, it } from "vitest";

import { toMinorUnits } from "../../src/lib/price/money";
import {
  observePrices,
  sameObservation,
} from "../../src/lib/price/observations";
import { validateSpec } from "../../src/lib/spec";

const tyreSpec = validateSpec({
  type: "category",
  title: "Winterreifen 205/55 R16",
  category: "Winterreifen",
  quantity: 4,
  priceThreshold: { scope: "total", amount: 480 },
  searchQueries: ["Winterreifen 205/55 R16"],
});

const MONDAY = new Date("2026-12-28T05:00:00Z");
const TUESDAY = new Date("2026-12-29T05:00:00Z");

let nextId = 1;

function point(at: Date, amount: number, bundleCount: number | null = 4) {
  return {
    id: nextId++,
    timestamp: at,
    price: toMinorUnits(amount),
    bundleCount,
  };
}

describe("one run is one observation", () => {
  it("groups what a run recorded and keeps runs apart", () => {
    const observations = observePrices(
      [point(MONDAY, 512), point(MONDAY, 498), point(TUESDAY, 505)],
      tyreSpec,
    );

    expect(observations).toHaveLength(2);
    expect(observations.map((o) => o.points.length)).toEqual([2, 1]);
    expect(observations.map((o) => o.at)).toEqual([MONDAY, TUESDAY]);
  });

  it("takes the cheapest offer, wherever it stands in the run", () => {
    // The defect this replaces: "the newest point" was whichever offer the
    // provider happened to list last, so 459 € in the middle was invisible.
    const cheapest = point(MONDAY, 459);
    const [observation] = observePrices(
      [point(MONDAY, 512), cheapest, point(MONDAY, 498)],
      tyreSpec,
    );

    expect(observation?.best?.value).toBe(459);
    expect(observation?.best?.point.id).toBe(cheapest.id);
  });

  it("compares on the target's basis, not by listed price", () => {
    // 118 € for one tyre is 472 € for four; 240 € for two is 480 €. By listed
    // price the single tyre would win by a factor of four.
    const [observation] = observePrices(
      [point(MONDAY, 469, 4), point(MONDAY, 118, 1), point(MONDAY, 240, 2)],
      tyreSpec,
    );

    expect(observation?.best?.value).toBe(469);
  });

  it("never lets an unresolved unit win", () => {
    const [observation] = observePrices(
      [point(MONDAY, 129, null), point(MONDAY, 498, 4)],
      tyreSpec,
    );

    expect(observation?.points).toHaveLength(2);
    expect(observation?.best?.value).toBe(498);
  });

  it("has no best price when nothing in the run is comparable", () => {
    const [observation] = observePrices([point(MONDAY, 129, null)], tyreSpec);

    // The run did observe something. It just cannot say what it costs.
    expect(observation?.points).toHaveLength(1);
    expect(observation?.best).toBeNull();
  });

  it("keeps the first of two equally cheap offers", () => {
    const first = point(MONDAY, 472);
    const [observation] = observePrices([first, point(MONDAY, 472)], tyreSpec);

    expect(observation?.best?.point.id).toBe(first.id);
  });

  it("has nothing to say about an empty history", () => {
    expect(observePrices([], tyreSpec)).toEqual([]);
  });
});

describe("which moments belong to the same run", () => {
  it("ignores fractions of a second, because storage does", () => {
    // Timestamps are stored in whole seconds. The run's own clock still
    // carries milliseconds, and comparing the two exactly would never match.
    const running = new Date("2026-12-29T05:00:00.734Z");
    const stored = new Date("2026-12-29T05:00:00.000Z");

    expect(sameObservation(running, stored)).toBe(true);
  });

  it("tells two runs apart", () => {
    expect(sameObservation(MONDAY, TUESDAY)).toBe(false);
  });
});
