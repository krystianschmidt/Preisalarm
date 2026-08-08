/**
 * Exclusion between workers: at most one live worker per database.
 *
 * The decision rests on a lock the operating system releases when the owning
 * process ends — however it ends. It is deliberately *not* made by inspecting a
 * recorded process id.
 *
 * A process id is unique only inside its own namespace. In a container a
 * restarted worker is itself PID 1, so it would probe its own predecessor's
 * abandoned claim, be told "that process exists", and refuse to start — forever,
 * with the only repair being a hand-edited database row. That is the failure
 * this module was rewritten to remove. See
 * `docs/findings/worker-sperre.md` for what was measured.
 *
 * The lock is a dedicated SQLite file holding an unfinished `BEGIN EXCLUSIVE`.
 * A separate file, because the application database needs WAL and is written by
 * the app at the same time; a permanently held exclusive transaction on it would
 * block the app. Without WAL, because a lock file that leaves no `-wal`/`-shm`
 * companions behind is one less thing to recover after a hard kill — a
 * simplification, not a requirement (WAL excludes a second writer just as well;
 * that was measured too).
 *
 * The `worker_ownership` row still exists, but it only *reports* who owns the
 * database, for the conflict message. It decides nothing.
 */
import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

import Database from "better-sqlite3";

import type { AppDatabase } from "@/db/index";
import { resolveDatabaseUrl } from "@/db/index";
import { redactSecrets } from "@/db/runs";
import {
  claimWorkerOwnership,
  deleteWorkerOwnership,
  readWorkerOwnership,
  type WorkerOwnershipClaim,
} from "@/db/worker-ownership";

const LOCK_FILENAME = "worker.lock";

/** Held for the lifetime of the owning process; released by the OS if it dies. */
export interface WorkerLock {
  release(): void;
}

export type WorkerLockOutcome =
  | { kind: "locked"; lock: WorkerLock }
  | { kind: "busy" }
  | { kind: "unavailable"; reason: string };

export type WorkerLockOpener = (path: string) => WorkerLockOutcome;

/**
 * Where the lock lives: beside the database, so both share one volume.
 *
 * Two locations could be two different filesystems, and a lock on the wrong one
 * excludes nobody. An in-memory database has no directory; the worker never runs
 * against one, and tests pass an explicit path.
 */
export function resolveLockPath(url: string = resolveDatabaseUrl()): string {
  const isMemory = url === ":memory:" || url.startsWith("file::memory:");
  const base = isMemory ? resolve("data/app.db") : resolve(url);
  return join(dirname(base), LOCK_FILENAME);
}

function describeError(error: unknown): string {
  return redactSecrets(error instanceof Error ? error.message : String(error));
}

function isBusy(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string" &&
    error.code.startsWith("SQLITE_BUSY")
  );
}

/**
 * Takes the lock, or says why not.
 *
 * `busy_timeout = 0` so a contender is answered immediately. Waiting would be
 * half of the age threshold this design exists to avoid.
 */
export function acquireWorkerLock(path: string): WorkerLockOutcome {
  let sqlite: Database.Database | null = null;

  try {
    mkdirSync(dirname(path), { recursive: true });
    sqlite = new Database(path);

    // Before anything else, and before the journal mode in particular:
    // better-sqlite3 installs a five second busy handler by default, and
    // setting the journal mode is itself a write that takes a lock. With the
    // default still in place a contender waits five seconds and then reports a
    // generic error instead of "busy" — which is both a delay nobody asked for
    // and the wrong answer.
    sqlite.pragma("busy_timeout = 0");
    // Stated rather than inherited: the default is what was measured, and a
    // changed default must not silently change the mechanism.
    sqlite.pragma("journal_mode = DELETE");
    // The table's contents are irrelevant — the file and its lock are the
    // mechanism. It exists so the file is a real database with pages, which is
    // the shape the measurement was taken against, and so anyone opening it
    // finds a name rather than an unexplained blob.
    sqlite.exec(
      "CREATE TABLE IF NOT EXISTS worker_lock (note TEXT NOT NULL DEFAULT 'Sperrdatei des Preisalarm-Workers')",
    );
    sqlite.exec("BEGIN EXCLUSIVE");
  } catch (error) {
    sqlite?.close();
    // Every step above can be the one that meets the other worker's lock, so
    // the classification has to cover all of them rather than the last one.
    return isBusy(error)
      ? { kind: "busy" }
      : { kind: "unavailable", reason: describeError(error) };
  }

  const held = sqlite;

  let released = false;
  return {
    kind: "locked",
    lock: {
      release() {
        if (released) return;
        released = true;
        // Closing drops the transaction and the OS lock with it.
        try {
          held.close();
        } catch {
          // Nothing useful remains to do; the process is on its way out and the
          // OS releases the lock regardless.
        }
      },
    },
  };
}

