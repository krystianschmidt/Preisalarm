import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { deleteProduct } from "../../src/db/mutations";
import {
  closeRun,
  countRunFailures,
  interruptStaleRuns,
  openRun,
  redactSecrets,
  selectFailuresForRuns,
  selectLatestRun,
  selectProductRunRecord,
  selectProductRunTallies,
  selectRunTotals,
  selectRuns,
  tallyFailuresByProduct,
  toStoredOutcome,
} from "../../src/db/runs";
import { products, runFailures, runs } from "../../src/db/schema";
import type { RunSummary } from "../../src/lib/pipeline/run";
import { serializeSpec, validateSpec } from "../../src/lib/spec";
import { createTempDatabase, type TempDatabase } from "./helpers";

const spec = validateSpec({
  type: "concrete",
  title: "Sony WH-1000XM5",
  category: "Kopfhörer",
  searchQueries: ["Sony WH-1000XM5"],
});

function summary(overrides: Partial<RunSummary> = {}): RunSummary {
  return {
    searchesUsed: 3,
    offersSeen: 12,
    pricePointsCreated: 4,
    matchesRecorded: 4,
    reviewItemsCreated: 1,
    duplicatesSkipped: 2,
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

const rows = {
  runs: () => ctx.db.select().from(runs).all(),
  failures: () => ctx.db.select().from(runFailures).all(),
};

function insertProduct() {
  return ctx.db
    .insert(products)
    .values({
      title: spec.title,
      type: spec.type,
      specJson: serializeSpec(spec),
      createdAt: new Date(),
    })
    .returning()
    .get();
}

// ---------------------------------------------------------------------------
// The ordering this module exists for
// ---------------------------------------------------------------------------

describe("a run records itself before it does any work", () => {
  it("exists with a start time and no ending while in progress", () => {
    openRun(ctx.db);

    const row = rows.runs()[0]!;
    expect(row.startedAt).toBeInstanceOf(Date);
    expect(row.finishedAt).toBeNull();
    expect(row.outcome).toBeNull();
  });

  it("leaves evidence when the run never finishes", () => {
    // The whole point: a row written only on success is absent in exactly the
    // case worth seeing, and absence reads as "the worker never started".
    openRun(ctx.db);

    expect(rows.runs()).toHaveLength(1);
  });

  it("completes the same record rather than creating a second", () => {
    const id = openRun(ctx.db);
    closeRun(ctx.db, id, summary());

    expect(rows.runs()).toHaveLength(1);
    expect(rows.runs()[0]?.outcome).toBe("completed");
  });
});

describe("what a completed run stores", () => {
  it("carries the counts the summary produced", () => {
    const id = openRun(ctx.db);
    closeRun(ctx.db, id, summary());

    const row = rows.runs()[0]!;
    expect(row.searchesUsed).toBe(3);
    expect(row.offersSeen).toBe(12);
    expect(row.pricePointsCreated).toBe(4);
    expect(row.duplicatesSkipped).toBe(2);
    expect(row.finishedAt).toBeInstanceOf(Date);
  });

  it("says a truncated run was truncated", () => {
    const id = openRun(ctx.db);
    closeRun(
      ctx.db,
      id,
      summary({ budgetExhausted: true, unprocessedProductIds: [7, 9] }),
    );

    const row = rows.runs()[0]!;
    expect(row.budgetExhausted).toBe(true);
    expect(row.unprocessedCount).toBe(2);
  });

  it("distinguishes an empty run from no run", () => {
    const id = openRun(ctx.db);
    closeRun(
      ctx.db,
      id,
      summary({ searchesUsed: 3, offersSeen: 0, pricePointsCreated: 0 }),
    );

    const row = rows.runs()[0]!;
    expect(row.outcome).toBe("completed");
    expect(row.searchesUsed).toBe(3);
    expect(row.offersSeen).toBe(0);
  });

  it("maps the summary purely, so printed and stored cannot diverge", () => {
    const value = summary({ alertsSent: 2, unprocessedProductIds: [1] });

    expect(toStoredOutcome(value)).toEqual({
      searchesUsed: 3,
      offersSeen: 12,
      pricePointsCreated: 4,
      matchesRecorded: 4,
      reviewItemsCreated: 1,
      duplicatesSkipped: 2,
      alertsSent: 2,
      budgetExhausted: false,
      unprocessedCount: 1,
    });
  });
});

// ---------------------------------------------------------------------------
// Interruption
// ---------------------------------------------------------------------------

describe("an unfinished run is closed as interrupted", () => {
  it("closes exactly the open row", () => {
    const finished = openRun(ctx.db);
    closeRun(ctx.db, finished, summary());
    openRun(ctx.db);

    expect(interruptStaleRuns(ctx.db)).toBe(1);

    const [first, second] = rows.runs();
    expect(first?.outcome).toBe("completed");
    expect(second?.outcome).toBe("interrupted");
    expect(second?.finishedAt).toBeInstanceOf(Date);
  });

  it("closes nothing when nothing is open", () => {
    const id = openRun(ctx.db);
    closeRun(ctx.db, id, summary());

    expect(interruptStaleRuns(ctx.db)).toBe(0);
  });

  it("reads differently from a run that completed with failures", () => {
    // Both are bad news and they are different news: one says the worker
    // stopped mid-run, the other that it ran and every query failed.
    const failed = openRun(ctx.db);
    closeRun(
      ctx.db,
      failed,
      summary({
        failures: [{ productId: 1, productTitle: "Sony", message: "kaputt" }],
      }),
    );
    openRun(ctx.db);
    interruptStaleRuns(ctx.db);

    const [completed, interrupted] = rows.runs();
    expect(completed?.outcome).toBe("completed");
    expect(countRunFailures(ctx.db, completed!.id)).toBe(1);
    expect(interrupted?.outcome).toBe("interrupted");
    expect(interrupted?.searchesUsed).toBeNull();
  });

  it("does not overwrite a run a later startup already settled", () => {
    // Another process found this row open and concluded the run was dead. A
    // straggler completing it afterwards would contradict a record that may
    // already have been read.
    const id = openRun(ctx.db);
    interruptStaleRuns(ctx.db);
    closeRun(ctx.db, id, summary());

    expect(rows.runs()).toHaveLength(1);
    expect(rows.runs()[0]?.outcome).toBe("interrupted");
    expect(rows.runs()[0]?.searchesUsed).toBeNull();
    // And no failures were attached to a run that was already closed.
    expect(rows.failures()).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Failures
// ---------------------------------------------------------------------------

describe("each failure is recorded on its own", () => {
  it("writes one row per failure with product and query", () => {
    const id = openRun(ctx.db);
    closeRun(
      ctx.db,
      id,
      summary({
        failures: [
          {
            productId: 1,
            productTitle: "Winterreifen",
            query: "Winterreifen 205/55",
            message: "HTTP 429",
          },
          { productId: 2, productTitle: "Sony", message: "Zeitüberschreitung" },
        ],
      }),
    );

    const failures = rows.failures();
    expect(failures).toHaveLength(2);
    expect(failures[0]?.query).toBe("Winterreifen 205/55");
    // Absent when the failure was not tied to a single query.
    expect(failures[1]?.query).toBeNull();
  });

  it("keeps the failure readable after the product is deleted", () => {
    const product = insertProduct();
    const id = openRun(ctx.db);
    closeRun(
      ctx.db,
      id,
      summary({
        failures: [
          {
            productId: product.id,
            productTitle: product.title,
            message: "kaputt",
          },
        ],
      }),
    );

    deleteProduct(ctx.db, product.id);

    const failure = rows.failures()[0];
    expect(failure).toBeDefined();
    expect(failure?.productTitle).toBe("Sony WH-1000XM5");
  });

  it("removes failures with their run", () => {
    const id = openRun(ctx.db);
    closeRun(
      ctx.db,
      id,
      summary({
        failures: [{ productId: 1, productTitle: "Sony", message: "kaputt" }],
      }),
    );

    ctx.db.delete(runs).where(eq(runs.id, id)).run();

    expect(rows.failures()).toHaveLength(0);
  });

  it("answers how often one product has failed", () => {
    for (const message of ["HTTP 429", "HTTP 500", "Zeitüberschreitung"]) {
      const id = openRun(ctx.db);
      closeRun(
        ctx.db,
        id,
        summary({
          failures: [{ productId: 4, productTitle: "Sony", message }],
        }),
      );
    }

    // Without parsing any report text — which is the point of the table.
    const forProduct = rows.failures().filter((f) => f.productId === 4);
    expect(forProduct).toHaveLength(3);
  });
});

describe("secrets never reach a stored message", () => {
  const env = {
    SERPAPI_KEY: "serp-secret-123",
    NTFY_TOPIC: "geheimes-topic",
    ANTHROPIC_API_KEY: "sk-ant-secret",
  };

  it("strips all three", () => {
    const text = `serp-secret-123 / geheimes-topic / sk-ant-secret`;
    const redacted = redactSecrets(text, env);

    expect(redacted).not.toContain("serp-secret-123");
    expect(redacted).not.toContain("geheimes-topic");
    expect(redacted).not.toContain("sk-ant-secret");
  });

  it("strips them from a message on its way into the row", () => {
    const id = openRun(ctx.db);
    closeRun(
      ctx.db,
      id,
      summary({
        failures: [
          {
            productId: 1,
            productTitle: "Sony",
            query: "q?api_key=serp-secret-123",
            message: "401 für serp-secret-123",
          },
        ],
      }),
      env,
    );

    const failure = rows.failures()[0]!;
    expect(failure.message).not.toContain("serp-secret-123");
    expect(failure.query).not.toContain("serp-secret-123");
    expect(failure.message).toContain("[REDACTED]");
  });

  it("leaves a message alone when nothing is configured", () => {
    expect(redactSecrets("nichts geheimes", {})).toBe("nichts geheimes");
  });
});

// ---------------------------------------------------------------------------
// Reading back
// ---------------------------------------------------------------------------

describe("what the runs add up to", () => {
  it("reports nothing recorded when there are no runs", () => {
    const totals = selectRunTotals(ctx.db);

    expect(totals.runsCounted).toBe(0);
    expect(totals.since).toBeNull();
  });

  it("sums the searches of completed runs", () => {
    for (const searchesUsed of [3, 5, 4]) {
      const id = openRun(ctx.db);
      closeRun(ctx.db, id, summary({ searchesUsed }));
    }

    const totals = selectRunTotals(ctx.db);
    expect(totals.runsCounted).toBe(3);
    expect(totals.searchesUsed).toBe(12);
  });

  it("does not count an interrupted run as zero", () => {
    // It spent searches nobody counted. Treating that as zero is the same
    // under-reporting the floor exists to warn about, in miniature.
    const done = openRun(ctx.db);
    closeRun(ctx.db, done, summary({ searchesUsed: 5 }));
    openRun(ctx.db);
    interruptStaleRuns(ctx.db);

    const totals = selectRunTotals(ctx.db);
    expect(totals.runsCounted).toBe(1);
    expect(totals.searchesUsed).toBe(5);
  });

  it("anchors to the earliest run, counted or not", () => {
    const early = new Date("2026-07-01T06:00:00");
    openRun(ctx.db, early);
    interruptStaleRuns(ctx.db);
    const later = openRun(ctx.db, new Date("2026-07-20T06:00:00"));
    closeRun(ctx.db, later, summary());

    // The records reach back to the interrupted run even though it holds no
    // number — saying otherwise would overstate how complete the total is.
    expect(selectRunTotals(ctx.db).since?.toISOString()).toBe(
      early.toISOString(),
    );
  });
});

// ---------------------------------------------------------------------------
// Reading many, which is what the failure table's shape was for
// ---------------------------------------------------------------------------

describe("reading the recorded runs", () => {
  it("returns them newest first", () => {
    for (const day of [3, 1, 2]) {
      const id = openRun(ctx.db, new Date(`2026-07-0${day}T06:00:00`));
      closeRun(ctx.db, id, summary());
    }

    const dates = selectRuns(ctx.db).map((run) =>
      run.startedAt.toISOString().slice(8, 10),
    );
    expect(dates).toEqual(["03", "02", "01"]);
  });

  it("includes an interrupted run with its counts absent, not zeroed", () => {
    openRun(ctx.db);
    interruptStaleRuns(ctx.db);

    const run = selectRuns(ctx.db)[0]!;
    expect(run.outcome).toBe("interrupted");
    // Zero would state it spent nothing. It spent work nobody counted.
    expect(run.searchesUsed).toBeNull();
    expect(run.offersSeen).toBeNull();
  });

  it("reads the failures of several runs in one call", () => {
    const ids = [1, 2].map(() => {
      const id = openRun(ctx.db);
      closeRun(
        ctx.db,
        id,
        summary({
          failures: [{ productId: 7, productTitle: "Sony", message: "429" }],
        }),
      );
      return id;
    });

    expect(selectFailuresForRuns(ctx.db, ids)).toHaveLength(2);
  });

  it("returns nothing for no runs rather than querying for none", () => {
    expect(selectFailuresForRuns(ctx.db, [])).toEqual([]);
  });
});

describe("how often each product has failed", () => {
  /**
   * Records one failure of `title` on each of `count` runs.
   *
   * The product id is derived from the title, because the tally groups by id —
   * two titles sharing an id would be one product that was renamed.
   */
  const idOf = (title: string): number =>
    [...title].reduce((sum, char) => sum + char.charCodeAt(0), 0);

  function failOn(count: number, title: string, query?: string): void {
    for (let index = 0; index < count; index += 1) {
      const id = openRun(ctx.db, new Date(2026, 6, index + 1, 6));
      closeRun(
        ctx.db,
        id,
        summary({
          failures: [
            {
              productId: idOf(title),
              productTitle: title,
              ...(query === undefined ? {} : { query }),
              message: "HTTP 429",
            },
          ],
        }),
      );
    }
  }

  function tally() {
    const all = selectRuns(ctx.db);
    return tallyFailuresByProduct(
      new Map(all.map((run) => [run.id, run])),
      selectFailuresForRuns(
        ctx.db,
        all.map((run) => run.id),
      ),
    );
  }

  it("counts a product across runs, not only within one", () => {
    // The whole reason failures are rows: a product failing on eleven of
    // twelve runs must be distinguishable from one that failed once.
    failOn(3, "Winterreifen");

    const [entry] = tally();
    expect(entry?.productTitle).toBe("Winterreifen");
    expect(entry?.runsAffected).toBe(3);
    expect(entry?.failures).toBe(3);
  });

  it("puts the product that fails most often first", () => {
    failOn(1, "Sony");
    failOn(3, "Winterreifen");

    expect(tally().map((entry) => entry.productTitle)).toEqual([
      "Winterreifen",
      "Sony",
    ]);
  });

  it("counts several failures in one run as several, over one run", () => {
    // Three failing queries in one night is worse than one, and is still one
    // night — the two numbers answer different questions.
    const id = openRun(ctx.db);
    closeRun(
      ctx.db,
      id,
      summary({
        failures: ["a", "b", "c"].map((query) => ({
          productId: 7,
          productTitle: "Winterreifen",
          query,
          message: "HTTP 429",
        })),
      }),
    );

    const [entry] = tally();
    expect(entry?.failures).toBe(3);
    expect(entry?.runsAffected).toBe(1);
  });

  it("collects the queries that failed, deduplicated", () => {
    failOn(2, "Winterreifen", "Winterreifen Continental");

    expect(tally()[0]?.queries).toEqual(["Winterreifen Continental"]);
  });

  it("keeps a renamed product's failures together, under its newest name", () => {
    // Titles are stored per failure and products are renamable, so grouping by
    // name would split one product's history at the moment somebody edited it
    // — which is usually the moment they were already looking into it.
    const before = openRun(ctx.db, new Date(2026, 6, 1, 6));
    closeRun(
      ctx.db,
      before,
      summary({
        failures: [
          { productId: 7, productTitle: "Alter Name", message: "HTTP 429" },
        ],
      }),
    );
    const after = openRun(ctx.db, new Date(2026, 6, 2, 6));
    closeRun(
      ctx.db,
      after,
      summary({
        failures: [
          { productId: 7, productTitle: "Neuer Name", message: "HTTP 429" },
        ],
      }),
    );

    const entries = tally();
    expect(entries).toHaveLength(1);
    expect(entries[0]?.runsAffected).toBe(2);
    expect(entries[0]?.productTitle).toBe("Neuer Name");
  });

  it("ignores a failure whose run was not among those read", () => {
    // Counting it would tally against runs the caller never asked for, so the
    // number would not match the period shown beside it.
    const id = openRun(ctx.db, new Date(2026, 6, 1, 6));
    closeRun(
      ctx.db,
      id,
      summary({
        failures: [{ productId: 7, productTitle: "Sony", message: "HTTP 429" }],
      }),
    );

    const orphaned = tallyFailuresByProduct(
      new Map(),
      selectFailuresForRuns(ctx.db, [id]),
    );
    expect(orphaned).toEqual([]);
  });

  it("is empty when nothing has failed", () => {
    const id = openRun(ctx.db);
    closeRun(ctx.db, id, summary());

    expect(tally()).toEqual([]);
  });
});

describe("the latest run", () => {
  it("is null when none was ever recorded", () => {
    expect(selectLatestRun(ctx.db)).toBeNull();
  });

  it("is the most recently started one", () => {
    const older = openRun(ctx.db, new Date("2026-07-28T06:00:00"));
    closeRun(ctx.db, older, summary());
    const newer = openRun(ctx.db, new Date("2026-07-30T06:00:00"));
    closeRun(ctx.db, newer, summary({ searchesUsed: 9 }));

    expect(selectLatestRun(ctx.db)?.searchesUsed).toBe(9);
  });

  it("includes a run still in progress", () => {
    openRun(ctx.db, new Date("2026-07-30T06:00:00"));

    expect(selectLatestRun(ctx.db)?.outcome).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// What a run recorded about each product
// ---------------------------------------------------------------------------

describe("per-product outcomes", () => {
  function outcome(productId: number, overrides = {}) {
    return {
      productId,
      searchesUsed: 1,
      offersSeen: 8,
      offersRejected: 8,
      offersDecided: 0,
      duplicatesSkipped: 0,
      pricePointsWritten: 0,
      reviewItemsCreated: 0,
      rejections: [{ rule: "brand" as const, detail: "", count: 8 }],
      ...overrides,
    };
  }

  it("stores an outcome and its rejection tally", () => {
    const product = insertProduct();
    const runId = openRun(ctx.db);

    closeRun(ctx.db, runId, summary({ perProduct: [outcome(product.id)] }));

    const record = selectProductRunRecord(ctx.db, product.id);
    expect(record.runsCovered).toBe(1);
    expect(record.runsWithoutResult).toBe(1);
    expect(record.offersSeen).toBe(8);
    expect(record.offersRejected).toBe(8);
    expect(record.rejections).toEqual([
      { rule: "brand", detail: "", count: 8 },
    ]);
  });

  it("adds nothing to a run already settled as interrupted", () => {
    const product = insertProduct();
    const runId = openRun(ctx.db);

    // Another process concluded this run was dead.
    interruptStaleRuns(ctx.db);

    closeRun(ctx.db, runId, summary({ perProduct: [outcome(product.id)] }));

    // The outcome was refused, so the records belonging to it are refused too.
    expect(rows.runs()[0]!.outcome).toBe("interrupted");
    expect(selectProductRunRecord(ctx.db, product.id).runsCovered).toBe(0);
  });

  it("counts only the runs that hold a record for this product", () => {
    const product = insertProduct();

    // Three runs, but the product was reached in one of them. The denominator
    // must be one, not three: the other two say "not reached", not "found
    // nothing".
    closeRun(ctx.db, openRun(ctx.db), summary());
    closeRun(
      ctx.db,
      openRun(ctx.db),
      summary({ perProduct: [outcome(product.id)] }),
    );
    closeRun(ctx.db, openRun(ctx.db), summary());

    expect(rows.runs()).toHaveLength(3);
    expect(selectProductRunRecord(ctx.db, product.id).runsCovered).toBe(1);
  });

  it("reports nothing rather than zero for a product with no record", () => {
    const product = insertProduct();
    closeRun(ctx.db, openRun(ctx.db), summary());

    const record = selectProductRunRecord(ctx.db, product.id);
    expect(record.runsCovered).toBe(0);
    expect(record.since).toBeNull();
    expect(record.rejections).toEqual([]);
  });

  it("sums a rejection rule across runs, most frequent first", () => {
    const product = insertProduct();

    for (const rejections of [
      [
        { rule: "brand" as const, detail: "", count: 2 },
        { rule: "required-attributes" as const, detail: "size", count: 5 },
      ],
      [{ rule: "brand" as const, detail: "", count: 9 }],
    ]) {
      closeRun(
        ctx.db,
        openRun(ctx.db),
        summary({ perProduct: [outcome(product.id, { rejections })] }),
      );
    }

    expect(selectProductRunRecord(ctx.db, product.id).rejections).toEqual([
      { rule: "brand", detail: "", count: 11 },
      { rule: "required-attributes", detail: "size", count: 5 },
    ]);
  });

  it("carries the query failures of the same runs", () => {
    const product = insertProduct();
    const runId = openRun(ctx.db);

    // A run whose queries errored also saw no offers. Without this, "no offers
    // came back" would read as "nobody sells this".
    closeRun(
      ctx.db,
      runId,
      summary({
        perProduct: [
          outcome(product.id, {
            offersSeen: 0,
            offersRejected: 0,
            rejections: [],
          }),
        ],
        failures: [
          {
            productId: product.id,
            productTitle: product.title,
            query: "Sony WH-1000XM5",
            message: "429",
          },
        ],
      }),
    );

    const record = selectProductRunRecord(ctx.db, product.id);
    expect(record.offersSeen).toBe(0);
    expect(record.queryFailures).toBe(1);
  });

  it("skips a product deleted since the run instead of losing the run", () => {
    const product = insertProduct();
    const runId = openRun(ctx.db);
    deleteProduct(ctx.db, product.id);

    closeRun(ctx.db, runId, summary({ perProduct: [outcome(product.id)] }));

    // The run itself survived — the evidence that it happened matters more
    // than a row whose product no longer has a reader.
    expect(rows.runs()[0]!.outcome).toBe("completed");
    expect(rows.runs()[0]!.searchesUsed).toBe(3);
  });

  it("tallies every product in one read for the list", () => {
    const first = insertProduct();
    const second = insertProduct();

    closeRun(
      ctx.db,
      openRun(ctx.db),
      summary({
        perProduct: [
          outcome(first.id),
          outcome(second.id, { pricePointsWritten: 2, offersRejected: 6 }),
        ],
      }),
    );

    const tallies = selectProductRunTallies(ctx.db);
    expect(tallies.get(first.id)).toEqual({
      runsCovered: 1,
      runsWithoutResult: 1,
      offersSeen: 8,
    });
    expect(tallies.get(second.id)?.runsWithoutResult).toBe(0);
    // A product with no record at all is absent, not zero.
    expect(tallies.has(9999)).toBe(false);
  });
});
