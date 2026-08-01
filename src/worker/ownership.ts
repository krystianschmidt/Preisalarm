import { randomUUID } from "node:crypto";

import type { AppDatabase } from "@/db/index";
import {
  deleteWorkerOwnership,
  insertWorkerOwnership,
  readWorkerOwnership,
  replaceWorkerOwnership,
  type WorkerOwnershipClaim,
} from "@/db/worker-ownership";

export type ProcessLiveness = "alive" | "dead" | "unknown";
export type ProcessLivenessProbe = (pid: number) => ProcessLiveness;

function errorCode(error: unknown): string | null {
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return null;
  }
  return typeof error.code === "string" ? error.code : null;
}

/**
 * Only ESRCH proves absence. EPERM and every unfamiliar result fail closed:
 * refusing one startup is recoverable; stealing from a live worker is not.
 */
export function probeProcessLiveness(pid: number): ProcessLiveness {
  if (!Number.isSafeInteger(pid) || pid <= 0) return "unknown";

  try {
    process.kill(pid, 0);
    return "alive";
  } catch (error) {
    return errorCode(error) === "ESRCH" ? "dead" : "unknown";
  }
}

export interface WorkerOwnershipHandle {
  readonly pid: number;
  /** Idempotent; true only when this call removed the caller's claim. */
  release(): boolean;
}

export type WorkerOwnershipResult =
  | {
      kind: "acquired";
      reclaimed: boolean;
      handle: WorkerOwnershipHandle;
    }
  | {
      kind: "contended";
      ownerPid: number;
      liveness: Exclude<ProcessLiveness, "dead">;
    };

export interface AcquireWorkerOwnershipOptions {
  pid?: number;
  ownerToken?: string;
  acquiredAt?: Date;
  probe?: ProcessLivenessProbe;
}

function ownershipHandle(
  db: AppDatabase,
  claim: WorkerOwnershipClaim,
): WorkerOwnershipHandle {
  let released = false;

  return {
    pid: claim.pid,
    release() {
      if (released) return false;
      released = true;
      return deleteWorkerOwnership(db, claim.ownerToken);
    },
  };
}

/**
 * Atomically claims the database or explains who still owns it.
 *
 * Conditional replacement is the concurrency primitive: several contenders
 * may observe one dead owner, but only one can replace that exact token. Every
 * loser loops and evaluates the winner rather than assuming it also won.
 */
export function acquireWorkerOwnership(
  db: AppDatabase,
  options: AcquireWorkerOwnershipOptions = {},
): WorkerOwnershipResult {
  const claim: WorkerOwnershipClaim = {
    pid: options.pid ?? process.pid,
    ownerToken: options.ownerToken ?? randomUUID(),
    acquiredAt: options.acquiredAt ?? new Date(),
  };
  const probe = options.probe ?? probeProcessLiveness;

  if (insertWorkerOwnership(db, claim)) {
    return {
      kind: "acquired",
      reclaimed: false,
      handle: ownershipHandle(db, claim),
    };
  }

  for (;;) {
    const owner = readWorkerOwnership(db);

    // The previous owner may have released between insert and read. Retrying
    // the insert is still atomic and avoids treating absence as contention.
    if (owner === null) {
      if (insertWorkerOwnership(db, claim)) {
        return {
          kind: "acquired",
          reclaimed: false,
          handle: ownershipHandle(db, claim),
        };
      }
      continue;
    }

    const liveness = probe(owner.pid);
    if (liveness !== "dead") {
      return {
        kind: "contended",
        ownerPid: owner.pid,
        liveness,
      };
    }

    if (replaceWorkerOwnership(db, owner.ownerToken, claim)) {
      return {
        kind: "acquired",
        reclaimed: true,
        handle: ownershipHandle(db, claim),
      };
    }
  }
}
