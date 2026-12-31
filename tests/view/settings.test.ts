import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { closeRun, interruptStaleRuns, openRun } from "../../src/db/runs";
import type { RunSummary } from "../../src/lib/pipeline/run";
import { loadSettings } from "../../src/lib/view/settings";
import { createTempDatabase, type TempDatabase } from "../db/helpers";

/** Real-looking values, so a leak would be findable in the output. */
const SECRETS = {
  SERPAPI_KEY: "serp-7f3k9x2q-abcdef",
  NTFY_TOPIC: "preisalarm-7f3k9x2q",
  ANTHROPIC_API_KEY: "sk-ant-api03-Zq8vN",
};

function summary(overrides: Partial<RunSummary> = {}): RunSummary {
  return {
    searchesUsed: 5,
    offersSeen: 10,
    pricePointsCreated: 2,
    matchesRecorded: 2,
    reviewItemsCreated: 0,
    duplicatesSkipped: 0,
    alertsSent: 0,
    budgetExhausted: false,
    stopped: false,
    unprocessedProductIds: [],
    failures: [],
    perProduct: [],
    ...overrides,
  };
}

let ctx: TempDatabase;

beforeEach(() => {
  ctx = createTempDatabase();
});
afterEach(() => {
  ctx.cleanup();
});

describe("no credential value reaches the view model", () => {
  it("contains none of the configured values, whole or in part", () => {
    const view = loadSettings(ctx.db, SECRETS);
    const serialized = JSON.stringify(view);

    for (const value of Object.values(SECRETS)) {
      expect(serialized).not.toContain(value);
      // Not even a tail: on a self-chosen topic four characters narrow a
      // guess, and the topic is ntfy's only access control.
      expect(serialized).not.toContain(value.slice(-4));
    }
  });

  it("contains no length or fingerprint of a value", () => {
    const view = loadSettings(ctx.db, SECRETS);
    const serialized = JSON.stringify(view);

    for (const value of Object.values(SECRETS)) {
      expect(serialized).not.toContain(String(value.length));
    }
  });

  it("names the variable, which is a name and not a value", () => {
    const view = loadSettings(ctx.db, SECRETS);

    expect(view.credentials.map((c) => c.variable)).toContain("NTFY_TOPIC");
  });
});

describe("configuration status", () => {
  it("reports every credential as configured when all are set", () => {
    const view = loadSettings(ctx.db, SECRETS);

    expect(view.credentials).toHaveLength(3);
    expect(view.credentials.every((c) => c.configured)).toBe(true);
  });

  it("reports a missing credential with what stops working", () => {
    const view = loadSettings(ctx.db, {});

    for (const credential of view.credentials) {
      expect(credential.configured).toBe(false);
      // A bare field name would leave the reader to know which capability
      // depends on which value.
      expect(credential.consequence.length).toBeGreaterThan(20);
    }
  });

  it("treats a whitespace-only value as missing", () => {
    const view = loadSettings(ctx.db, { SERPAPI_KEY: "   " });

    expect(view.credentials[0]?.configured).toBe(false);
  });

  it("says where each value is maintained, since the screen does not change it", () => {
    const view = loadSettings(ctx.db, SECRETS);

    for (const credential of view.credentials) {
      expect(credential.maintainedIn).toContain(".env");
    }
  });
});

