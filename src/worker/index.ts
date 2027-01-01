/**
 * The worker process: searches on schedule and does what the app asks for.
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
import { eq } from "drizzle-orm";
import cron, { type ScheduledTask } from "node-cron";

import { closeDb, getDb } from "@/db/index";
import { claimNextJob, finishJob, settleJobs } from "@/db/jobs";
import { WHY_NO_SEARCH } from "@/db/mutations";
import { selectActiveProducts, selectDueProducts } from "@/db/queries";
import { storeQuota } from "@/db/quota";
import {
  closeRun,
  interruptRun,
  interruptStaleRuns,
  openRun,
  redactSecrets,
} from "@/db/runs";
import {
  products,
  type JobRow,
  type ProductRow,
  type RunRow,
} from "@/db/schema";
import { readSchedule, readSetting } from "@/db/settings";
import {
  HEARTBEAT_MS,
  writeWorkerReport,
  type WorkerActivity,
} from "@/db/worker-status";
import { loadEnvFile } from "@/lib/cli";
import { isConfigured, resolveTimeZone } from "@/lib/config";
import { sendTestMessage } from "@/lib/notify/ntfy";
import { pagesAllowed } from "@/lib/pipeline/allowance";
import { fetchModelDetails } from "@/lib/pipeline/details";
import { lookAtProduct } from "@/lib/pipeline/look";
import { readProduct } from "@/lib/pipeline/read";
import { runPipeline, type RunSummary } from "@/lib/pipeline/run";
import { settleAll } from "@/lib/pipeline/settle";
import {
  cronExpressions,
  describeSchedule,
  resolveSchedule,
  type Schedule,
} from "@/lib/schedule";
import { fetchSearchQuota } from "@/lib/search/account";
import { LIVE_SOURCES } from "@/lib/search/sources";

import { createAssistant } from "./assistant";
import { mindProblem } from "./problem";
import {
  LATE_START_TOLERANCE_MS,
  checkSchedule,
  createRunPlan,
  describeDetailsResult,
  describeLookResult,
  describeOccasion,
  describeReadingResult,
  describeSearchResult,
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

/** How soon a request from the app is noticed. One small read each time. */
const POLL_MS = 2_000;

/** How old the number of searches left may get while nothing is searched. */
const QUOTA_REFRESH_MS = 6 * 60 * 60 * 1000;

function timestamp(): string {
  return new Intl.DateTimeFormat("de-DE", {
    dateStyle: "short",
    timeStyle: "medium",
  }).format(new Date());
}

function describe(error: unknown): string {
  return redactSecrets(error instanceof Error ? error.message : String(error));
}

const startedAt = new Date();
const plan = createRunPlan();
let ownership: WorkerOwnershipHandle | null = null;
/** Set by the first signal. A run in progress ends before its next product. */
let stopping = false;
let working = false;
let activity: WorkerActivity | null = null;
let tasks: ScheduledTask[] = [];
let quotaAskedAt = 0;

// ---------------------------------------------------------------------------
// The sign of life
// ---------------------------------------------------------------------------

function report(stoppedAt: Date | null = null): void {
  const next = tasks.flatMap((task) => task.getNextRun() ?? []);
  try {
    writeWorkerReport(getDb(), {
      startedAt,
      seenAt: new Date(),
      stoppedAt,
      nextRunAt:
        next.length === 0
          ? null
          : new Date(Math.min(...next.map((date) => date.getTime()))),
      activity,
    });
  } catch (error) {
    // The work matters more than the report about it.
    console.error(`[${timestamp()}] Meldung an die App: ${describe(error)}`);
  }
}

function setActivity(next: WorkerActivity | null): void {
  activity = next;
  report();
}

async function refreshQuota(): Promise<void> {
  if (!isConfigured(process.env, "SERPAPI_KEY")) return;
  // Before asking: a refused question is not repeated every minute either.
  quotaAskedAt = Date.now();
  try {
    const quota = await fetchSearchQuota();
    if (!stopping) storeQuota(getDb(), quota);
  } catch (error) {
    console.warn(`[${timestamp()}] Kontingent: ${describe(error)}`);
  }
}

// ---------------------------------------------------------------------------
// The end
// ---------------------------------------------------------------------------

function exit(code: number): never {
  const currentOwnership = ownership;
  ownership = null;
  // Only a worker that owned the database has reported anything to take back.
  if (currentOwnership !== null) {
    activity = null;
    report(new Date());
  }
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

  if (!working) {
    console.log(`\n[${timestamp()}] Beendet.`);
    exit(0);
  }
  console.log(
    `\n[${timestamp()}] Beende nach dem laufenden Produkt. Noch einmal Strg+C beendet sofort.`,
  );
}

// ---------------------------------------------------------------------------
// The work
// ---------------------------------------------------------------------------

/** The run is over and on record. Nothing that goes wrong here undoes it. */
async function reportProblem(
  summary: RunSummary,
  trigger: RunRow["trigger"],
): Promise<void> {
  try {
    await mindProblem(getDb(), summary, trigger);
  } catch (error) {
    console.warn(
      `[${timestamp()}] Hinweis nicht verschickt: ${describe(error)}`,
    );
  }
}

