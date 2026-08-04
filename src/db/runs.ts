/**
 * Recording what the worker did, so the outcome outlives the process.
 *
 * The ordering is the load-bearing part, and it is the opposite of the
 * intuitive one: **the row is written when the run starts**. A row written only
 * on success is missing in exactly the case worth seeing — a crash, a kill, a
 * machine that slept — and an absent row is indistinguishable from "the worker
 * never started". That confusion is the whole reason this module exists: a
 * worker whose credentials expired keeps starting on schedule, fails every
 * query, and looks identical to a week in which no price moved.
 *
 * The mapping from `RunSummary` to stored columns lives here rather than in
 * `src/worker/runtime.ts` because it is about this table's shape. It stays a
 * pure exported function so it is tested like the rest of the worker's
 * decisions, and so the printed report and the stored row provably derive from
 * one value.
 */
import { and, desc, eq, inArray, isNull } from "drizzle-orm";

import type { RunSummary } from "@/lib/pipeline/run";
import { redactTopic } from "@/lib/notify/ntfy";
import { redactKey } from "@/lib/search/serpapi";

import type { AppDatabase } from "./index";
import {
  products,
  runFailures,
  runProductOutcomes,
  runProductRejections,
  runs,
  type RunFailureRow,
  type RunRow,
} from "./schema";

/** Only the variables that hold a secret; nothing here reads anything else. */
export interface SecretEnv {
  SERPAPI_KEY?: string | undefined;
  NTFY_TOPIC?: string | undefined;
  ANTHROPIC_API_KEY?: string | undefined;
  // Index signature so `process.env` is assignable: TypeScript treats an
  // all-optional interface as a weak type and rejects it otherwise.
  [key: string]: string | undefined;
}

/**
 * Strips every known secret from a string bound for storage.
 *
 * Stored failure messages are displayed and kept indefinitely, which makes them
 * a worse place for a leaked credential than a log line. Both helpers are the
 * ones the search and notify layers already use — `redactKey` is a generic
 * "remove this exact string" despite its name, so reusing it for the third
 * secret is reuse rather than a second implementation.
 */
export function redactSecrets(
  text: string,
  env: SecretEnv = process.env,
): string {
  let out = redactKey(text, env.SERPAPI_KEY);
  out = redactTopic(out, env.NTFY_TOPIC);
  return redactKey(out, env.ANTHROPIC_API_KEY);
}

/** The columns a completed run fills in. Pure, so it can be asserted directly. */
export function toStoredOutcome(summary: RunSummary): {
  searchesUsed: number;
  offersSeen: number;
  pricePointsCreated: number;
  matchesRecorded: number;
  reviewItemsCreated: number;
  duplicatesSkipped: number;
  alertsSent: number;
  budgetExhausted: boolean;
  unprocessedCount: number;
} {
  return {
    searchesUsed: summary.searchesUsed,
    offersSeen: summary.offersSeen,
    pricePointsCreated: summary.pricePointsCreated,
    matchesRecorded: summary.matchesRecorded,
    reviewItemsCreated: summary.reviewItemsCreated,
    duplicatesSkipped: summary.duplicatesSkipped,
    alertsSent: summary.alertsSent,
    budgetExhausted: summary.budgetExhausted,
    unprocessedCount: summary.unprocessedProductIds.length,
  };
}

/** Opens a run. Called before any work, and returns the id to close it with. */
export function openRun(db: AppDatabase, startedAt = new Date()): number {
  return db.insert(runs).values({ startedAt }).returning({ id: runs.id }).get()
    .id;
}

/**
 * Completes an open run with what it did.
 *
 * Updates rather than inserts, and only a row that is still open: closing twice
 * must not produce a second record, and must not overwrite a run already
 * settled as interrupted by a later startup.
 */