describe("plain settings", () => {
  it("shows the schedule that is set, with the zone it runs in", () => {
    const view = loadSettings(ctx.db, {
      WORKER_SCHEDULE: "0 6 * * 1",
      WORKER_TZ: "Asia/Tokyo",
    });
    const schedule = view.values.find((v) => v.label === "Zeitplan");

    expect(schedule?.value).toBe("0 6 * * 1 · Asia/Tokyo");
    expect(schedule?.isDefault).toBe(false);
  });

  it("marks the fallback as a default rather than as a setting", () => {
    const view = loadSettings(ctx.db, {});
    const schedule = view.values.find((v) => v.label === "Zeitplan");

    expect(schedule?.value).toBe("0 6 * * * · Europe/Berlin");
    expect(schedule?.isDefault).toBe(true);
  });

  it("never shows a schedule without the zone it is read in", () => {
    // Six in the morning is a statement about somebody's morning. Alone, the
    // expression reads like a complete answer while being half of one.
    for (const env of [
      {},
      { WORKER_SCHEDULE: "0 6 * * 1" },
      { WORKER_TZ: "Asia/Tokyo" },
      { WORKER_SCHEDULE: "*/5 * * * *", TZ: "America/New_York" },
    ]) {
      const view = loadSettings(ctx.db, env);
      const schedule = view.values.find((v) => v.label === "Zeitplan");

      expect(schedule?.value, JSON.stringify(env)).toContain(" · ");
    }
  });

  it("shows an unknown zone as configured, not as the default", () => {
    const view = loadSettings(ctx.db, { WORKER_TZ: "Europe/Berln" });
    const schedule = view.values.find((v) => v.label === "Zeitplan");

    expect(schedule?.value).toContain("Europe/Berln");
    expect(schedule?.value).toContain("unbekannte Zeitzone");
    // Showing the default here would report a schedule that is not running.
    expect(schedule?.value).not.toContain("Europe/Berlin ");
  });

  it("does not restate the hour in the reader's local time", () => {
    const view = loadSettings(ctx.db, {
      WORKER_SCHEDULE: "0 6 * * *",
      WORKER_TZ: "Asia/Tokyo",
    });
    const schedule = view.values.find((v) => v.label === "Zeitplan");

    // The browser clock is no evidence about the worker's process, so the
    // configured value is reported and nothing is converted.
    expect(schedule?.value).toBe("0 6 * * * · Asia/Tokyo");
  });

  it("shows the search region", () => {
    const view = loadSettings(ctx.db, { SEARCH_GL: "at" });
    const region = view.values.find((v) => v.label === "Suchregion");

    expect(region?.value).toContain("at");
    expect(region?.isDefault).toBe(false);
  });
});

describe("search consumption", () => {
  it("says nothing was recorded rather than showing a spend of zero", () => {
    const view = loadSettings(ctx.db, SECRETS);

    expect(view.consumption.searchesUsed).toBeNull();
    expect(view.consumption.since).toBeNull();
  });

  it("sums the recorded runs and carries the period", () => {
    const first = openRun(ctx.db, new Date("2026-07-20T06:00:00"));
    closeRun(ctx.db, first, summary({ searchesUsed: 5 }));
    const second = openRun(ctx.db, new Date("2026-07-21T06:00:00"));
    closeRun(ctx.db, second, summary({ searchesUsed: 4 }));

    const view = loadSettings(ctx.db, SECRETS);

    expect(view.consumption.searchesUsed).toBe(9);
    expect(view.consumption.runsCounted).toBe(2);
    // A total over records means nothing without how far back they reach.
    expect(view.consumption.since).not.toBeNull();
  });

  it("carries a period even when the earliest run recorded no count", () => {
    openRun(ctx.db, new Date("2026-07-01T06:00:00"));
    interruptStaleRuns(ctx.db);

    const view = loadSettings(ctx.db, SECRETS);

    expect(view.consumption.since).not.toBeNull();
    expect(view.consumption.searchesUsed).toBe(0);
    expect(view.consumption.runsCounted).toBe(0);
  });

  it("exposes no allowance, remainder or percentage", () => {
    const id = openRun(ctx.db);
    closeRun(ctx.db, id, summary());

    // Three unknowns folded into one confident sentence is what a balance
    // would be: an unverified allowance, an unknown reset date, and a
    // numerator that misses everything spent outside a recorded run.
    const keys = Object.keys(loadSettings(ctx.db, SECRETS).consumption);
    expect(keys).toEqual(["searchesUsed", "runsCounted", "since"]);
  });
});