async function executeRun(
  label: string,
  trigger: RunRow["trigger"],
  selected: ProductRow[],
): Promise<{ runId: number; summary: RunSummary } | null> {
  console.log(`\n[${timestamp()}] Lauf gestartet (${label})`);

  const db = getDb();
  let runId: number | null = null;

  try {
    // Recorded before any work. A row written only on success is missing in
    // exactly the case worth seeing, and an absent row reads as "the worker
    // never started" — which is the confusion this record exists to end.
    runId = openRun(db, new Date(), trigger);

    const summary = await runPipeline(db, {
      sources: LIVE_SOURCES,
      read: createAssistant(db).read,
      products: selected,
      maxPages: pagesAllowed(db, selected, trigger, process.env),
      shouldStop: () => stopping,
      onProduct: (product, position, total) =>
        setActivity({
          kind: "search",
          productId: product.id,
          productTitle: product.title,
          position,
          total,
        }),
    });
    console.log(formatSummary(summary));
    // Same value feeds both, so the printed report and the stored row cannot
    // describe the same run differently. A run cut short has no counts worth
    // keeping: they would read as what a whole run found.
    if (summary.stopped) interruptRun(db, runId);
    else closeRun(db, runId, summary);
    await reportProblem(summary, trigger);
    return { runId, summary };
  } catch (error) {
    // The pipeline collects failures rather than throwing, so reaching here
    // means something outside it broke. Report it; do not take the process
    // down on a scheduled run.
    console.error(`[${timestamp()}] Lauf abgebrochen: ${describe(error)}`);
    // Known to have ended without finishing. Leaving it open would work — the
    // next startup settles it — but that startup may be a day away.
    if (runId !== null) interruptRun(db, runId);
    return null;
  } finally {
    setActivity(null);
    void refreshQuota();
  }
}

type JobResult = Parameters<typeof finishJob>[2];

const failed = (message: string): JobResult => ({ outcome: "failed", message });

async function searchOnRequest(selected: ProductRow[]): Promise<JobResult> {
  const run = await executeRun("auf Wunsch", "manual", selected);
  return run === null
    ? failed("Die Suche wurde abgebrochen.")
    : { ...describeSearchResult(run.summary), runId: run.runId };
}

async function sendTest(): Promise<JobResult> {
  setActivity({ kind: "test-message" });
  const result = await sendTestMessage(readSetting(getDb(), "appAddress"));
  return result.delivered
    ? {
        outcome: "done",
        message: "Verschickt. Sie müsste jetzt auf dem Handy sein.",
      }
    : failed(result.reason);
}

async function readOnRequest({ title, id }: ProductRow): Promise<JobResult> {
  setActivity({ kind: "read", productTitle: title });
  const db = getDb();
  return describeReadingResult(
    await readProduct(db, id, createAssistant(db).read),
  );
}

async function lookOnRequest({ title, id }: ProductRow): Promise<JobResult> {
  setActivity({ kind: "look", productTitle: title });
  const db = getDb();
  try {
    return describeLookResult(
      await lookAtProduct(db, id, {
        sources: LIVE_SOURCES,
        read: createAssistant(db).read,
      }),
    );
  } finally {
    void refreshQuota();
  }
}

async function fetchDetails(
  { title, id }: ProductRow,
  modelKey: string,
): Promise<JobResult> {
  setActivity({ kind: "details", productTitle: title });
  const db = getDb();
  try {
    return describeDetailsResult(
      await fetchModelDetails(db, id, modelKey, {
        sources: LIVE_SOURCES,
        summarize: createAssistant(db).summarize,
      }),
    );
  } finally {
    void refreshQuota();
  }
}

async function answer(job: JobRow): Promise<JobResult> {
  if (job.kind === "test-message") return sendTest();

  const db = getDb();
  if (job.productId === null) {
    const active = selectActiveProducts(db);
    return active.length === 0
      ? failed("Kein Produkt ist aktiv.")
      : searchOnRequest(active);
  }

  const product = db
    .select()
    .from(products)
    .where(eq(products.id, job.productId))
    .get();
  if (product === undefined) return failed("Das Produkt gibt es nicht mehr.");

  switch (job.kind) {
    case "search":
      // It was active when it was asked for.
      return product.status === "active"
        ? searchOnRequest([product])
        : failed(WHY_NO_SEARCH[product.status]);
    case "read":
      return readOnRequest(product);
    case "look":
      return lookOnRequest(product);
    case "details":
      return fetchDetails(product, job.modelKey ?? "");
  }
}

async function doJob(job: JobRow): Promise<void> {
  let result: JobResult;
  try {
    result = await answer(job);
  } catch (error) {
    result = failed(describe(error));
  } finally {
    setActivity(null);
  }
  finishJob(getDb(), job.id, {
    ...result,
    message: redactSecrets(result.message),
  });
}

