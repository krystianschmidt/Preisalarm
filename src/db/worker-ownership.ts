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

/** Wins only when no process owns the database yet. */
export function insertWorkerOwnership(
  db: AppDatabase,
  claim: WorkerOwnershipClaim,
): boolean {
  const inserted = db
    .insert(workerOwnership)
    .values({ singleton: SINGLETON, ...claim })
    .onConflictDoNothing()
    .returning({ ownerToken: workerOwnership.ownerToken })
    .get();

  return inserted?.ownerToken === claim.ownerToken;
}

/**
 * Replaces exactly the claim the caller inspected.
 *
 * A concurrent contender may have replaced it first; matching the old token
 * turns that race into a clean loss instead of overwriting the new owner.
 */
export function replaceWorkerOwnership(
  db: AppDatabase,
  observedOwnerToken: string,
  claim: WorkerOwnershipClaim,
): boolean {
  const replaced = db
    .update(workerOwnership)
    .set(claim)
    .where(
      and(
        eq(workerOwnership.singleton, SINGLETON),
        eq(workerOwnership.ownerToken, observedOwnerToken),
      ),
    )
    .returning({ ownerToken: workerOwnership.ownerToken })
    .get();

  return replaced?.ownerToken === claim.ownerToken;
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
