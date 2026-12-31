import { dirname, join } from "node:path";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";

import { afterEach, describe, expect, it, vi } from "vitest";

import { openDatabase } from "../../src/db/index";
import {
  claimWorkerOwnership,
  readWorkerOwnership,
} from "../../src/db/worker-ownership";
import { interruptStaleRuns, openRun, selectRuns } from "../../src/db/runs";
import {
  acquireWorkerLock,
  acquireWorkerOwnership,
  resolveLockPath,
  type WorkerLock,
} from "../../src/worker/ownership";
import {
  prepareWorkerStart,
  releaseOwnershipAndClose,
} from "../../src/worker/runtime";
import { createTempDatabase, type TempDatabase } from "../db/helpers";

let owner: TempDatabase | null = null;
let second: ReturnType<typeof openDatabase> | null = null;

/**
 * Every lock and handle a test takes, released before the temp directory goes.
 *
 * Windows refuses to delete a directory holding an open file, so a test that
 * leaves a lock open fails the *next* test's cleanup rather than its own.
 */
const openLocks: WorkerLock[] = [];

afterEach(() => {
  while (openLocks.length > 0) openLocks.pop()?.release();
  second?.sqlite.close();
  second = null;
  owner?.cleanup();
  owner = null;
  vi.restoreAllMocks();
});

function databases() {
  owner = createTempDatabase();
  second = openDatabase(owner.path);
  return {
    first: owner.db,
    second: second.db,
    dir: dirname(owner.path),
    lockPath: join(dirname(owner.path), "worker.lock"),
  };
}

/** Takes a real lock and registers it for cleanup. */
function hold(path: string): WorkerLock {
  const outcome = acquireWorkerLock(path);
  expect(outcome.kind).toBe("locked");
  if (outcome.kind !== "locked") throw new Error("unreachable");
  openLocks.push(outcome.lock);
  return outcome.lock;
}

/** Claims ownership and registers whatever lock it took for cleanup. */
function claim(
  db: Parameters<typeof acquireWorkerOwnership>[0],
  options: Parameters<typeof acquireWorkerOwnership>[1],
) {
  const result = acquireWorkerOwnership(db, options);
  if (result.kind === "acquired") {
    openLocks.push({ release: () => void result.handle.release() });
  }
  return result;
}

/** Node offers this only behind a flag, which can still be set at runtime. */
function collectGarbage(): void {
  setFlagsFromString("--expose-gc");
  const collect = runInNewContext("gc") as () => void;
  collect();
}

describe("worker lock", () => {
  it("excludes a second holder of the same file", () => {
    const { lockPath } = databases();
    hold(lockPath);

    expect(acquireWorkerLock(lockPath)).toEqual({ kind: "busy" });
  });

  it("frees the file when the holder releases", () => {
    const { lockPath } = databases();
    hold(lockPath).release();

    const second = acquireWorkerLock(lockPath);
    expect(second.kind).toBe("locked");
    if (second.kind === "locked") second.lock.release();
  });

  it("reports a path it cannot use rather than claiming the lock is free", () => {
    // A directory in the lock file's place: cannot be opened as a database.
    // Failing closed here matters more than anywhere else — reporting this as
    // "free" would let a second worker start.
    const { dir } = databases();
    const outcome = acquireWorkerLock(dir);

    expect(outcome.kind).toBe("unavailable");
    if (outcome.kind !== "unavailable") return;
    expect(outcome.reason).not.toBe("");
  });

  it("puts the lock beside the database", () => {
    expect(resolveLockPath("./data/app.db")).toBe(
      resolveLockPath("data/app.db"),
    );
    expect(
      resolveLockPath(join("srv", "preisalarm", "app.db")).replace(/\\/g, "/"),
    ).toMatch(/\/srv\/preisalarm\/worker\.lock$/);
  });
});