async function doPlannedRun(planned: Date, timeZone: string): Promise<void> {
  const now = new Date();
  const label = describeOccasion(planned, now);
  const due = selectDueProducts(getDb(), now, timeZone);

  if (due.length === 0) {
    console.log(`\n[${timestamp()}] Nichts fällig (${label}).`);
    return;
  }
  await executeRun(label, "schedule", due);
}

/**
 * One thing at a time: first what somebody is waiting for, then the planned run.
 */
async function work(timeZone: string): Promise<void> {
  if (working || stopping) return;
  working = true;

  try {
    while (!stopping) {
      const job = claimNextJob(getDb());
      if (job !== null) {
        await doJob(job);
        continue;
      }

      const planned = plan.begin();
      if (planned === null) break;
      try {
        await doPlannedRun(planned, timeZone);
      } finally {
        plan.finish();
      }
    }
  } catch (error) {
    // A database that is busy for a moment. The next look is seconds away.
    console.error(`[${timestamp()}] ${describe(error)}`);
  } finally {
    working = false;
  }

  if (stopping) exit(0);
}

// ---------------------------------------------------------------------------
// The schedule
// ---------------------------------------------------------------------------

const currentSchedule = (): Schedule => readSchedule(getDb(), process.env);

async function follow(schedule: Schedule, timeZone: string): Promise<void> {
  await Promise.all(tasks.map((task) => task.destroy()));

  tasks = cronExpressions(schedule).map((expression) =>
    cron.schedule(
      expression,
      ({ date: planned }) => {
        if (!plan.tick(planned)) {
          // Said out loud, because repeated drops mean the schedule is too
          // tight for the work.
          console.warn(
            `[${timestamp()}] Übersprungen: der vorige Lauf läuft noch.`,
          );
          return;
        }
        void work(timeZone);
      },
      {
        // Passed explicitly rather than left to the process clock: a zone
        // inherited from the environment cannot be reported back reliably.
        timezone: timeZone,
        missedExecutionTolerance: LATE_START_TOLERANCE_MS,
      },
    ),
  );
}

// ---------------------------------------------------------------------------
// The start
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  loadEnvFile();

  const once = process.argv.includes("--once");

  let databaseOpened = true;
  let schedule = resolveSchedule(null, process.env);
  try {
    schedule = currentSchedule();
  } catch {
    databaseOpened = false;
  }

  const timeZone = resolveTimeZone(process.env);
  const startup = describeStartup(
    process.env,
    databaseOpened,
    checkSchedule(schedule, (expression) => cron.validate(expression)),
    timeZone,
  );

  console.log("Preiswächter-Worker");
  for (const line of startup.lines) console.log(line);

  // The second is part of the first. Asked again because it narrows the type.
  if (startup.fatal || !timeZone.valid) {
    console.error("\n  Start abgebrochen.\n");
    process.exit(1);
  }
  const { zone } = timeZone;

  // Ownership restores the premise behind startup recovery: this is the one
  // moment at which no other worker can still be completing an open run. A
  // contender exits before it can settle history or spend search quota.
  const preparation = prepareWorkerStart({
    acquireOwnership: () => acquireWorkerOwnership(getDb()),
    recoverInterruptedRuns: () => {
      settleJobs(getDb());
      return interruptStaleRuns(getDb());
    },
  });
  if (preparation.kind !== "ready") {
    console.error(`\n${preparation.message}\n`);
    closeDb();
    process.exit(1);
  }
  ownership = preparation.ownership;

  const staleNote = describeStaleRuns(preparation.interruptedRuns);
  if (staleNote !== null) console.warn(staleNote);

  for (const problem of settleAll(getDb())) {
    console.warn(`  Nicht neu beurteilt: ${problem}`);
  }

  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, handleSignal);
  }

  if (once) {
    working = true;
    const run = await executeRun(
      "einmalig",
      "manual",
      selectActiveProducts(getDb()),
    );
    // A caller must be able to tell a clean run from one with failures.
    const clean =
      run !== null && !run.summary.stopped && run.summary.failures.length === 0;
    exit(clean ? 0 : 1);
  }

  await follow(schedule, zone);
  report();
  void refreshQuota();

  setInterval(() => {
    void (async () => {
      try {
        const wanted = currentSchedule();
        if (JSON.stringify(wanted) !== JSON.stringify(schedule)) {
          schedule = wanted;
          await follow(schedule, zone);
          report();
          console.log(
            `[${timestamp()}] Neuer Zeitplan: ${describeSchedule(schedule)}`,
          );
        }
      } catch (error) {
        console.error(`[${timestamp()}] ${describe(error)}`);
      }
      await work(zone);
    })();
  }, POLL_MS);

  setInterval(() => {
    report();
    if (Date.now() - quotaAskedAt > QUOTA_REFRESH_MS) void refreshQuota();
  }, HEARTBEAT_MS);

  console.log(`\n  Warte auf den Zeitplan. Beenden mit Strg+C.\n`);
}

main().catch((error: unknown) => {
  console.error(error);
  exit(1);
});