export function closeRun(
  db: AppDatabase,
  runId: number,
  summary: RunSummary,
  env: SecretEnv = process.env,
  finishedAt = new Date(),
): void {
  db.transaction((tx) => {
    const updated = tx
      .update(runs)
      .set({
        finishedAt,
        outcome: "completed",
        ...toStoredOutcome(summary),
      })
      .where(and(eq(runs.id, runId), isNull(runs.outcome)))
      .returning({ id: runs.id })
      .all();

    // Already settled — by a later startup that found this row open, which
    // means another process concluded this run was dead. It must not be
    // rewritten as completed afterwards: an outcome is written once, and a
    // straggler claiming success would contradict a record already read.
    if (updated.length === 0) return;

    for (const failure of summary.failures) {
      tx.insert(runFailures)
        .values({
          runId,
          productId: failure.productId,
          // Copied, not referenced: a failure has to stay readable after the
          // product it names is deleted.
          productTitle: failure.productTitle,
          ...(failure.query === undefined
            ? {}
            : { query: redactSecrets(failure.query, env) }),
          message: redactSecrets(failure.message, env),
        })
        .run();
    }

    // Written in the same transaction as the run's own outcome, and behind the
    // same guard: a run already settled as interrupted gains no counts, and it
    // must gain no per-product records either — they belong to an outcome that
    // was not accepted.
    //
    // Products deleted since the run are skipped rather than allowed to abort
    // the transaction. The app and the worker run at the same time, so a
    // product can disappear mid-run; the foreign key would then throw and take
    // the entire run record with it — losing the evidence to preserve a row
    // whose product, by design, no longer has a reader.
    const live = new Set(
      tx
        .select({ id: products.id })
        .from(products)
        .all()
        .map((p) => p.id),
    );

    for (const outcome of summary.perProduct) {
      if (!live.has(outcome.productId)) continue;

      tx.insert(runProductOutcomes)
        .values({
          runId,
          productId: outcome.productId,
          finishedAt,
          searchesUsed: outcome.searchesUsed,
          offersSeen: outcome.offersSeen,
          offersRejected: outcome.offersRejected,
          offersDecided: outcome.offersDecided,
          duplicatesSkipped: outcome.duplicatesSkipped,
          pricePointsWritten: outcome.pricePointsWritten,
          reviewItemsCreated: outcome.reviewItemsCreated,
        })
        .run();

      for (const rejection of outcome.rejections) {
        tx.insert(runProductRejections)
          .values({
            runId,
            productId: outcome.productId,
            reasonRule: rejection.rule,
            // No redaction pass: `rejectionKey` can only produce the
            // specification's own values, and a specification holds no
            // credential. Redacting here would suggest it might.
            reasonDetail: rejection.detail,
            count: rejection.count,
          })
          .run();
      }
    }
  });
}

/**
 * Closes one run as interrupted.
 *
 * Used when the run is known to have ended without finishing — the pipeline
 * threw, so there is no summary to record. Leaving it open would work too (the
 * next startup would settle it), but that would report a run as interrupted
 * only after the *next* start, which may be a day away.
 */
export function interruptRun(
  db: AppDatabase,
  runId: number,
  finishedAt = new Date(),
): void {
  db.update(runs)
    .set({ finishedAt, outcome: "interrupted" })
    .where(and(eq(runs.id, runId), isNull(runs.outcome)))
    .run();
}

/**
 * Closes anything a previous process left open, as interrupted.
 *
 * Called at startup, before anything is scheduled — the one moment at which
 * nothing else is in flight, so the question can be answered without guessing.
 * Deliberately **not** decided from how long a row has been open: that needs a
 * staleness threshold, and any threshold is wrong for every schedule but the
 * one it was chosen for.
 *
 * Returns how many were closed. A number that is regularly non-zero says runs
 * are being cut short every night, which is worth saying out loud.
 */
export function interruptStaleRuns(
  db: AppDatabase,
  finishedAt = new Date(),
): number {
  return db
    .update(runs)
    .set({ finishedAt, outcome: "interrupted" })
    .where(isNull(runs.outcome))
    .returning({ id: runs.id })
    .all().length;
}

/** The most recent run by start time, or null when none was ever recorded. */
export function selectLatestRun(db: AppDatabase): RunRow | null {
  return (
    db.select().from(runs).orderBy(desc(runs.startedAt), desc(runs.id)).get() ??
    null
  );
}

/** Every recorded run, newest first. */
export function selectRuns(db: AppDatabase): RunRow[] {
  return db
    .select()
    .from(runs)
    .orderBy(desc(runs.startedAt), desc(runs.id))
    .all();
}

/** Failures of the given runs, in one read rather than one per run. */
export function selectFailuresForRuns(
  db: AppDatabase,
  runIds: readonly number[],
): RunFailureRow[] {
  if (runIds.length === 0) return [];

  return db
    .select()
    .from(runFailures)
    .where(inArray(runFailures.runId, [...runIds]))
    .all();
}

/**
 * How often each product has failed, across how many runs, since when.
 *
 * This is the question `run_failures` was normalised for: not "did something
 * fail" but "which product fails every night". Two failures of one product in
 * one run are two failures — three failing queries in a night is worse than
 * one — but `runsAffected` counts runs, because that is what "every night"
 * means.
 *
 * **Grouped by product id, displayed by the newest recorded title.** The title
 * on a failure is the one the product had when the run happened, and titles
 * are editable: grouping by name would split one product's history at the
 * moment it was renamed, which is exactly when somebody was already looking at
 * it. The id survives a rename, and it survives deletion too — the column
 * carries no foreign key, so a deleted product's failures keep pointing at an
 * id that no longer resolves, which is why the title is stored at all.
 */
