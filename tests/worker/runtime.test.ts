import { describe, expect, it } from "vitest";

import type { RunSummary } from "../../src/lib/pipeline/run";
import {
  DEFAULT_SCHEDULE,
  checkSchedule,
  createRunGuard,
  describeOccasion,
  describeStartup,
  formatSummary,
} from "../../src/worker/runtime";

function summary(overrides: Partial<RunSummary> = {}): RunSummary {
  return {
    searchesUsed: 0,
    offersSeen: 0,
    pricePointsCreated: 0,
    matchesRecorded: 0,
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

// ---------------------------------------------------------------------------
// The summary — the reason the pipeline may collect failures at all
// ---------------------------------------------------------------------------

describe("run summary", () => {
  it("reports what a clean run did", () => {
    const text = formatSummary(
      summary({
        searchesUsed: 3,
        offersSeen: 12,
        pricePointsCreated: 4,
        matchesRecorded: 4,
        reviewItemsCreated: 1,
        alertsSent: 1,
      }),
    );

    expect(text).toContain("3");
    expect(text).toContain("12");
    expect(text).toContain("Keine Fehler");
  });

  it("names every failure with its product and query", () => {
    const text = formatSummary(
      summary({
        searchesUsed: 2,
        failures: [
          {
            productId: 7,
            productTitle: "Winterreifen 205/55 R16",
            query: "Winterreifen Continental",
            message: "Anbieter meldet 503",
          },
          {
            productId: 9,
            productTitle: "Sony WH-1000XM5",
            message: "Spezifikation ungültig",
          },
        ],
      }),
    );

    expect(text).toContain("Winterreifen 205/55 R16");
    expect(text).toContain("#7");
    expect(text).toContain("Winterreifen Continental");
    expect(text).toContain("503");
    expect(text).toContain("Sony WH-1000XM5");
    expect(text).toContain("Spezifikation ungültig");
  });

  it("omits the query for a product-level failure", () => {
    const text = formatSummary(
      summary({
        failures: [{ productId: 1, productTitle: "X", message: "kaputt" }],
      }),
    );

    expect(text).not.toContain("Anfrage");
  });

  it("makes an empty run distinguishable from one that never started", () => {
    const searched = formatSummary(summary({ searchesUsed: 3, offersSeen: 0 }));
    const neverRan = formatSummary(summary());

    // Both found nothing; only one of them actually looked.
    expect(searched).toContain("Gesucht wurde, gefunden nichts");
    expect(neverRan).not.toContain("Gesucht wurde, gefunden nichts");
    expect(searched).not.toBe(neverRan);
  });

  it("does not call a run without offers a clean result when it failed", () => {
    // Found in practice: without a SERPAPI_KEY every query errors, offersSeen
    // is 0, and the reassuring line appeared directly above four failures —
    // telling the reader the opposite of what the next lines showed.
    const text = formatSummary(
      summary({
        searchesUsed: 4,
        offersSeen: 0,
        failures: [
          { productId: 1, productTitle: "X", query: "q", message: "kein Key" },
        ],
      }),
    );

    expect(text).not.toContain("kein Ausfall");
    expect(text).toContain("1 Fehler");
  });

  it("reports repeated offers when there were any", () => {
    // The behaviour is *not writing something*, which is invisible unless the
    // summary says so.
    const text = formatSummary(
      summary({ searchesUsed: 3, offersSeen: 9, duplicatesSkipped: 6 }),
    );

    expect(text).toContain("Doppelt gesehen");
    expect(text).toContain("6");
  });

  it("stays silent when nothing was repeated", () => {
    // A line that always reads zero is a line nobody reads.
    const text = formatSummary(summary({ searchesUsed: 3, offersSeen: 4 }));

    expect(text).not.toContain("Doppelt gesehen");
  });

  it("says a truncated run is not complete and names what was skipped", () => {
    const text = formatSummary(
      summary({
        searchesUsed: 20,
        offersSeen: 40,
        budgetExhausted: true,
        unprocessedProductIds: [5, 6],
      }),
    );

    expect(text).toContain("NICHT vollständig");
    expect(text).toContain("5, 6");
  });

  it("does not blame the budget when the worker was asked to stop", () => {
    const text = formatSummary(
      summary({ stopped: true, unprocessedProductIds: [5] }),
    );

    expect(text).toContain("NICHT vollständig");
    expect(text).toContain("Produkt 5");
    expect(text).not.toContain("Suchbudget");
  });

  it("does not claim truncation on a complete run", () => {
    expect(formatSummary(summary({ searchesUsed: 3 }))).not.toContain(
      "NICHT vollständig",
    );
  });
});

// ---------------------------------------------------------------------------
// Overlap
// ---------------------------------------------------------------------------

describe("overlap guard", () => {
  it("refuses a second start while the first is running", () => {
    const guard = createRunGuard();

    expect(guard.tryStart()).toBe(true);
    expect(guard.tryStart()).toBe(false);
    expect(guard.isRunning()).toBe(true);
  });

  it("allows the next run once the first finished", () => {
    const guard = createRunGuard();

    guard.tryStart();
    guard.finish();

    expect(guard.isRunning()).toBe(false);
    expect(guard.tryStart()).toBe(true);
  });

  it("is released even after a failed run", () => {
    const guard = createRunGuard();

    guard.tryStart();
    try {
      throw new Error("Lauf gescheitert");
    } catch {
      guard.finish();
    }

    // A failed run must not block every later one.
    expect(guard.tryStart()).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Schedule
// ---------------------------------------------------------------------------

describe("the occasion of a scheduled run", () => {
  const planned = new Date(2026, 11, 31, 6, 0);

  it("is the schedule, give or take the seconds a timer needs", () => {
    const started = new Date(2026, 11, 31, 6, 0, 4);

    expect(describeOccasion(planned, started)).toBe("planmäßig");
  });

  it("names the planned time when the machine was asleep at it", () => {
    // The record shows a run at a time that is not in the schedule. Without a
    // word about it that reads like a wrong setting.
    const started = new Date(2026, 11, 31, 9, 12);

    expect(describeOccasion(planned, started)).toBe(
      "nachgeholt, geplant war 31.12.26, 06:00",
    );
  });
});

describe("schedule validation", () => {
  const accept = () => true;
  const reject = () => false;

  it("accepts a valid expression", () => {
    expect(checkSchedule(DEFAULT_SCHEDULE, accept)).toEqual({
      valid: true,
      expression: DEFAULT_SCHEDULE,
    });
  });

  it("trims before validating", () => {
    const result = checkSchedule("  0 6 * * *  ", accept);
    expect(result).toMatchObject({ valid: true, expression: "0 6 * * *" });
  });

  it("rejects an empty expression", () => {
    expect(checkSchedule("   ", accept)).toMatchObject({ valid: false });
  });

  it("names the offending value on rejection", () => {
    const result = checkSchedule("jeden Dienstag", reject);

    expect(result.valid).toBe(false);
    if (!result.valid) expect(result.message).toContain("jeden Dienstag");
  });
});

// ---------------------------------------------------------------------------
// Startup
// ---------------------------------------------------------------------------

describe("startup report", () => {
  const goodSchedule = { valid: true, expression: "0 6 * * *" } as const;
  const goodZone = {
    valid: true,
    zone: "Europe/Berlin",
    source: "WORKER_TZ",
  } as const;

  it("is fatal when the database cannot be opened", () => {
    const report = describeStartup(
      { SERPAPI_KEY: "x" },
      false,
      goodSchedule,
      goodZone,
    );

    expect(report.fatal).toBe(true);
    expect(report.lines.join("\n")).toContain("Datenbank");
  });

  it("is fatal on an invalid schedule", () => {
    const report = describeStartup(
      { SERPAPI_KEY: "x" },
      true,
      {
        valid: false,
        expression: "kaputt",
        message: "„kaputt“ ist kein gültiger Cron-Ausdruck.",
      },
      goodZone,
    );

    expect(report.fatal).toBe(true);
  });

  it("warns loudly about a missing search key without being fatal", () => {
    // The worker may legitimately be started before it is fully configured —
    // but it must not look like everything is fine.
    const report = describeStartup({}, true, goodSchedule, goodZone);

    expect(report.fatal).toBe(false);
    expect(report.lines.join("\n")).toContain("SERPAPI_KEY fehlt");
  });

  it("warns about a missing ntfy topic without being fatal", () => {
    const report = describeStartup(
      { SERPAPI_KEY: "x" },
      true,
      goodSchedule,
      goodZone,
    );

    expect(report.fatal).toBe(false);
    expect(report.lines.join("\n")).toContain("NTFY_TOPIC fehlt");
  });

  it("reports a fully configured worker as ready", () => {
    const report = describeStartup(
      { SERPAPI_KEY: "x", NTFY_TOPIC: "y" },
      true,
      goodSchedule,
      goodZone,
    );

    expect(report.fatal).toBe(false);
    expect(report.lines.join("\n")).not.toContain("fehlt");
  });

  it("never prints a secret value", () => {
    const secretKey = "sk-live-abcdef123456";
    const secretTopic = "preisalarm-7f3k9x2q";

    const report = describeStartup(
      { SERPAPI_KEY: secretKey, NTFY_TOPIC: secretTopic },
      true,
      goodSchedule,
      goodZone,
    );
    const text = report.lines.join("\n");

    // A key in a terminal is a key in a scrollback buffer.
    expect(text).not.toContain(secretKey);
    expect(text).not.toContain(secretTopic);
    expect(text).toContain("konfiguriert");
  });
});
