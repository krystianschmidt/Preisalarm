"use server";

import {
  reopenReviewItem,
  resolveReviewItem,
  type MutationResult,
} from "@/db/mutations";
import { writeTo } from "@/lib/actions";
import { refuse } from "@/lib/refusal";

/**
 * Server Actions for answering review questions.
 *
 * Same rules as the product write path: everything arriving here is untrusted
 * and is coerced before it reaches the mutation layer, and failures are
 * returned rather than thrown — a Server Action that throws surfaces as a
 * silent no-op, which on this screen would look like the answer was accepted.
 */

export type ReviewActionResult = MutationResult;

export interface AnswerInput {
  /** Apply this answer to similar offers too. Absent: this offer only. */
  learn?: boolean;
  /** A count, not a price — no German decimal parsing here. */
  bundleCount?: string;
}

export async function confirmReviewAction(
  reviewItemId: unknown,
  input: AnswerInput = {},
): Promise<ReviewActionResult> {
  let bundleCount: number | undefined;
  if (input.bundleCount !== undefined && input.bundleCount.trim() !== "") {
    const parsed = Number(input.bundleCount);
    if (!Number.isInteger(parsed) || parsed < 1) {
      return refuse("Bitte eine ganze Stückzahl ab 1 angeben.", "bundleCount");
    }
    bundleCount = parsed;
  }

  return writeTo(reviewItemId, (db, id) =>
    resolveReviewItem(db, id, {
      decision: "confirmed",
      ...(bundleCount === undefined ? {} : { bundleCount }),
      learn: input.learn === true,
    }),
  );
}

export async function rejectReviewAction(
  reviewItemId: unknown,
): Promise<ReviewActionResult> {
  return writeTo(reviewItemId, (db, id) =>
    resolveReviewItem(db, id, { decision: "rejected" }),
  );
}

/**
 * Takes an answer back. Reachable from the answered list, not only from the
 * toast — a rejected offer appears on no other screen, so an undo that expired
 * would leave a permanent decision with no way to reach it.
 */
export async function reopenReviewAction(
  reviewItemId: unknown,
): Promise<ReviewActionResult> {
  return writeTo(reviewItemId, reopenReviewItem);
}
