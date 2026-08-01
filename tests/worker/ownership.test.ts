import { afterEach, describe, expect, it, vi } from "vitest";

import { openDatabase } from "../../src/db/index";
import {
  insertWorkerOwnership,
  readWorkerOwnership,
  replaceWorkerOwnership,
} from "../../src/db/worker-ownership";
import { interruptStaleRuns, openRun, selectRuns } from "../../src/db/runs";
import {
  acquireWorkerOwnership,
  probeProcessLiveness,
} from "../../src/worker/ownership";
import {
  prepareWorkerStart,
  releaseOwnershipAndClose,
} from "../../src/worker/runtime";
import { createTempDatabase, type TempDatabase } from "../db/helpers";

let owner: TempDatabase | null = null;
let second: ReturnType<typeof openDatabase> | null = null;

afterEach(() => {
  second?.sqlite.close();
  second = null;
  owner?.cleanup();
  owner = null;
  vi.restoreAllMocks();
});

function databases() {
  owner = createTempDatabase();
  second = openDatabase(owner.path);
  return { first: owner.db, second: second.db };
}

describe("process liveness", () => {
  it("recognises a live process", () => {
    expect(probeProcessLiveness(process.pid)).toBe("alive");
  });

  it("treats only ESRCH as dead", () => {
    vi.spyOn(process, "kill").mockImplementation(() => {
      const error = new Error("gone") as NodeJS.ErrnoException;
      error.code = "ESRCH";
      throw error;
    });

    expect(probeProcessLiveness(123)).toBe("dead");
  });

  it.each(["EPERM", "EACCES", "unexpected"])("fails closed for %s", (code) => {
    vi.spyOn(process, "kill").mockImplementation(() => {
      if (code === "unexpected") throw new Error("kaputt");
      const error = new Error(code) as NodeJS.ErrnoException;
      error.code = code;
      throw error;
    });

    expect(probeProcessLiveness(123)).toBe("unknown");
  });

  it.each([0, -1, 1.5, Number.NaN])(
    "fails closed for malformed PID %s",
    (pid) => {
      expect(probeProcessLiveness(pid)).toBe("unknown");
    },
  );
});