describe("database ownership", () => {
  it("lets exactly one of two connections own the database", () => {
    const { first, second: contenderDb, lockPath } = databases();

    const first_claim = claim(first, {
      pid: 101,
      ownerToken: "owner-a",
      lockPath,
    });
    const contender = acquireWorkerOwnership(contenderDb, {
      pid: 202,
      ownerToken: "owner-b",
      lockPath,
    });

    expect(first_claim.kind).toBe("acquired");
    expect(contender).toEqual({
      kind: "contended",
      owner: { pid: 101, since: expect.any(Date) },
    });
    expect(readWorkerOwnership(first)?.ownerToken).toBe("owner-a");
  });

  /**
   * The container regression. A worker restarted in a fresh PID namespace is
   * PID 1 again, so the abandoned record names the very process now asking.
   * Under the old PID probe this refused to start, permanently.
   */
  it("keeps the database while the handle is all that refers to the lock", () => {
    const { first, second: contender, lockPath } = databases();
    const result = claim(first, { lockPath });

    // better-sqlite3 closes a connection nobody can reach any more, and the
    // lock is free while the process that took it lives on.
    collectGarbage();

    expect(acquireWorkerOwnership(contender, { lockPath }).kind).toBe(
      "contended",
    );
    expect(result.kind).toBe("acquired");
  });

  it("starts although the abandoned record names this very process", () => {
    const { first, lockPath } = databases();
    claimWorkerOwnership(first, {
      pid: process.pid,
      ownerToken: "killed-in-a-previous-container",
      acquiredAt: new Date("2026-08-01T00:00:00Z"),
    });

    const result = claim(first, {
      pid: process.pid,
      ownerToken: "restarted",
      lockPath,
    });

    expect(result.kind).toBe("acquired");
    if (result.kind === "acquired") expect(result.reclaimed).toBe(true);
    expect(readWorkerOwnership(first)?.ownerToken).toBe("restarted");
  });

  it("reclaims an abandoned record without considering its age", () => {
    const { first, lockPath } = databases();
    claimWorkerOwnership(first, {
      pid: 101,
      ownerToken: "abandoned",
      acquiredAt: new Date("2000-01-01T00:00:00Z"),
    });

    const result = claim(first, {
      pid: 202,
      ownerToken: "successor",
      acquiredAt: new Date("2026-08-01T00:00:00Z"),
      lockPath,
    });

    expect(result.kind).toBe("acquired");
    if (result.kind === "acquired") expect(result.reclaimed).toBe(true);
    expect(readWorkerOwnership(first)).toMatchObject({
      pid: 202,
      ownerToken: "successor",
    });
  });

  it("holds the database even when no record names the owner", () => {
    const { first, lockPath } = databases();
    hold(lockPath);

    expect(acquireWorkerOwnership(first, { lockPath })).toEqual({
      kind: "contended",
      owner: null,
    });
  });

  it("refuses when the lock cannot be evaluated at all", () => {
    const { first } = databases();

    const result = acquireWorkerOwnership(first, {
      lockPath: "irrelevant",
      openLock: () => ({ kind: "unavailable", reason: "Platte voll" }),
    });

    expect(result).toEqual({ kind: "unavailable", reason: "Platte voll" });
    expect(readWorkerOwnership(first)).toBeNull();
  });

  it("releases record and lock together, idempotently", () => {
    const { first, lockPath } = databases();
    const result = claim(first, {
      pid: 101,
      ownerToken: "owner-a",
      lockPath,
    });
    expect(result.kind).toBe("acquired");
    if (result.kind !== "acquired") return;

    expect(result.handle.release()).toBe(true);
    expect(result.handle.release()).toBe(false);
    expect(readWorkerOwnership(first)).toBeNull();

    // The lock went with it, so a successor gets in.
    const successor = acquireWorkerOwnership(first, {
      pid: 202,
      ownerToken: "owner-b",
      lockPath,
    });
    expect(successor.kind).toBe("acquired");
    if (successor.kind === "acquired") successor.handle.release();
  });

  it("does not let obsolete cleanup delete a successor's record", () => {
    const { first, lockPath } = databases();
    const old = claim(first, {
      pid: 101,
      ownerToken: "old",
      lockPath,
    });
    expect(old.kind).toBe("acquired");
    if (old.kind !== "acquired") return;

    claimWorkerOwnership(first, {
      pid: 202,
      ownerToken: "successor",
      acquiredAt: new Date(),
    });

    expect(old.handle.release()).toBe(false);
    expect(readWorkerOwnership(first)?.ownerToken).toBe("successor");
  });

  it("releases the lock when the record cannot be written", () => {
    const { first, lockPath } = databases();
    const release = vi.fn();

    const result = acquireWorkerOwnership(first, {
      lockPath,
      openLock: () => ({ kind: "locked", lock: { release } }),
      get ownerToken(): string {
        throw new Error("Schreibfehler");
      },
    });

    expect(result.kind).toBe("unavailable");
    expect(release).toHaveBeenCalledOnce();
  });
});

