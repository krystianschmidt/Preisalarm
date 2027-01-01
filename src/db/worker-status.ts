/**
 * The worker's sign of life: written by the worker, read by the app.
 *
 * The app cannot see the worker. What it says about it comes from here, and
 * says how old it is.
 */
import { z } from "zod";

import { PROBLEM_KINDS } from "@/lib/problem";

import type { DbExecutor } from "./index";
import { workerStatus } from "./schema";

/** How often the worker reports while nothing changes. */
export const HEARTBEAT_MS = 60_000;

/**
 * From when on a missing report means something. Two may be late: a database
 * copy or a busy machine is no failure.
 */
export const SILENT_AFTER_MS = 3 * HEARTBEAT_MS;

const activitySchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("search"),
    productId: z.number(),
    productTitle: z.string(),
    /** Counted from one, for „2 von 5“. */
    position: z.number(),
    total: z.number(),
  }),
  /**
   * The assistant reads titles, pages are opened for what they leave open, or
   * shops and tests of a model are fetched.
   */
  z.object({
    kind: z.enum(["read", "look", "details"]),
    productTitle: z.string(),
  }),
  z.object({ kind: z.literal("test-message") }),
]);

export type WorkerActivity = z.infer<typeof activitySchema>;

const problemSchema = z.object({
  kind: z.enum(PROBLEM_KINDS),
  since: z.iso.datetime(),
  /** Whether a message about it has got out. */
  told: z.boolean(),
});

/** Why the planned searches bring nothing at the moment. */
export type WorkerProblem = z.infer<typeof problemSchema>;

export interface WorkerReport {
  startedAt: Date;
  seenAt: Date;
  stoppedAt: Date | null;
  nextRunAt: Date | null;
  activity: WorkerActivity | null;
}

export function writeWorkerReport(db: DbExecutor, report: WorkerReport): void {
  const { activity, ...moments } = report;
  const row = {
    ...moments,
    activityJson: activity === null ? null : JSON.stringify(activity),
  };
  db.insert(workerStatus)
    .values({ singleton: 1, ...row })
    .onConflictDoUpdate({ target: workerStatus.singleton, set: row })
    .run();
}

export function readWorkerReport(db: DbExecutor): WorkerReport | null {
  const row = db.select().from(workerStatus).get();
  if (row === undefined) return null;

  const { startedAt, seenAt, stoppedAt, nextRunAt, activityJson } = row;
  return {
    startedAt,
    seenAt,
    stoppedAt,
    nextRunAt,
    activity:
      activityJson === null
        ? null
        : (activitySchema.safeParse(JSON.parse(activityJson)).data ?? null),
  };
}

/**
 * Beside the report and not in it: the report is written every minute by
 * whatever is running, and this has to outlive a restart.
 */
export function storeProblem(
  db: DbExecutor,
  problem: WorkerProblem | null,
): void {
  db.update(workerStatus)
    .set({ problemJson: problem === null ? null : JSON.stringify(problem) })
    .run();
}

export function readProblem(db: DbExecutor): WorkerProblem | null {
  const json = db
    .select({ problemJson: workerStatus.problemJson })
    .from(workerStatus)
    .get()?.problemJson;
  return json == null
    ? null
    : (problemSchema.safeParse(JSON.parse(json)).data ?? null);
}
