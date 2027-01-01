/**
 * What the app asks of the worker, and what became of it.
 *
 * The app writes a request, the worker takes the oldest one, does it and
 * writes the answer into the same row.
 */
import {
  and,
  asc,
  desc,
  eq,
  gte,
  isNotNull,
  isNull,
  lt,
  or,
} from "drizzle-orm";

import type { AppDatabase, DbExecutor } from "./index";
import { jobs, type JobRow } from "./schema";

export type JobRequest =
  | { kind: "search"; productId: number }
  /** Every active product. */
  | { kind: "search"; productId: null }
  /** What the assistant has not read yet. */
  | { kind: "read"; productId: number }
  /** What the questions about a product leave open, on the offers' pages. */
  | { kind: "look"; productId: number }
  /** Shops, ratings and tests for one model, by its key in `models`. */
  | { kind: "details"; productId: number; modelKey: string }
  | { kind: "test-message"; productId: null };

/** Neither finished nor given up. */
const isOpen = isNull(jobs.outcome);

const about = (productId: number | null) =>
  productId === null
    ? isNull(jobs.productId)
    : // A search of everything includes this product.
      or(eq(jobs.productId, productId), isNull(jobs.productId));

const ofModel = (request: JobRequest) =>
  request.kind === "details" ? eq(jobs.modelKey, request.modelKey) : undefined;

/** The request of this kind that is still waiting or being worked on. */
export function selectOpenJob(
  db: DbExecutor,
  request: JobRequest,
): JobRow | null {
  const { kind, productId } = request;
  return (
    db
      .select()
      .from(jobs)
      .where(
        and(isOpen, eq(jobs.kind, kind), about(productId), ofModel(request)),
      )
      .orderBy(asc(jobs.id))
      .get() ?? null
  );
}

/** Whether anything at all is waiting or being worked on. */
export function isAnythingRequested(db: DbExecutor): boolean {
  return (
    db.select({ id: jobs.id }).from(jobs).where(isOpen).get() !== undefined
  );
}

/**
 * Asks for something, unless the same is already on its way.
 *
 * A second click would otherwise spend the searches a second time.
 */
export function requestJob(
  db: AppDatabase,
  request: JobRequest,
  requestedAt = new Date(),
): JobRow {
  return db.transaction(
    (tx) =>
      selectOpenJob(tx, request) ??
      tx
        .insert(jobs)
        .values({ ...request, requestedAt })
        .returning()
        .get(),
    // Takes the write lock before looking, so that two requests at the same
    // moment cannot both find nothing.
    { behavior: "immediate" },
  );
}

/** Takes the oldest waiting request, or null when there is none. */
export function claimNextJob(
  db: AppDatabase,
  startedAt = new Date(),
): JobRow | null {
  const next = db
    .select({ id: jobs.id })
    .from(jobs)
    .where(and(isOpen, isNull(jobs.startedAt)))
    .orderBy(asc(jobs.id))
    .get();
  if (next === undefined) return null;

  return (
    db
      .update(jobs)
      .set({ startedAt })
      .where(eq(jobs.id, next.id))
      .returning()
      .get() ?? null
  );
}

export function finishJob(
  db: DbExecutor,
  id: number,
  result: {
    outcome: NonNullable<JobRow["outcome"]>;
    message: string;
    runId?: number | null;
  },
  finishedAt = new Date(),
): void {
  db.update(jobs)
    .set({ ...result, finishedAt })
    .where(and(eq(jobs.id, id), isOpen))
    .run();
}

/**
 * How old a request may be when a worker starts.
 *
 * Somebody who asked just before a restart is still waiting. A request from
 * yesterday would spend searches nobody expects any more.
 */
const STILL_WANTED_MS = 10 * 60 * 1000;

/**
 * Settles what an earlier worker left behind. For the start only, when nothing
 * else is in flight. Returns how many requests were given up.
 */
export function settleJobs(db: AppDatabase, now = new Date()): number {
  const interrupted = db
    .update(jobs)
    .set({
      outcome: "interrupted",
      finishedAt: now,
      message: "Der Suchdienst wurde mittendrin beendet.",
    })
    .where(and(isOpen, isNotNull(jobs.startedAt)))
    .run();

  const expired = db
    .update(jobs)
    .set({
      outcome: "expired",
      finishedAt: now,
      message: "Der Suchdienst lief nicht. Versuch es noch einmal.",
    })
    .where(
      and(
        isOpen,
        isNull(jobs.startedAt),
        lt(jobs.requestedAt, new Date(now.getTime() - STILL_WANTED_MS)),
      ),
    )
    .run();

  return interrupted.changes + expired.changes;
}

/**
 * The last finished request of this very kind.
 *
 * A search of everything is no answer about one product: its counts are those
 * of all of them.
 */
export function selectLastAnswer(
  db: DbExecutor,
  request: JobRequest,
): JobRow | null {
  const { kind, productId } = request;
  return (
    db
      .select()
      .from(jobs)
      .where(
        and(
          isNotNull(jobs.outcome),
          eq(jobs.kind, kind),
          productId === null
            ? isNull(jobs.productId)
            : eq(jobs.productId, productId),
          ofModel(request),
        ),
      )
      .orderBy(desc(jobs.finishedAt), desc(jobs.id))
      .get() ?? null
  );
}

/**
 * Everything of a kind that was answered since then, the latest first. For a
 * screen about all products, where the one that asked may be gone by now.
 */
export function selectAnswersSince(
  db: DbExecutor,
  kind: JobRequest["kind"],
  since: Date,
): JobRow[] {
  return db
    .select()
    .from(jobs)
    .where(
      and(
        eq(jobs.kind, kind),
        isNotNull(jobs.outcome),
        gte(jobs.finishedAt, since),
      ),
    )
    .orderBy(desc(jobs.finishedAt), desc(jobs.id))
    .all();
}
