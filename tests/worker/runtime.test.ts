import { describe, expect, it } from "vitest";

import {
  checkSchedule,
  createRunPlan,
  describeLookResult,
  describeOccasion,
  describeSearchResult,
  describeStartup,
  formatSummary,
  type ScheduleCheck,
} from "../../src/worker/runtime";
import { makeRunSummary } from "../helpers/summary";

const summary = makeRunSummary;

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

  it("says how many of the searches went to looking something up", () => {
    expect(formatSummary(summary({ searchesUsed: 9, pagesOpened: 7 }))).toMatch(
      /Seiten geöffnet +: 7 \(in den Suchen enthalten\)/,
    );
    expect(formatSummary(summary({ searchesUsed: 9 }))).not.toContain("Seiten");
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
// The answer to a request
// ---------------------------------------------------------------------------

describe("the answer to a search on request", () => {
  const lost = {
    productId: 1,
    productTitle: "X",
    query: "q",
    message: "SerpApi antwortete mit Status 503",
  };

  it("says what was seen, what fits and what is open", () => {
    expect(
      describeSearchResult(
        summary({
          searchesUsed: 2,
          offersSeen: 40,
          matchesRecorded: 3,
          reviewItemsCreated: 1,
        }),
      ),
    ).toEqual({
      outcome: "done",
      message: "40 Angebote gesehen, 3 passen, 1 neue Frage.",
    });
  });

  it("tells offers that do not fit from none at all", () => {
    expect(
      describeSearchResult(summary({ searchesUsed: 1, offersSeen: 12 }))
        .message,
    ).toBe("12 Angebote gesehen, keins passt.");
    expect(describeSearchResult(summary({ searchesUsed: 1 })).message).toBe(
      "Nichts gefunden.",
    );
  });

  it("says what the other searches went to", () => {
    expect(
      describeSearchResult(
        summary({
          searchesUsed: 8,
          pagesOpened: 7,
          offersSeen: 40,
          matchesRecorded: 3,
        }),
      ).message,
    ).toBe("40 Angebote gesehen, 3 passen. Auf 7 Seiten nachgesehen.");
  });

  it("has failed when no search was answered, and gives the reason", () => {
    expect(describeSearchResult(summary({ failures: [lost] }))).toEqual({
      outcome: "failed",
      message: lost.message,
    });
  });

  it("does not hide a lost query behind what the others found", () => {
    const { outcome, message } = describeSearchResult(
      summary({
        searchesUsed: 1,
        offersSeen: 1,
        matchesRecorded: 1,
        failures: [lost],
      }),
    );

    expect(outcome).toBe("done");
    expect(message).toBe(
      `1 Angebot gesehen, 1 passt. Ein Fehler: ${lost.message}`,
    );
  });

  it("does not pass a search that was cut short for a result", () => {
    expect(
      describeSearchResult(
        summary({ searchesUsed: 1, offersSeen: 9, stopped: true }),
      ).outcome,
    ).toBe("interrupted");
  });
});

describe("the answer to a look at the pages", () => {
  const looked = { opened: 7, gone: 0, settled: 8, left: 1, problem: null };

  it.each([
    [looked, "7 Seiten angesehen. 8 Fragen sind geklärt, eine bleibt."],
    [
      { ...looked, settled: 1, left: 3 },
      "7 Seiten angesehen. 1 Frage ist geklärt, 3 bleiben.",
    ],
    [
      { ...looked, opened: 1, left: 0 },
      "1 Seite angesehen. Damit ist alles geklärt.",
    ],
    [
      { ...looked, settled: 0, left: 9 },
      "7 Seiten angesehen. Geklärt hat das keine Frage.",
    ],
    [
      { ...looked, opened: 5, gone: 2 },
      "5 Seiten angesehen. 8 Fragen sind geklärt, eine bleibt. 2 Seiten lassen sich nicht mehr öffnen.",
    ],
    [
      { ...looked, problem: "HTTP 503" },
      "7 Seiten angesehen. 8 Fragen sind geklärt, eine bleibt. Ein Fehler: HTTP 503",
    ],
  ])("says what came of it: %o", (result, message) => {
    expect(describeLookResult(result)).toEqual({ outcome: "done", message });
  });

  it("has failed when no page was opened, and gives the reason", () => {
    const none = { ...looked, opened: 0, problem: "HTTP 503" };

    expect(describeLookResult(none)).toEqual({
      outcome: "failed",
      message: "HTTP 503",
    });
    expect(describeLookResult({ ...none, problem: null }).message).toBe(
      "Es gab nichts nachzusehen.",
    );
    expect(
      describeLookResult({ ...none, gone: 7, problem: null }).message,
    ).toBe(
      "Die Seiten lassen sich nicht mehr öffnen. Nach der nächsten Suche geht es wieder.",
    );
    expect(describeLookResult(null).outcome).toBe("failed");
  });
});

// ---------------------------------------------------------------------------
// The planned run
// ---------------------------------------------------------------------------

describe("the planned run", () => {
  const six = new Date(2026, 11, 31, 6, 0);
  const seven = new Date(2026, 11, 31, 7, 0);

  it("waits until the worker is free, and keeps its own time", () => {
    const plan = createRunPlan();

    expect(plan.begin()).toBeNull();
    expect(plan.tick(six)).toBe(true);
    expect(plan.begin()).toEqual(six);
    expect(plan.begin()).toBeNull();
  });

  it("is dropped while the previous one still runs or waits", () => {
    const plan = createRunPlan();

    plan.tick(six);
    expect(plan.tick(seven)).toBe(false);
    expect(plan.begin()).toEqual(six);
    expect(plan.tick(seven)).toBe(false);
  });

  it("comes again once the previous one is over", () => {
    const plan = createRunPlan();

    plan.tick(six);
    plan.begin();
    plan.finish();

    expect(plan.tick(seven)).toBe(true);
    expect(plan.begin()).toEqual(seven);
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
  const cron = (expression: string) => ({ kind: "cron", expression }) as const;

  it("accepts an expression the scheduler can read", () => {
    expect(checkSchedule(cron("*/30 * * * *"), () => true).valid).toBe(true);
  });

  it("names the offending value on rejection", () => {
    const result = checkSchedule(cron("jeden Dienstag"), () => false);

    expect(result.valid).toBe(false);
    if (!result.valid) expect(result.message).toContain("jeden Dienstag");
  });

  it("does not doubt times set in the app", () => {
    // They were checked when they were saved.
    expect(
      checkSchedule({ kind: "times", times: ["06:00"] }, () => false).valid,
    ).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Startup
// ---------------------------------------------------------------------------

describe("startup report", () => {
  const goodSchedule: ScheduleCheck = {
    valid: true,
    schedule: { kind: "times", times: ["06:00"] },
  };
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
