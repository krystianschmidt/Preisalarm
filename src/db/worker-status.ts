/**
 * The worker's sign of life: written by the worker, read by the app.
 *
 * The app cannot see the worker. What it says about it comes from here, and
 * says how old it is.
 */
import { z } from "zod";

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
  /** The assistant reads titles, or shops and tests of a model are fetched. */
  z.object({ kind: z.enum(["read", "details"]), productTitle: z.string() }),
  z.object({ kind: z.literal("test-message") }),
]);

export type WorkerActivity = z.infer<typeof activitySchema>;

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
