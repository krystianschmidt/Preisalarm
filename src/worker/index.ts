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
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import cron from "node-cron";

import { closeDb, getDb } from "@/db/index";
import { closeRun, interruptRun, interruptStaleRuns, openRun } from "@/db/runs";
import { resolveTimeZone } from "@/lib/config";
import { runPipeline, type RunSummary } from "@/lib/pipeline/run";
import { searchGoogleShopping } from "@/lib/search/serpapi";

import {
  DEFAULT_SCHEDULE,
  checkSchedule,
  createRunGuard,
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

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

/**
 * Where a `.env` might be, most specific first.
 *
 * The path derived from this file's location holds while the file sits two
 * levels below the project root, and stops holding once it is bundled into a
 * single output file — where it would point *above* the project and could pick
 * up a stranger's file. The working directory is what `pnpm worker` gives, and
 * in a container there is no file at all: configuration arrives as environment.
 */
function envFileCandidates(): string[] {
  return [join(process.cwd(), ".env"), join(PROJECT_ROOT, ".env")];
}

/** Minimal .env reader; Node 20.11 predates `process.loadEnvFile`. */
function loadEnvFile(path: string): void {
  if (!existsSync(path)) return;

  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;

    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key && process.env[key] === undefined) process.env[key] = value;
  }
}

function timestamp(): string {
  return new Intl.DateTimeFormat("de-DE", {
    dateStyle: "short",
    timeStyle: "medium",
  }).format(new Date());
}

/** Set by a signal handler; checked at product boundaries by the pipeline caller. */
let shuttingDown = false;
let ownership: WorkerOwnershipHandle | null = null;

function closeWorker(): void {
  const currentOwnership = ownership;
  ownership = null;
  releaseOwnershipAndClose(currentOwnership, closeDb);
}

async function executeRun(label: string): Promise<RunSummary | null> {
  console.log(`\n[${timestamp()}] Lauf gestartet (${label})`);

  const db = getDb();
  // Recorded before any work. A row written only on success is missing in
  // exactly the case worth seeing, and an absent row reads as "the worker
  // never started" — which is the confusion this record exists to end.
  const runId = openRun(db);

  try {
    const summary = await runPipeline(db, {
      search: searchGoogleShopping,
    });
    console.log(formatSummary(summary));
    // Same value feeds both, so the printed report and the stored row cannot
    // describe the same run differently.
    closeRun(db, runId, summary);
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
    interruptRun(db, runId);
    return null;
  }
}

async function main(): Promise<void> {
  // First file wins; `loadEnvFile` never overwrites an already-set variable,
  // so a real environment still beats every file.
  for (const candidate of envFileCandidates()) loadEnvFile(candidate);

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

  if (once) {
    const summary = await executeRun("einmalig");
    closeWorker();
    // A caller must be able to tell a clean run from one with failures.
    process.exit(summary === null || summary.failures.length > 0 ? 1 : 0);
  }

  const guard = createRunGuard();

  // Unreachable: both are fatal above. The checks narrow the types.
  if (!schedule.valid || !timeZone.valid) return;

  // Passed explicitly rather than left to the process clock: a zone inherited
  // from the environment cannot be reported back reliably, and the startup line
  // above would then be guessing at what it just claimed.
  cron.schedule(
    schedule.expression,
    () => {
      if (shuttingDown) return;

      if (!guard.tryStart()) {
        // Dropped, not queued — and said out loud, because repeated skips mean
        // the schedule is too tight for the work.
        console.warn(
          `[${timestamp()}] Übersprungen: der vorige Lauf läuft noch.`,
        );
        return;
      }

      void executeRun("planmäßig").finally(() => guard.finish());
    },
    { timezone: timeZone.zone },
  );

  console.log(`\n  Warte auf den Zeitplan. Beenden mit Strg+C.\n`);

  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, () => {
      if (shuttingDown) return;
      shuttingDown = true;

      // The in-flight product still finishes: shutdown is not instant, and
      // stopping mid-product would leave price points written with alerting
      // never evaluated.
      //
      // An in-flight run's record is deliberately left open. Completing it
      // here would record work that was not done, and marking it interrupted
      // would race the run that may still be closing itself normally. The next
      // startup settles it, which is the one moment nothing else is in flight.
      console.log(
        `\n[${timestamp()}] Beende — kein weiterer Lauf wird gestartet.`,
      );
      closeWorker();
      process.exit(0);
    });
  }
}

main().catch((error: unknown) => {
  console.error(error);
  closeWorker();
  process.exit(1);
});
