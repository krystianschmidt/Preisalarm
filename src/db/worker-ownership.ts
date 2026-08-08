import { and, eq } from "drizzle-orm";

import type { AppDatabase } from "./index";
import { workerOwnership, type WorkerOwnershipRow } from "./schema";

const SINGLETON = 1;

export interface WorkerOwnershipClaim {
  pid: number;
  ownerToken: string;
  acquiredAt: Date;
}

/** The current claim, if any. Runtime state only; never a UI health signal. */
export function readWorkerOwnership(
  db: AppDatabase,
): WorkerOwnershipRow | null {
  return (
    db
      .select()
      .from(workerOwnership)
      .where(eq(workerOwnership.singleton, SINGLETON))
      .get() ?? null
  );
}

/**
 * Records the caller as owner, replacing whatever was there.
 *
 * Unconditional on purpose. This used to be a pair of conditional operations —
 * insert-if-absent and replace-exactly-what-I-read — because the row itself was
 * the concurrency primitive and two contenders could reach it at once. It no
 * longer is: the caller holds an operating-system lock before it gets here, so
 * no second writer exists, and any row found belongs to a process that ended.
 * Keeping the conditional forms would imply a race that can no longer happen.
 */
export function claimWorkerOwnership(
  db: AppDatabase,
  claim: WorkerOwnershipClaim,
): void {
  db.insert(workerOwnership)
    .values({ singleton: SINGLETON, ...claim })
    .onConflictDoUpdate({ target: workerOwnership.singleton, set: claim })
    .run();
}

/** Releases only the caller's claim; obsolete cleanup is harmless. */
export function deleteWorkerOwnership(
  db: AppDatabase,
  ownerToken: string,
): boolean {
  const deleted = db
    .delete(workerOwnership)
    .where(
      and(
        eq(workerOwnership.singleton, SINGLETON),
        eq(workerOwnership.ownerToken, ownerToken),
      ),
    )
    .returning({ ownerToken: workerOwnership.ownerToken })
    .get();

  return deleted?.ownerToken === ownerToken;
}
