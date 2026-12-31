import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { closeRun, interruptStaleRuns, openRun } from "../../src/db/runs";
import type { RunSummary } from "../../src/lib/pipeline/run";
import { loadWorkerStatus } from "../../src/lib/view/worker";
import { createTempDatabase, type TempDatabase } from "../db/helpers";

function summary(overrides: Partial<RunSummary> = {}): RunSummary {
  return {
    searchesUsed: 3,
    offersSeen: 12,
    pricePointsCreated: 4,
    matchesRecorded: 4,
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

describe("nothing recorded", () => {
  it("says nothing has run, not that the worker is off", () => {
    // The distinction the old hardcoded string collapsed: "no record" is not
    // the same claim as "automatic search is inactive".
    const status = loadWorkerStatus(ctx.db);

    expect(status.kind).toBe("none");
    expect(status.label).toContain("Noch kein Lauf");
  });
});

describe("a completed run", () => {
  it("shows when it happened and what it produced", () => {
    const id = openRun(ctx.db);
    closeRun(ctx.db, id, summary());

    const status = loadWorkerStatus(ctx.db);

    expect(status.kind).toBe("ok");
    expect(status.label).toContain("Zuletzt");
    expect(status.detail).toContain("3 Suchen");
    expect(status.detail).toContain("12 Angebote");
    expect(status.tone).toBe("good");
  });

  it("does not present an empty run as no run", () => {
    const id = openRun(ctx.db);
    closeRun(ctx.db, id, summary({ offersSeen: 0 }));

    const status = loadWorkerStatus(ctx.db);

    expect(status.kind).toBe("ok");
    expect(status.detail).toContain("nichts gefunden");
  });
});

describe("a run that failed", () => {
  it("says so rather than reporting only that a run happened", () => {
    // A run that spent its searches and failed every query is worse news than
    // no run, and must not read as better.
    const id = openRun(ctx.db);
    closeRun(
      ctx.db,
      id,
      summary({
        offersSeen: 0,
        failures: [
          { productId: 1, productTitle: "Winterreifen", message: "HTTP 429" },
          { productId: 2, productTitle: "Sony", message: "HTTP 429" },
        ],
      }),
    );

    const status = loadWorkerStatus(ctx.db);

    expect(status.kind).toBe("failures");
    expect(status.detail).toContain("2 Fehler");
    expect(status.tone).toBe("warn");
  });

  it("counts one failure in the singular", () => {
    const id = openRun(ctx.db);
    closeRun(
      ctx.db,
      id,
      summary({
        failures: [{ productId: 1, productTitle: "Sony", message: "kaputt" }],
      }),
    );

    expect(loadWorkerStatus(ctx.db).detail).toContain("1 Fehler");
  });
});

describe("a run that was interrupted", () => {
  it("reads differently from one that finished", () => {
    openRun(ctx.db);
    interruptStaleRuns(ctx.db);

    const status = loadWorkerStatus(ctx.db);

    expect(status.kind).toBe("interrupted");
    expect(status.detail).toContain("nicht bis zum Ende");
    expect(status.tone).toBe("bad");
  });
});

describe("a run still open", () => {
  it("is reported as open, without guessing whether it died", () => {
    // Deciding "running" from "abandoned" would need a staleness threshold,
    // and any threshold is wrong for every schedule but the one it fits.
    openRun(ctx.db);

    const status = loadWorkerStatus(ctx.db);

    expect(status.kind).toBe("running");
    expect(status.detail).toContain("noch kein Ergebnis");
  });
});

describe("only the newest run is described", () => {
  it("ignores an older failed run once a clean one followed", () => {
    const older = openRun(ctx.db, new Date("2026-07-28T06:00:00"));
    closeRun(
      ctx.db,
      older,
      summary({
        failures: [{ productId: 1, productTitle: "Sony", message: "kaputt" }],
      }),
    );
    const newer = openRun(ctx.db, new Date("2026-07-30T06:00:00"));
    closeRun(ctx.db, newer, summary());

    expect(loadWorkerStatus(ctx.db).kind).toBe("ok");
  });
});

describe("unreadable records", () => {
  it("report an unknown state instead of throwing", () => {
    // The shell renders this; a throw here would take every screen with it,
    // including the error pages.
    ctx.cleanup();

    const status = loadWorkerStatus(ctx.db);
    expect(status.kind).toBe("unknown");
  });
});

describe("nothing is claimed about a next run", () => {
  it("never mentions a next time, whatever the state", () => {
    const id = openRun(ctx.db);
    closeRun(ctx.db, id, summary());

    const status = loadWorkerStatus(ctx.db);
    const text = `${status.label} ${status.detail ?? ""}`;

    // The prototype shows „Zuletzt 14:32 · Nächste 18:00". The second half is
    // a claim that a worker is alive, which nothing here establishes.
    expect(text).not.toMatch(/nächste/i);
  });
});