export interface ProductFailureTally {
  productId: number;
  /** The title recorded on the most recent failure, so a rename shows through. */
  productTitle: string;
  failures: number;
  runsAffected: number;
  /** The queries seen failing, deduplicated. Empty when none was tied to one. */
  queries: string[];
  lastFailedAt: Date;
}

export function tallyFailuresByProduct(
  runsById: ReadonlyMap<number, RunRow>,
  failures: readonly RunFailureRow[],
): ProductFailureTally[] {
  const byProduct = new Map<
    number,
    {
      productTitle: string;
      failures: number;
      runIds: Set<number>;
      queries: Set<string>;
      lastFailedAt: Date;
    }
  >();

  for (const failure of failures) {
    const at = runsById.get(failure.runId)?.startedAt;
    // A failure whose run is not in the given set has no date to compare, and
    // counting it would inflate a tally against runs the caller did not read.
    if (at === undefined || failure.productId === null) continue;

    const entry = byProduct.get(failure.productId) ?? {
      productTitle: failure.productTitle,
      failures: 0,
      runIds: new Set<number>(),
      queries: new Set<string>(),
      lastFailedAt: at,
    };

    entry.failures += 1;
    entry.runIds.add(failure.runId);
    if (failure.query !== null) entry.queries.add(failure.query);
    if (at >= entry.lastFailedAt) {
      entry.lastFailedAt = at;
      // The newest title wins, so a renamed product reads as it is called now.
      entry.productTitle = failure.productTitle;
    }

    byProduct.set(failure.productId, entry);
  }

  return [...byProduct.entries()]
    .map(([productId, entry]) => ({
      productId,
      productTitle: entry.productTitle,
      failures: entry.failures,
      runsAffected: entry.runIds.size,
      queries: [...entry.queries],
      lastFailedAt: entry.lastFailedAt,
    }))
    .sort(
      (a, b) =>
        b.runsAffected - a.runsAffected ||
        b.failures - a.failures ||
        b.lastFailedAt.getTime() - a.lastFailedAt.getTime(),
    );
}

/**
 * What the recorded runs add up to.
 *
 * A **floor**, and the caller must present it as one. Two things spend search
 * quota without passing through a recorded run: the manual capture script,
 * which exists precisely to make one metered request by hand, and any run from
 * before this table existed. The sum therefore misses work that really
 * happened, and a figure that under-reports spending is worse than none — it
 * reads as headroom.
 *
 * `since` is returned with it for the same reason: a total over records means
 * nothing without knowing how far back the records reach.
 */
export interface RunTotals {
  /** Runs that recorded a count. Open and interrupted runs record none. */
  runsCounted: number;
  searchesUsed: number;
  /** Start of the earliest recorded run, or null when there are none. */
  since: Date | null;
}

export function selectRunTotals(db: AppDatabase): RunTotals {
  // Only completed runs carry counts. An interrupted one contributes nothing,
  // which is not the same as contributing zero — it spent searches nobody
  // counted, and treating it as zero would be the under-reporting this whole
  // shape warns about, wearing a smaller hat.
  const rows = db
    .select({ searchesUsed: runs.searchesUsed, startedAt: runs.startedAt })
    .from(runs)
    .all();

  const counted = rows.filter((row) => row.searchesUsed !== null);

  return {
    runsCounted: counted.length,
    searchesUsed: counted.reduce(
      (sum, row) => sum + (row.searchesUsed ?? 0),
      0,
    ),
    // Anchored to the earliest run of any kind, not only counted ones: the
    // records reach back that far even where they hold no number.
    since:
      rows.length === 0
        ? null
        : rows.reduce(
            (earliest, row) =>
              row.startedAt < earliest ? row.startedAt : earliest,
            rows[0]!.startedAt,
          ),
  };
}

/** How many failures a run recorded. Cheaper than reading them to count. */
export function countRunFailures(db: AppDatabase, runId: number): number {
  return db
    .select({ id: runFailures.id })
    .from(runFailures)
    .where(eq(runFailures.runId, runId))
    .all().length;
}

// ---------------------------------------------------------------------------
// What the runs recorded about one product
// ---------------------------------------------------------------------------

/**
 * A product's record across the runs that reached it.
 *
 * `runsCovered` is **not** the number of recorded runs. It is the number of
 * runs holding an outcome for *this* product, and the two differ for three
 * reasons that all mean "not searched" rather than "searched and found
 * nothing": the budget ran out before the product, the run predates this
 * table, or the product did not exist yet. Anything computing a rate from the
 * wrong denominator would report a product as failing more often than it was
 * even tried.
 */
