import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { deleteProduct } from "../../src/db/mutations";
import { closeRun, interruptStaleRuns, openRun } from "../../src/db/runs";
import { products } from "../../src/db/schema";
import type { RunSummary } from "../../src/lib/pipeline/run";
import { loadRunHistory } from "../../src/lib/view/runs";
import { serializeSpec, validateSpec } from "../../src/lib/spec";
import { createTempDatabase, type TempDatabase } from "../db/helpers";

const spec = validateSpec({
  type: "concrete",
  title: "Sony WH-1000XM5",
  category: "Kopfhörer",
  searchQueries: ["Sony WH-1000XM5"],
});

function summary(overrides: Partial<RunSummary> = {}): RunSummary {
  return {
    searchesUsed: 5,
    offersSeen: 12,
    pricePointsCreated: 3,
    matchesRecorded: 3,
    reviewItemsCreated: 1,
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

function insertProduct(title = spec.title) {
  return ctx.db
    .insert(products)
    .values({
      title,
      type: spec.type,
      specJson: serializeSpec(spec),
      createdAt: new Date(),
    })
    .returning()
    .get();
}

/** A completed run that failed for `productId`, on `day` of July. */
function runFailing(productId: number, title: string, day: number): void {
  const id = openRun(ctx.db, new Date(2026, 6, day, 6));
  closeRun(
    ctx.db,
    id,
    summary({
      failures: [{ productId, productTitle: title, message: "HTTP 429" }],
    }),
  );
}

// ---------------------------------------------------------------------------

describe("nothing recorded", () => {
  it("returns no runs and no basis date", () => {
    const view = loadRunHistory(ctx.db);

    expect(view.runs).toEqual([]);
    expect(view.recurring).toEqual([]);
    expect(view.basis).toEqual({ runsRecorded: 0, since: null });
  });
});

describe("what an entry states", () => {
  it("carries the counts of a completed run", () => {
    const id = openRun(ctx.db);
    closeRun(ctx.db, id, summary());

    const entry = loadRunHistory(ctx.db).runs[0]!;
    expect(entry.outcome).toBe("completed");
    expect(entry.counts?.searchesUsed).toBe(5);
    expect(entry.counts?.offersSeen).toBe(12);
    expect(entry.countsAbsentBecause).toBeNull();
  });

  it("shows an interrupted run's counts as absent, with the reason", () => {
    // Zero would state it spent nothing. It spent work nobody counted.
    openRun(ctx.db);
    interruptStaleRuns(ctx.db);

    const entry = loadRunHistory(ctx.db).runs[0]!;
    expect(entry.outcome).toBe("interrupted");
    expect(entry.counts).toBeNull();
    expect(entry.countsAbsentBecause).toContain("nicht gezählt");
  });

  it("shows a run still open as running, not as interrupted", () => {
    openRun(ctx.db);

    const entry = loadRunHistory(ctx.db).runs[0]!;
    expect(entry.outcome).toBe("running");
    expect(entry.finishedAt).toBeNull();
    expect(entry.countsAbsentBecause).toContain("offen");
  });

  it("distinguishes a completed empty run from an interrupted one", () => {
    // Both show nothing found; only one of them actually looked.
    const empty = openRun(ctx.db, new Date(2026, 6, 2, 6));
    closeRun(ctx.db, empty, summary({ offersSeen: 0, pricePointsCreated: 0 }));
    openRun(ctx.db, new Date(2026, 6, 1, 6));
    interruptStaleRuns(ctx.db);

    const [newest, older] = loadRunHistory(ctx.db).runs;
    expect(newest?.outcome).toBe("completed");
    expect(newest?.counts?.offersSeen).toBe(0);
    expect(older?.outcome).toBe("interrupted");
    expect(older?.counts).toBeNull();
  });

  it("lists runs newest first", () => {
    for (const day of [1, 3, 2]) {
      const id = openRun(ctx.db, new Date(2026, 6, day, 6));
      closeRun(ctx.db, id, summary({ searchesUsed: day }));
    }

    expect(
      loadRunHistory(ctx.db).runs.map((r) => r.counts?.searchesUsed),
    ).toEqual([3, 2, 1]);
  });
});

describe("recurrence, which is what the screen exists for", () => {
  it("puts the product that fails on most runs first", () => {
    const persistent = insertProduct("Winterreifen");
    const occasional = insertProduct("Sony");

    runFailing(persistent.id, "Winterreifen", 1);
    runFailing(persistent.id, "Winterreifen", 2);
    runFailing(persistent.id, "Winterreifen", 3);
    runFailing(occasional.id, "Sony", 4);

    const recurring = loadRunHistory(ctx.db).recurring;
    expect(recurring[0]?.productTitle).toBe("Winterreifen");
    expect(recurring[0]?.runsAffected).toBe(3);
    expect(recurring[1]?.runsAffected).toBe(1);
  });

  it("is empty when nothing failed", () => {
    const id = openRun(ctx.db);
    closeRun(ctx.db, id, summary());

    expect(loadRunHistory(ctx.db).recurring).toEqual([]);
  });

  it("states what the counts are drawn from", () => {
    // „Failed 3 times" without „of 4 recorded runs, since 1 July" is a number
    // with no scale.
    const product = insertProduct("Winterreifen");
    for (const day of [1, 2, 3]) runFailing(product.id, "Winterreifen", day);
    const clean = openRun(ctx.db, new Date(2026, 6, 4, 6));
    closeRun(ctx.db, clean, summary());

    const view = loadRunHistory(ctx.db);
    expect(view.recurring[0]?.runsAffected).toBe(3);
    expect(view.basis.runsRecorded).toBe(4);
    expect(view.basis.since).not.toBeNull();
  });
});

describe("a failure outlives its product", () => {
  it("still names a deleted product", () => {
    const product = insertProduct("Weg damit");
    runFailing(product.id, "Weg damit", 1);

    deleteProduct(ctx.db, product.id);

    const view = loadRunHistory(ctx.db);
    expect(view.recurring[0]?.productTitle).toBe("Weg damit");
    expect(view.runs[0]?.failures[0]?.productTitle).toBe("Weg damit");
  });

  it("offers no link to a product that is gone", () => {
    const product = insertProduct("Weg damit");
    runFailing(product.id, "Weg damit", 1);

    deleteProduct(ctx.db, product.id);

    const view = loadRunHistory(ctx.db);
    // A link to a deleted product is a dead end presented as an offer.
    expect(view.recurring[0]?.productId).toBeNull();
    expect(view.runs[0]?.failures[0]?.productId).toBeNull();
  });

  it("links a product that still exists", () => {
    const product = insertProduct("Winterreifen");
    runFailing(product.id, "Winterreifen", 1);

    const view = loadRunHistory(ctx.db);
    expect(view.recurring[0]?.productId).toBe(product.id);
    expect(view.runs[0]?.failures[0]?.productId).toBe(product.id);
  });
});

describe("nothing beyond the records", () => {
  it("exposes no rate, average or trend", () => {
    const product = insertProduct("Winterreifen");
    for (const day of [1, 2]) runFailing(product.id, "Winterreifen", day);

    const view = loadRunHistory(ctx.db);
    const serialized = JSON.stringify(view);

    // The records begin at an arbitrary date; a percentage over them hides
    // how little it was computed from.
    expect(Object.keys(view)).toEqual(["runs", "recurring", "basis"]);
    expect(serialized).not.toMatch(/rate|average|trend|prozent/i);
  });

  it("says nothing about a next run", () => {
    const id = openRun(ctx.db);
    closeRun(ctx.db, id, summary());

    expect(JSON.stringify(loadRunHistory(ctx.db))).not.toMatch(/nächst|next/i);
  });
});
