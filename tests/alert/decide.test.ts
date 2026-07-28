import { describe, expect, it } from "vitest";

import {
  decideAlert,
  describeDecision,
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

/** A price point given as a decimal amount and the bundle it covers. */
function point(amount: number, bundleCount: number | null = 4): HistoryPoint {
  return { id: nextId++, price: toMinorUnits(amount), bundleCount };
}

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
    point: newest,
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
    expect(result).toEqual({ owed: true, comparisonValue: 472 });
  });

  it("scales a single item up to the desired quantity", () => {
    // 118 € for one tyre: four would cost 472 €.
    const result = decide([point(118, 1)]);
    expect(result).toEqual({ owed: true, comparisonValue: 472 });
  });

  it("never compares the raw offer price", () => {
    // 240 € for two tyres evaluates as 480 €, not 240 €. Comparing the raw
    // price would owe an alert for entirely the wrong reason.
    const result = decide([point(240, 2)]);
    expect(result).toEqual({ owed: true, comparisonValue: 480 });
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

    expect(decide([alerted, rose, fellAgain], [alerted.id])).toEqual({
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

describe("explanations", () => {
  it("gives every reason its own wording", () => {
    const reasons = [
      "paused",
      "alerts-disabled",
      "no-threshold",
      "unresolved-unit",
      "above-target",
      "already-announced",
    ] as const;

    const texts = reasons.map((reason) =>
      describeDecision({ owed: false, reason }),
    );

    expect(new Set(texts).size).toBe(reasons.length);
    for (const text of texts) expect(text.length).toBeGreaterThan(10);
  });

  it("describes an owed alert", () => {
    expect(describeDecision({ owed: true, comparisonValue: 472 })).toContain(
      "Preisziel erreicht",
    );
  });
});
