/**
 * What the recorded runs are allowed to say.
 *
 * The records have had one reader — an indicator showing the last run in a
 * line. Everything else a run stores has been on disk and unreachable, which
 * is the same failure the record was built to prevent, one level up: the
 * worker used to print a careful summary that vanished with the terminal, and
 * then stored one that nothing read.
 *
 * Two rules shape everything here, both inherited rather than invented:
 *
 * - **Absent is not zero.** An interrupted run has no counts, because it spent
 *   work nobody counted. Rendering them as zeros would state it spent none.
 * - **Nothing beyond the records.** They begin whenever they began, so no
 *   rate, no trend, no claim about now. A raw count with its basis is honest;
 *   a percentage hides how little it was computed from.
 */
import { inArray } from "drizzle-orm";

import type { AppDatabase } from "@/db/index";
import {
  selectFailuresForRuns,
  selectRuns,
  tallyFailuresByProduct,
} from "@/db/runs";
import { products } from "@/db/schema";

import { formatMoment } from "./product";

export interface RunFailureView {
  productTitle: string;
  /** Null when the product no longer exists — named, but nowhere to link. */
  productId: number | null;
  query: string | null;
  message: string;
}

export interface RunEntry {
  id: number;
  startedAt: string;
  /** Null while a run is still open. */
  finishedAt: string | null;
  outcome: "completed" | "interrupted" | "running";
  /** Somebody asked for it; otherwise the schedule did. */
  onRequest: boolean;
  /**
   * The counts, or null together with the reason they are missing.
   *
   * One field rather than five nullable numbers: they are absent as a set, for
   * one reason, and five separate nulls would invite filling in whichever
   * happened to be convenient.
   */
  counts: {
    searchesUsed: number;
    offersSeen: number;
    pricePointsCreated: number;
    reviewItemsCreated: number;
    alertsSent: number;
    budgetExhausted: boolean;
  } | null;
  /** Why `counts` is null. Never shown when counts are present. */
  countsAbsentBecause: string | null;
  failures: RunFailureView[];
}

export interface RecurringFailure {
  productTitle: string;
  /** Null when the product is gone; the entry still names it. */
  productId: number | null;
  failures: number;
  runsAffected: number;
  queries: string[];
  lastFailedAt: string;
}

export interface RunHistoryView {
  runs: RunEntry[];
  /** Products that failed, most persistent first. Empty when none did. */
  recurring: RecurringFailure[];
  /**
   * What every count on this screen is drawn from. A tally without it says
   * "failed 11 times" and leaves out "of 12 recorded runs, since 12 July".
   */
  basis: { runsRecorded: number; since: string | null };
}

const INTERRUPTED =
  "Der Suchlauf kam nicht bis zum Ende. Was er verbraucht hat, ist nicht gezählt.";
const STILL_OPEN = "Der Suchlauf ist noch offen.";

export function loadRunHistory(db: AppDatabase): RunHistoryView {
  const rows = selectRuns(db);
  const failures = selectFailuresForRuns(
    db,
    rows.map((run) => run.id),
  );

  // Which referenced products still exist, asked once rather than per failure.
  const referenced = [
    ...new Set(
      failures
        .map((failure) => failure.productId)
        .filter((id): id is number => id !== null),
    ),
  ];
  const alive = new Set(
    referenced.length === 0
      ? []
      : db
          .select({ id: products.id })
          .from(products)
          .where(inArray(products.id, referenced))
          .all()
          .map((row) => row.id),
  );

  const linkable = (id: number | null): number | null =>
    id !== null && alive.has(id) ? id : null;

  const byRun = new Map<number, RunFailureView[]>();
  for (const failure of failures) {
    byRun.set(failure.runId, [
      ...(byRun.get(failure.runId) ?? []),
      {
        productTitle: failure.productTitle,
        productId: linkable(failure.productId),
        query: failure.query,
        message: failure.message,
      },
    ]);
  }

  const entries: RunEntry[] = rows.map((run) => {
    const outcome = run.outcome ?? "running";

    // Present only when the run completed. Drizzle types them nullable, and
    // they are null for exactly the runs that did not finish.
    const complete =
      run.outcome === "completed" &&
      run.searchesUsed !== null &&
      run.offersSeen !== null &&
      run.pricePointsCreated !== null &&
      run.reviewItemsCreated !== null &&
      run.alertsSent !== null;

    return {
      id: run.id,
      startedAt: formatMoment(run.startedAt),
      finishedAt: run.finishedAt === null ? null : formatMoment(run.finishedAt),
      outcome,
      onRequest: run.trigger === "manual",
      counts: complete
        ? {
            searchesUsed: run.searchesUsed!,
            offersSeen: run.offersSeen!,
            pricePointsCreated: run.pricePointsCreated!,
            reviewItemsCreated: run.reviewItemsCreated!,
            alertsSent: run.alertsSent!,
            budgetExhausted: run.budgetExhausted === true,
          }
        : null,
      countsAbsentBecause: complete
        ? null
        : outcome === "running"
          ? STILL_OPEN
          : INTERRUPTED,
      failures: byRun.get(run.id) ?? [],
    };
  });

  const tallies = tallyFailuresByProduct(
    new Map(rows.map((run) => [run.id, run])),
    failures,
  );

  return {
    runs: entries,
    recurring: tallies.map((tally) => ({
      productTitle: tally.productTitle,
      productId: linkable(tally.productId),
      failures: tally.failures,
      runsAffected: tally.runsAffected,
      queries: tally.queries,
      lastFailedAt: formatMoment(tally.lastFailedAt),
    })),
    basis: {
      runsRecorded: rows.length,
      since:
        rows.length === 0
          ? null
          : formatMoment(rows[rows.length - 1]!.startedAt),
    },
  };
}
