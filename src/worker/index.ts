/**
 * The scheduler process.
 *
 * Deliberately its own process, not part of Next.js: a job tied to a request
 * lifecycle stops exactly when a background watcher should be working.
 *
 * Kept thin on purpose. Everything that can be decided without a clock lives
 * in `runtime.ts` and is tested there; this file is the wiring, and wiring is
 * verified by running it.
 *
 * Usage:
 *   pnpm worker         long-running, on the configured schedule
 *   pnpm worker:once    one run, then exit
 */
import cron from "node-cron";

import { closeDb, getDb } from "@/db/index";
import { closeRun, interruptRun, interruptStaleRuns, openRun } from "@/db/runs";
import { loadEnvFile } from "@/lib/cli";
import { resolveTimeZone } from "@/lib/config";
import { runPipeline, type RunSummary } from "@/lib/pipeline/run";
import { searchGoogleShopping } from "@/lib/search/serpapi";

import {
  DEFAULT_SCHEDULE,
  LATE_START_TOLERANCE_MS,
  checkSchedule,
  createRunGuard,
  describeOccasion,
  describeStaleRuns,
  describeStartup,
  formatSummary,
  prepareWorkerStart,
  releaseOwnershipAndClose,
} from "./runtime";
import {
  acquireWorkerOwnership,
  type WorkerOwnershipHandle,
} from "./ownership";

function timestamp(): string {
  return new Intl.DateTimeFormat("de-DE", {
    dateStyle: "short",
    timeStyle: "medium",
  }).format(new Date());
}

const guard = createRunGuard();
/** Set by the first signal. A run in progress ends before its next product. */
let stopping = false;
let ownership: WorkerOwnershipHandle | null = null;

function exit(code: number): never {
  const currentOwnership = ownership;
  ownership = null;
  releaseOwnershipAndClose(currentOwnership, closeDb);
  process.exit(code);
}

/**
 * The first signal lets the product in hand finish; the second does not wait.
 *
 * After the second, the run's record stays open. Nothing here can say what
 * state the run was in, and the next start settles it.
 */
function handleSignal(): void {
  if (stopping) {
    console.log(`\n[${timestamp()}] Sofort beendet.`);
    exit(1);
  }
  stopping = true;

  if (!guard.isRunning()) {
    console.log(`\n[${timestamp()}] Beendet.`);
    exit(0);
  }
  console.log(
    `\n[${timestamp()}] Beende nach dem laufenden Produkt. Noch einmal Strg+C beendet sofort.`,
  );
}

async function executeRun(label: string): Promise<RunSummary | null> {
  console.log(`\n[${timestamp()}] Lauf gestartet (${label})`);

  const db = getDb();
  let runId: number | null = null;

  try {
    // Recorded before any work. A row written only on success is missing in
    // exactly the case worth seeing, and an absent row reads as "the worker
    // never started" — which is the confusion this record exists to end.
    runId = openRun(db);

    const summary = await runPipeline(db, {
      search: searchGoogleShopping,
      shouldStop: () => stopping,
    });
    console.log(formatSummary(summary));
    // Same value feeds both, so the printed report and the stored row cannot
    // describe the same run differently. A run cut short has no counts worth
    // keeping: they would read as what a whole run found.
    if (summary.stopped) interruptRun(db, runId);
    else closeRun(db, runId, summary);
    return summary;
  } catch (error) {
    // The pipeline collects failures rather than throwing, so reaching here
    // means something outside it broke. Report it; do not take the process
    // down on a scheduled run.
    console.error(
      `[${timestamp()}] Lauf abgebrochen: ${error instanceof Error ? error.message : String(error)}`,
    );
    // Known to have ended without finishing. Leaving it open would work — the
    // next startup settles it — but that startup may be a day away.
    if (runId !== null) interruptRun(db, runId);
    return null;
  }
}

async function main(): Promise<void> {
  loadEnvFile();

  const once = process.argv.includes("--once");

  let databaseOpened = true;
  try {
    getDb();
  } catch {
    databaseOpened = false;
  }

  const schedule = checkSchedule(
    process.env["WORKER_SCHEDULE"]?.trim() || DEFAULT_SCHEDULE,
    (expr) => cron.validate(expr),
  );

  const timeZone = resolveTimeZone(process.env);
  const startup = describeStartup(
    process.env,
    databaseOpened,
    schedule,
    timeZone,
  );

  console.log("Preiswächter-Worker");
  for (const line of startup.lines) console.log(line);

  if (startup.fatal) {
    console.error("\n  Start abgebrochen.\n");
    process.exit(1);
  }

  // Ownership restores the premise behind startup recovery: this is the one
  // moment at which no other worker can still be completing an open run. A
  // contender exits before it can settle history or spend search quota.
  const preparation = prepareWorkerStart({
    acquireOwnership: () => acquireWorkerOwnership(getDb()),
    recoverInterruptedRuns: () => interruptStaleRuns(getDb()),
  });
  if (preparation.kind !== "ready") {
    console.error(`\n${preparation.message}\n`);
    closeDb();
    process.exit(1);
  }
  ownership = preparation.ownership;

  const staleNote = describeStaleRuns(preparation.interruptedRuns);
  if (staleNote !== null) console.warn(staleNote);

  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, handleSignal);
  }

  if (once) {
    guard.tryStart();
    const summary = await executeRun("einmalig");
    // A caller must be able to tell a clean run from one with failures.
    const clean =
      summary !== null && !summary.stopped && summary.failures.length === 0;
    exit(clean ? 0 : 1);
  }

  // Unreachable: both are fatal above. The checks narrow the types.
  if (!schedule.valid || !timeZone.valid) return;

  // Passed explicitly rather than left to the process clock: a zone inherited
  // from the environment cannot be reported back reliably, and the startup line
  // above would then be guessing at what it just claimed.
  cron.schedule(
    schedule.expression,
    ({ date: planned }) => {
      if (!guard.tryStart()) {
        // Dropped, not queued — and said out loud, because repeated skips mean
        // the schedule is too tight for the work.
        console.warn(
          `[${timestamp()}] Übersprungen: der vorige Lauf läuft noch.`,
        );
        return;
      }

      void executeRun(describeOccasion(planned, new Date())).finally(() => {
        guard.finish();
        if (stopping) exit(0);
      });
    },
    {
      timezone: timeZone.zone,
      missedExecutionTolerance: LATE_START_TOLERANCE_MS,
    },
  );

  console.log(`\n  Warte auf den Zeitplan. Beenden mit Strg+C.\n`);
}

main().catch((error: unknown) => {
  console.error(error);
  exit(1);
});