export interface ProductRunRecord {
  runsCovered: number;
  /** Runs that reached the product and produced no price point. */
  runsWithoutResult: number;
  offersSeen: number;
  offersRejected: number;
  offersDecided: number;
  pricePointsWritten: number;
  reviewItemsCreated: number;
  /**
   * How many of the product's search queries failed across those runs.
   *
   * Read from `run_failures` rather than stored a second time. It is what
   * keeps "no offers came back" from being read as "nobody sells this": a run
   * whose queries all errored also saw no offers, and the two say opposite
   * things about what to do.
   */
  queryFailures: number;
  /** Start of the earliest run holding a record for this product. */
  since: Date | null;
  /** Most frequent first. */
  rejections: { rule: string; detail: string; count: number }[];
}

export function selectProductRunRecord(
  db: AppDatabase,
  productId: number,
): ProductRunRecord {
  const outcomes = db
    .select({
      runId: runProductOutcomes.runId,
      startedAt: runs.startedAt,
      offersSeen: runProductOutcomes.offersSeen,
      offersRejected: runProductOutcomes.offersRejected,
      offersDecided: runProductOutcomes.offersDecided,
      pricePointsWritten: runProductOutcomes.pricePointsWritten,
      reviewItemsCreated: runProductOutcomes.reviewItemsCreated,
    })
    .from(runProductOutcomes)
    .innerJoin(runs, eq(runs.id, runProductOutcomes.runId))
    .where(eq(runProductOutcomes.productId, productId))
    .all();

  const runIds = outcomes.map((row) => row.runId);

  const rejectionRows =
    runIds.length === 0
      ? []
      : db
          .select({
            rule: runProductRejections.reasonRule,
            detail: runProductRejections.reasonDetail,
            count: runProductRejections.count,
          })
          .from(runProductRejections)
          .where(
            and(
              eq(runProductRejections.productId, productId),
              inArray(runProductRejections.runId, runIds),
            ),
          )
          .all();

  // Summed across runs: the question is which rule keeps turning this
  // product's offers away, not which one did so last night.
  const byKey = new Map<
    string,
    { rule: string; detail: string; count: number }
  >();
  for (const row of rejectionRows) {
    // Not a delimiter inside a template string: a detail is specification text
    // and may contain one, which would merge two distinct reasons.
    const key = JSON.stringify([row.rule, row.detail]);
    const existing = byKey.get(key);
    if (existing === undefined) byKey.set(key, { ...row });
    else existing.count += row.count;
  }

  const queryFailures =
    runIds.length === 0
      ? 0
      : db
          .select({ id: runFailures.id })
          .from(runFailures)
          .where(
            and(
              eq(runFailures.productId, productId),
              inArray(runFailures.runId, runIds),
            ),
          )
          .all().length;

  const sum = (pick: (row: (typeof outcomes)[number]) => number) =>
    outcomes.reduce((total, row) => total + pick(row), 0);

  return {
    runsCovered: outcomes.length,
    runsWithoutResult: outcomes.filter((row) => row.pricePointsWritten === 0)
      .length,
    offersSeen: sum((row) => row.offersSeen),
    offersRejected: sum((row) => row.offersRejected),
    offersDecided: sum((row) => row.offersDecided),
    pricePointsWritten: sum((row) => row.pricePointsWritten),
    reviewItemsCreated: sum((row) => row.reviewItemsCreated),
    queryFailures,
    since:
      outcomes.length === 0
        ? null
        : outcomes.reduce(
            (earliest, row) =>
              row.startedAt < earliest ? row.startedAt : earliest,
            outcomes[0]!.startedAt,
          ),
    rejections: [...byKey.values()].sort(
      (a, b) => b.count - a.count || a.rule.localeCompare(b.rule),
    ),
  };
}

/** Just enough for a list row: was this product reached, and did it produce? */
export interface ProductRunTally {
  runsCovered: number;
  runsWithoutResult: number;
  offersSeen: number;
}

/**
 * One query for every product, not one per row.
 *
 * The list renders every tracked product; a per-row read would turn a table
 * into N round trips for a fact that is a single grouped scan.
 */
export function selectProductRunTallies(
  db: AppDatabase,
): Map<number, ProductRunTally> {
  const rows = db
    .select({
      productId: runProductOutcomes.productId,
      offersSeen: runProductOutcomes.offersSeen,
      pricePointsWritten: runProductOutcomes.pricePointsWritten,
    })
    .from(runProductOutcomes)
    .all();

  const tallies = new Map<number, ProductRunTally>();

  for (const row of rows) {
    const entry = tallies.get(row.productId) ?? {
      runsCovered: 0,
      runsWithoutResult: 0,
      offersSeen: 0,
    };

    entry.runsCovered += 1;
    if (row.pricePointsWritten === 0) entry.runsWithoutResult += 1;
    entry.offersSeen += row.offersSeen;

    tallies.set(row.productId, entry);
  }

  return tallies;
}
