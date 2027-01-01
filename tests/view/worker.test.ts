import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { closeRun, interruptStaleRuns, openRun } from "../../src/db/runs";
import { products } from "../../src/db/schema";
import { seed } from "../../src/db/seed";
import {
  SILENT_AFTER_MS,
  writeWorkerReport,
  type WorkerReport,
} from "../../src/db/worker-status";
import type { RunSummary } from "../../src/lib/pipeline/run";
import { loadWorkerStatus } from "../../src/lib/view/worker";
import { createTempDatabase, type TempDatabase } from "../db/helpers";
import { makeRunSummary } from "../helpers/summary";

const now = new Date(2026, 11, 31, 14, 32);
const minutesAgo = (minutes: number) =>
  new Date(now.getTime() - minutes * 60_000);

const summary = (overrides: Partial<RunSummary> = {}) =>
  makeRunSummary({
    searchesUsed: 3,
    offersSeen: 12,
    pricePointsCreated: 4,
    matchesRecorded: 4,
    ...overrides,
  });

let ctx: TempDatabase;

beforeEach(() => {
  ctx = createTempDatabase();
});
afterEach(() => {
  ctx.cleanup();
});

/** A worker that reported a moment ago and searches again tomorrow. */
function reports(overrides: Partial<WorkerReport> = {}): void {
  writeWorkerReport(ctx.db, {
    startedAt: minutesAgo(600),
    seenAt: now,
    stoppedAt: null,
    nextRunAt: new Date(2027, 0, 1, 6, 0),
    activity: null,
    ...overrides,
  });
}

function ran(overrides: Partial<RunSummary> = {}): void {
  const id = openRun(ctx.db, minutesAgo(33));
  closeRun(ctx.db, id, summary(overrides), {}, minutesAgo(32));
}

const status = () => loadWorkerStatus(ctx.db, now);

describe("whether there is a worker", () => {
  it("says that none has ever run", () => {
    expect(status()).toMatchObject({ kind: "none", tone: "bad" });
  });

  it("says since when it has been stopped", () => {
    reports({ stoppedAt: minutesAgo(10) });

    expect(status()).toMatchObject({ kind: "stopped", tone: "bad" });
    expect(status().detail).toContain("heute 14:22");
  });

  it("notices one that ended without a word", () => {
    // After a power cut nothing says „beendet“. Only the silence does.
    reports({ seenAt: new Date(now.getTime() - SILENT_AFTER_MS - 1000) });

    expect(status()).toMatchObject({ kind: "silent", tone: "bad" });
    expect(status().label).not.toContain("Nächste");
  });

  it("puts up with one late report", () => {
    reports({ seenAt: minutesAgo(2) });

    expect(status().kind).toBe("waiting");
  });
});

describe("a worker that is there", () => {
  beforeEach(() => seed(ctx.db));

  it("names its next search in its own words", () => {
    reports();

    expect(status().label).toBe("Nächste Suche morgen 06:00");
  });

  it("promises no search when every product waits for a click", () => {
    reports();
    ctx.db.update(products).set({ searchInterval: "manual" }).run();

    expect(status().label).toBe("Keine Suche geplant");
  });

  it("says what it is searching and how far it is", () => {
    reports({
      activity: {
        kind: "search",
        productId: 2,
        productTitle: "Gasgrill mit 3 Brennern",
        position: 2,
        total: 5,
      },
    });

    expect(status()).toMatchObject({
      kind: "busy",
      label: "Sucht gerade, 2 von 5",
      detail: "Gasgrill mit 3 Brennern",
    });

    reports({ activity: { kind: "look", productTitle: "Gasgrill" } });
    expect(status()).toMatchObject({
      kind: "busy",
      label: "Sieht auf den Seiten nach",
      detail: "Gasgrill",
    });
  });
});

describe("the last run", () => {
  beforeEach(() => reports());

  it("is told apart from none", () => {
    ctx.db.delete(products).run();
    expect(status()).toMatchObject({
      detail: "Noch nie gesucht.",
      hasRuns: false,
    });
  });

  it("shows when it was and what it saw", () => {
    ran();

    expect(status()).toMatchObject({
      detail: "Zuletzt heute 14:00, 12 Angebote.",
      tone: "good",
      hasRuns: true,
    });
  });

  it("is not passed off as none when it found nothing", () => {
    ran({ offersSeen: 0 });

    expect(status().detail).toContain("nichts gefunden");
  });

  it("does not look healthy with failures in it", () => {
    ran({
      offersSeen: 0,
      failures: [
        { productId: 1, productTitle: "Winterreifen", message: "HTTP 429" },
        { productId: 2, productTitle: "Sony", message: "HTTP 429" },
      ],
    });

    expect(status().detail).toContain("2 Fehler");
    expect(status().tone).toBe("warn");
  });

  it("is said to have been cut short", () => {
    openRun(ctx.db, minutesAgo(30));
    interruptStaleRuns(ctx.db, minutesAgo(20));

    expect(status().detail).toContain("abgebrochen");
    expect(status().tone).toBe("bad");
  });

  it("is the newest one only", () => {
    const older = openRun(ctx.db, minutesAgo(3000));
    closeRun(
      ctx.db,
      older,
      summary({
        failures: [{ productId: 1, productTitle: "Sony", message: "kaputt" }],
      }),
    );
    ran();

    expect(status().tone).toBe("good");
  });
});

describe("unreadable records", () => {
  it("report an unknown state instead of throwing", () => {
    // The shell renders this; a throw here would take every screen with it,
    // including the error pages.
    ctx.cleanup();

    expect(status().kind).toBe("unknown");
  });
});