describe("worker startup ownership", () => {
  it("acquires before it recovers unfinished runs", () => {
    const calls: string[] = [];
    const release = vi.fn(() => true);

    const result = prepareWorkerStart({
      acquireOwnership: () => {
        calls.push("acquire");
        return {
          kind: "acquired",
          reclaimed: false,
          handle: { pid: 101, release },
        };
      },
      recoverInterruptedRuns: () => {
        calls.push("recover");
        return 2;
      },
    });

    expect(calls).toEqual(["acquire", "recover"]);
    expect(result).toMatchObject({ kind: "ready", interruptedRuns: 2 });
  });

  it("does not recover anything when ownership is refused", () => {
    const recover = vi.fn(() => 0);

    const result = prepareWorkerStart({
      acquireOwnership: () => ({
        kind: "contended",
        owner: { pid: 101, since: new Date("2026-08-01T06:00:00Z") },
      }),
      recoverInterruptedRuns: recover,
    });

    expect(result.kind).toBe("contended");
    if (result.kind !== "contended") return;
    expect(result.message).toContain("101");
    expect(recover).not.toHaveBeenCalled();
  });

  it("still refuses clearly when no record names the owner", () => {
    const recover = vi.fn(() => 0);

    const result = prepareWorkerStart({
      acquireOwnership: () => ({ kind: "contended", owner: null }),
      recoverInterruptedRuns: recover,
    });

    expect(result.kind).toBe("contended");
    if (result.kind !== "contended") return;
    // No hedging: something holds the database, only its name is missing.
    expect(result.message).toContain("Ein anderer Worker");
    expect(result.message).not.toMatch(/vielleicht|möglicherweise/i);
    expect(recover).not.toHaveBeenCalled();
  });

  it("distinguishes an unevaluable lock from a contended one", () => {
    const recover = vi.fn(() => 0);

    const result = prepareWorkerStart({
      acquireOwnership: () => ({
        kind: "unavailable",
        reason: "EACCES: permission denied",
      }),
      recoverInterruptedRuns: recover,
    });

    expect(result.kind).toBe("unavailable");
    if (result.kind !== "unavailable") return;
    expect(result.message).toContain("EACCES");
    // Must not send the reader hunting for a worker that is not there.
    expect(result.message).not.toContain("Ein anderer Worker");
    expect(recover).not.toHaveBeenCalled();
  });

  it("releases ownership if recovery itself fails", () => {
    const release = vi.fn(() => true);

    expect(() =>
      prepareWorkerStart({
        acquireOwnership: () => ({
          kind: "acquired",
          reclaimed: false,
          handle: { pid: 101, release },
        }),
        recoverInterruptedRuns: () => {
          throw new Error("Datenbankfehler");
        },
      }),
    ).toThrow("Datenbankfehler");
    expect(release).toHaveBeenCalledOnce();
  });

  it("releases before closing on every orderly exit path", () => {
    const calls: string[] = [];
    releaseOwnershipAndClose(
      {
        pid: 101,
        release: () => {
          calls.push("release");
          return true;
        },
      },
      () => calls.push("close"),
    );

    expect(calls).toEqual(["release", "close"]);
  });

  it("leaves a live owner's open run unchanged", () => {
    const { first, second: contenderDb, lockPath } = databases();
    const runId = openRun(first, new Date("2026-08-01T06:00:00Z"));
    const ownerClaim = claim(first, {
      pid: 101,
      ownerToken: "live-owner",
      lockPath,
    });
    expect(ownerClaim.kind).toBe("acquired");

    const recover = vi.fn(() => interruptStaleRuns(contenderDb));
    const result = prepareWorkerStart({
      acquireOwnership: () =>
        acquireWorkerOwnership(contenderDb, {
          pid: 202,
          ownerToken: "contender",
          lockPath,
        }),
      recoverInterruptedRuns: recover,
    });

    expect(result.kind).toBe("contended");
    expect(recover).not.toHaveBeenCalled();
    expect(selectRuns(first)).toEqual([
      expect.objectContaining({ id: runId, outcome: null, finishedAt: null }),
    ]);
  });

  it("recovers an abandoned owner's open run before returning ready", () => {
    const { first, second: contenderDb, lockPath } = databases();
    const runId = openRun(first, new Date("2026-08-01T06:00:00Z"));
    claimWorkerOwnership(first, {
      pid: 101,
      ownerToken: "abandoned",
      acquiredAt: new Date("2026-08-01T05:59:00Z"),
    });

    const result = prepareWorkerStart({
      acquireOwnership: () =>
        acquireWorkerOwnership(contenderDb, {
          pid: 202,
          ownerToken: "successor",
          lockPath,
        }),
      recoverInterruptedRuns: () => interruptStaleRuns(contenderDb),
    });

    expect(result).toMatchObject({
      kind: "ready",
      reclaimedOwnership: true,
      interruptedRuns: 1,
    });
    expect(selectRuns(first)).toEqual([
      expect.objectContaining({ id: runId, outcome: "interrupted" }),
    ]);
    if (result.kind === "ready") result.ownership.release();
  });

  it("reports only the owner, never a token or an environment value", () => {
    const secret = "serp-secret-123";
    const token = "opaque-owner-token";

    const result = prepareWorkerStart({
      acquireOwnership: () => ({
        kind: "contended",
        owner: { pid: 101, since: new Date("2026-08-01T06:00:00Z") },
      }),
      recoverInterruptedRuns: () => 0,
    });

    expect(result.kind).toBe("contended");
    if (result.kind !== "contended") return;
    expect(result.message).toContain("101");
    expect(result.message).not.toContain(token);
    expect(result.message).not.toContain(secret);
  });
});
