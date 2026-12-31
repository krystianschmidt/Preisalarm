import { describe, expect, it } from "vitest";

import {
  decideAlert,
  type AlertDecisionInput,
  type HistoryPoint,
} from "../../src/lib/alert/decide";
import { toMinorUnits } from "../../src/lib/price/money";
import { validateSpec } from "../../src/lib/spec";

const tyreSpec = validateSpec({
  type: "category",
  title: "Winterreifen 205/55 R16",
  category: "Winterreifen",
  quantity: 4,
  priceThreshold: { scope: "total", amount: 480 },
  searchQueries: ["Winterreifen 205/55 R16"],
});

let nextId = 1;

/** One run a day, the way the schedule spaces them. */
const FIRST_RUN = Date.parse("2026-11-01T05:00:00Z");
let nextDay = 0;

/** A run with a single offer: a decimal amount and the bundle it covers. */
function point(amount: number, bundleCount: number | null = 4): HistoryPoint {
  return {
    id: nextId++,
    timestamp: new Date(FIRST_RUN + 86_400_000 * nextDay++),
    price: toMinorUnits(amount),
    bundleCount,
  };
}

/** One run that recorded several offers, all under its own timestamp. */
function sameRun(...points: HistoryPoint[]): HistoryPoint[] {
  const at = points[0]!.timestamp;
  return points.map((p) => ({ ...p, timestamp: at }));
}

/** Evaluates the newest run in `history` unless told otherwise. */
function decide(
  history: HistoryPoint[],
  alerted: number[] = [],
  overrides: Partial<AlertDecisionInput> = {},
) {
  const newest = history.at(-1);
  if (newest === undefined) throw new Error("history must not be empty");

  return decideAlert({
    product: { status: "active", alertsEnabled: true },
    spec: tyreSpec,
    history,
    measuredAt: newest.timestamp,
    alertedPricePointIds: new Set(alerted),
    ...overrides,
  });
}

// ---------------------------------------------------------------------------
// Threshold and basis
// ---------------------------------------------------------------------------

describe("the target is met on its own basis", () => {
  it("owes an alert for a set at 472 € against a 480 € target", () => {
    const result = decide([point(472, 4)]);
    expect(result).toMatchObject({ owed: true, comparisonValue: 472 });
  });

  it("scales a single item up to the desired quantity", () => {
    // 118 € for one tyre: four would cost 472 €.
    const result = decide([point(118, 1)]);
    expect(result).toMatchObject({ owed: true, comparisonValue: 472 });
  });

  it("never compares the raw offer price", () => {
    // 240 € for two tyres evaluates as 480 €, not 240 €. Comparing the raw
    // price would owe an alert for entirely the wrong reason.
    const result = decide([point(240, 2)]);
    expect(result).toMatchObject({ owed: true, comparisonValue: 480 });
  });

  it("declines above the target", () => {
    expect(decide([point(512.4, 4)])).toEqual({
      owed: false,
      reason: "above-target",
    });
  });

  it("declines a point whose unit was never resolved", () => {
    expect(decide([point(129, null)])).toEqual({
      owed: false,
      reason: "unresolved-unit",
    });
  });
});

// ---------------------------------------------------------------------------
// Several offers in one run
// ---------------------------------------------------------------------------

describe("a run is judged by its cheapest offer", () => {
  it("finds the good price wherever the provider listed it", () => {
    const good = point(459);
    const history = sameRun(point(498), good, point(512));

    const result = decide(history);

    expect(result).toMatchObject({ owed: true, comparisonValue: 459 });
    // The offer that is announced, not merely the amount.
    expect(result.owed && result.point.id).toBe(good.id);
  });

  it("says which target it compared with", () => {
    const result = decide([point(472)]);
    expect(result.owed && result.threshold).toEqual(tyreSpec.priceThreshold);
  });

  it("stays silent when another merchant undercuts an announced price", () => {
    const announced = point(472);
    const today = sameRun(point(472), point(465));

    expect(decide([announced, ...today], [announced.id])).toEqual({
      owed: false,
      reason: "already-announced",
    });
  });

  it("does not mistake an expensive offer for the price having risen", () => {
    // Every run lists somebody above the target. Reading that as "the price
    // rose" spent the announcement each time, and the same standing offer was
    // announced again every single day.
    const [good, dear] = sameRun(point(470), point(520));
    const today = sameRun(point(470), point(520));

    expect(decide([good!, dear!, ...today], [good!.id])).toEqual({
      owed: false,
      reason: "already-announced",
    });
  });

  it("declines when even the cheapest offer is above the target", () => {
    expect(decide(sameRun(point(498), point(512)))).toEqual({
      owed: false,
      reason: "above-target",
    });
  });

  it("is not blinded by an offer whose unit is unknown", () => {
    const history = sameRun(point(472), point(129, null));
    expect(decide(history)).toMatchObject({ owed: true, comparisonValue: 472 });
  });
});