export interface WorkerOwnershipHandle {
  readonly pid: number;
  /** Idempotent; true only when this call removed the caller's own record. */
  release(): boolean;
}

/** Who holds it, for the message. Advisory: the lock is the authority. */
export interface WorkerOwnerReport {
  pid: number;
  since: Date;
}

export type WorkerOwnershipResult =
  | {
      kind: "acquired";
      /** A record was left behind by a process that no longer runs. */
      reclaimed: boolean;
      handle: WorkerOwnershipHandle;
    }
  | {
      kind: "contended";
      /** Null when the lock is held but no record names its owner. */
      owner: WorkerOwnerReport | null;
    }
  | {
      kind: "unavailable";
      reason: string;
    };

export interface AcquireWorkerOwnershipOptions {
  pid?: number;
  ownerToken?: string;
  acquiredAt?: Date;
  lockPath?: string;
  openLock?: WorkerLockOpener;
}

function ownershipHandle(
  db: AppDatabase,
  claim: WorkerOwnershipClaim,
  lock: WorkerLock,
): WorkerOwnershipHandle {
  let released = false;

  return {
    pid: claim.pid,
    release() {
      if (released) return false;
      released = true;
      try {
        // Only the caller's own record: an obsolete handle must not remove a
        // successor's row.
        return deleteWorkerOwnership(db, claim.ownerToken);
      } finally {
        lock.release();
      }
    },
  };
}

/**
 * Claims the database, or explains why it could not.
 *
 * Holding the lock is what makes the record write safe: no other worker can be
 * writing it, and the application never does. Any record found while holding the
 * lock therefore belongs to a process that has ended.
 *
 * Fail-closed now applies to exactly one case — the lock could not be evaluated
 * at all. There is no longer an "ambiguous liveness" state to guess about.
 */
export function acquireWorkerOwnership(
  db: AppDatabase,
  options: AcquireWorkerOwnershipOptions = {},
): WorkerOwnershipResult {
  const openLock = options.openLock ?? acquireWorkerLock;
  const outcome = openLock(options.lockPath ?? resolveLockPath());

  if (outcome.kind === "unavailable") {
    return { kind: "unavailable", reason: outcome.reason };
  }

  if (outcome.kind === "busy") {
    // The record is read only to name the owner. If it is missing or unreadable
    // the conflict still stands — the lock said so.
    let owner: WorkerOwnerReport | null = null;
    try {
      const row = readWorkerOwnership(db);
      if (row !== null) owner = { pid: row.pid, since: row.acquiredAt };
    } catch {
      owner = null;
    }
    return { kind: "contended", owner };
  }

  // Everything from here on is inside the try, including building the claim:
  // the lock is already held, so any escape without releasing it locks the
  // database against every future worker — the exact failure this module was
  // rewritten to remove, reintroduced one layer up.
  try {
    const claim: WorkerOwnershipClaim = {
      pid: options.pid ?? process.pid,
      ownerToken: options.ownerToken ?? crypto.randomUUID(),
      acquiredAt: options.acquiredAt ?? new Date(),
    };

    const previous = readWorkerOwnership(db);
    claimWorkerOwnership(db, claim);
    return {
      kind: "acquired",
      reclaimed: previous !== null,
      handle: ownershipHandle(db, claim, outcome.lock),
    };
  } catch (error) {
    // The lock is held but the record could not be written. Releasing keeps the
    // next start clean; keeping it would exclude everyone including ourselves.
    outcome.lock.release();
    return { kind: "unavailable", reason: describeError(error) };
  }
}