describe("database ownership", () => {
  it("lets exactly one of two connections own the database", () => {
    const { first, second: contenderDb } = databases();
    const claim = acquireWorkerOwnership(first, {
      pid: 101,
      ownerToken: "owner-a",
    });
    const contender = acquireWorkerOwnership(contenderDb, {
      pid: 202,
      ownerToken: "owner-b",
      probe: () => "alive",
    });

    expect(claim.kind).toBe("acquired");
    expect(contender).toEqual({
      kind: "contended",
      ownerPid: 101,
      liveness: "alive",
    });
    expect(readWorkerOwnership(first)?.ownerToken).toBe("owner-a");
  });

  it("reclaims a dead owner without considering its age", () => {
    const { first, second: contenderDb } = databases();
    insertWorkerOwnership(first, {
      pid: 101,
      ownerToken: "dead-owner",
      acquiredAt: new Date("2000-01-01T00:00:00Z"),
    });

    const result = acquireWorkerOwnership(contenderDb, {
      pid: 202,
      ownerToken: "successor",
      acquiredAt: new Date("2026-08-01T00:00:00Z"),
      probe: () => "dead",
    });

    expect(result.kind).toBe("acquired");
    if (result.kind === "acquired") expect(result.reclaimed).toBe(true);
    expect(readWorkerOwnership(first)).toMatchObject({
      pid: 202,
      ownerToken: "successor",
    });
  });

  it.each(["alive", "unknown"] as const)(
    "does not reclaim an owner classified as %s",
    (liveness) => {
      const { first, second: contenderDb } = databases();
      insertWorkerOwnership(first, {
        pid: 101,
        ownerToken: "old",
        acquiredAt: new Date(0),
      });

      const result = acquireWorkerOwnership(contenderDb, {
        pid: 202,
        ownerToken: "new",
        probe: () => liveness,
      });

      expect(result.kind).toBe("contended");
      expect(readWorkerOwnership(first)?.ownerToken).toBe("old");
    },
  );

  it("fails closed when a stale PID was reused by a live process", () => {
    const { first, second: contenderDb } = databases();
    insertWorkerOwnership(first, {
      pid: 202,
      ownerToken: "crashed-before-pid-reuse",
      acquiredAt: new Date(0),
    });

    const result = acquireWorkerOwnership(contenderDb, {
      pid: 202,
      ownerToken: "new-process-with-same-pid",
      probe: () => "alive",
    });

    expect(result.kind).toBe("contended");
    expect(readWorkerOwnership(first)?.ownerToken).toBe(
      "crashed-before-pid-reuse",
    );
  });

  it("releases idempotently and permits re-acquisition", () => {
    const { first, second: contenderDb } = databases();
    const result = acquireWorkerOwnership(first, {
      pid: 101,
      ownerToken: "owner-a",
    });
    expect(result.kind).toBe("acquired");
    if (result.kind !== "acquired") return;

    expect(result.handle.release()).toBe(true);
    expect(result.handle.release()).toBe(false);

    const successor = acquireWorkerOwnership(contenderDb, {
      pid: 202,
      ownerToken: "owner-b",
    });
    expect(successor.kind).toBe("acquired");
  });

  it("does not let obsolete cleanup delete a successor", () => {
    const { first } = databases();
    const old = acquireWorkerOwnership(first, {
      pid: 101,
      ownerToken: "old",
    });
    expect(old.kind).toBe("acquired");
    if (old.kind !== "acquired") return;

    expect(
      replaceWorkerOwnership(first, "old", {
        pid: 202,
        ownerToken: "successor",
        acquiredAt: new Date(),
      }),
    ).toBe(true);

    expect(old.handle.release()).toBe(false);
    expect(readWorkerOwnership(first)?.ownerToken).toBe("successor");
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
        ownerPid: 101,
        liveness: "alive",
      }),
      recoverInterruptedRuns: recover,
    });

    expect(result).toEqual({
      kind: "contended",
      ownerPid: 101,
      message:
        "  Start abgebrochen: Ein anderer Worker (Prozess 101) verwendet bereits diese Datenbank.",
    });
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
    const { first, second: contenderDb } = databases();
    const runId = openRun(first, new Date("2026-08-01T06:00:00Z"));
    const ownerClaim = acquireWorkerOwnership(first, {
      pid: 101,
      ownerToken: "live-owner",
    });
    expect(ownerClaim.kind).toBe("acquired");

    const recover = vi.fn(() => interruptStaleRuns(contenderDb));
    const result = prepareWorkerStart({
      acquireOwnership: () =>
        acquireWorkerOwnership(contenderDb, {
          pid: 202,
          ownerToken: "contender",
          probe: () => "alive",
        }),
      recoverInterruptedRuns: recover,
    });

    expect(result.kind).toBe("contended");
    expect(recover).not.toHaveBeenCalled();
    expect(selectRuns(first)).toEqual([
      expect.objectContaining({ id: runId, outcome: null, finishedAt: null }),
    ]);
  });

  it("recovers a dead owner's open run before returning ready", () => {
    const { first, second: contenderDb } = databases();
    const runId = openRun(first, new Date("2026-08-01T06:00:00Z"));
    insertWorkerOwnership(first, {
      pid: 101,
      ownerToken: "dead-owner",
      acquiredAt: new Date("2026-08-01T05:59:00Z"),
    });

    const result = prepareWorkerStart({
      acquireOwnership: () =>
        acquireWorkerOwnership(contenderDb, {
          pid: 202,
          ownerToken: "successor",
          probe: () => "dead",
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
  });

  it("reports only the blocking PID, never ownership or environment values", () => {
    const secret = "serp-secret-123";
    const token = "opaque-owner-token";
    const result = prepareWorkerStart({
      acquireOwnership: () => ({
        kind: "contended",
        ownerPid: 101,
        liveness: "unknown",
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