describe("only what this run measured counts", () => {
  it("does not announce a price from an earlier run", () => {
    const yesterday = point(459);

    expect(
      decide([yesterday], [], {
        measuredAt: new Date(yesterday.timestamp.getTime() + 86_400_000),
      }),
    ).toEqual({ owed: false, reason: "not-measured" });
  });

  it("finds nothing owed for a product without any history", () => {
    expect(
      decideAlert({
        product: { status: "active", alertsEnabled: true },
        spec: tyreSpec,
        history: [],
        measuredAt: new Date(FIRST_RUN),
        alertedPricePointIds: new Set(),
      }),
    ).toEqual({ owed: false, reason: "not-measured" });
  });

  it("recognises its own points although storage dropped the milliseconds", () => {
    const stored = point(472);
    const running = new Date(stored.timestamp.getTime() + 734);

    expect(decide([stored], [], { measuredAt: running })).toMatchObject({
      owed: true,
    });
  });
});

// ---------------------------------------------------------------------------
// Suppression
// ---------------------------------------------------------------------------

describe("suppression", () => {
  it("suppresses for a paused product", () => {
    expect(
      decide([point(472)], [], {
        product: { status: "paused", alertsEnabled: true },
      }),
    ).toEqual({ owed: false, reason: "paused" });
  });

  it("lets pausing win over an enabled alerting flag", () => {
    const result = decide([point(400)], [], {
      product: { status: "paused", alertsEnabled: true },
    });
    // Pausing is the only complete brake the system has.
    expect(result).toMatchObject({ reason: "paused" });
  });

  it("suppresses when notification is disabled", () => {
    expect(
      decide([point(472)], [], {
        product: { status: "active", alertsEnabled: false },
      }),
    ).toEqual({ owed: false, reason: "alerts-disabled" });
  });

  it("suppresses without a threshold", () => {
    const noTarget = validateSpec({
      type: "category",
      title: "Ohne Ziel",
      category: "Test",
      quantity: 4,
      searchQueries: ["x"],
    });

    expect(decide([point(1)], [], { spec: noTarget })).toEqual({
      owed: false,
      reason: "no-threshold",
    });
  });
});

// ---------------------------------------------------------------------------
// Deduplication — the substance of this change
// ---------------------------------------------------------------------------

describe("the same good price is announced once", () => {
  it("stays silent on a second run at the same good price", () => {
    const yesterday = point(472);
    const today = point(472);

    expect(decide([yesterday, today], [yesterday.id])).toEqual({
      owed: false,
      reason: "already-announced",
    });
  });

  it("owes an alert again after the price rose above the target and fell", () => {
    const alerted = point(472);
    const rose = point(510);
    const fellAgain = point(468);

    expect(decide([alerted, rose, fellAgain], [alerted.id])).toMatchObject({
      owed: true,
      comparisonValue: 468,
    });
  });

  it("stays silent when the price merely improves further", () => {
    // Never rose above the target in between, so the announcement is not spent.
    const alerted = point(472);
    const better = point(455);

    expect(decide([alerted, better], [alerted.id])).toEqual({
      owed: false,
      reason: "already-announced",
    });
  });

  it("owes the first alert when nothing was ever announced", () => {
    const a = point(475);
    const b = point(472);

    expect(decide([a, b], [])).toMatchObject({ owed: true });
  });

  it("does not let an unresolved point break the streak", () => {
    // A measurement that says nothing must neither end the below-target run
    // nor count as an announcement.
    const alerted = point(472);
    const unresolved = point(200, null);
    const today = point(470);

    expect(decide([alerted, unresolved, today], [alerted.id])).toEqual({
      owed: false,
      reason: "already-announced",
    });
  });

  it("reaches the same conclusion with no prior state in memory", () => {
    const alerted = point(472);
    const today = point(470);
    const history = [alerted, today];

    const first = decide(history, [alerted.id]);
    const second = decide(history, [alerted.id]);

    expect(first).toEqual(second);
    expect(first).toMatchObject({ reason: "already-announced" });
  });

  it("never owes two alerts for one price point", () => {
    const only = point(472);

    expect(decide([only], [])).toMatchObject({ owed: true });
    expect(decide([only], [only.id])).toMatchObject({
      reason: "already-announced",
    });
  });

  it("ignores an alert belonging to an earlier run", () => {
    // Alerted, rose, fell — the old alert is behind the break and must not
    // silence the new run.
    const oldAlert = point(470);
    const rose = point(520);
    const now = point(465);

    expect(decide([oldAlert, rose, now], [oldAlert.id])).toMatchObject({
      owed: true,
    });
  });
});
