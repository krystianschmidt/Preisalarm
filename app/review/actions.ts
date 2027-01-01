"use server";

import { z } from "zod";

import {
  confirmReviewItem,
  rejectReviewItems,
  reopenReviewItems,
} from "@/db/decisions";
import { getDb } from "@/db/index";
import { requestLook } from "@/db/mutations";
import { readBundleCount, refreshAfter, writeTo } from "@/lib/actions";
import { refuse, type WriteResult } from "@/lib/refusal";

/**
 * Server Actions for answering questions.
 *
 * Same rules as the product write path: everything arriving here is untrusted
 * and is coerced before it reaches the mutation layer, and failures are
 * returned rather than thrown — a Server Action that throws surfaces as a
 * silent no-op, which on this screen would look like the answer was accepted.
 */

export interface AnswerInput {
  /** Apply this answer to similar offers too. Absent: this offer only. */
  learn?: boolean;
  /** A count, not a price — no German decimal parsing here. */
  bundleCount?: string;
}

export async function confirmReviewAction(
  reviewItemId: unknown,
  input: AnswerInput = {},
): Promise<WriteResult> {
  const said = readBundleCount(input.bundleCount);
  if (!said.ok) return said;

  return writeTo(reviewItemId, (db, id) =>
    confirmReviewItem(db, id, {
      ...(said.count === undefined ? {} : { bundleCount: said.count }),
      learn: input.learn === true,
    }),
  );
}

// ---------------------------------------------------------------------------
// One or several at once
// ---------------------------------------------------------------------------

/** Those that were on the screen, and none that arrived in the meantime. */
const questionIds = z.array(z.int().positive()).min(1).max(1000);
const INVALID_QUESTIONS = refuse("Ungültige Fragen.");

export async function rejectReviewsAction(ids: unknown): Promise<WriteResult> {
  const known = questionIds.safeParse(ids);
  if (!known.success) return INVALID_QUESTIONS;
  return refreshAfter(rejectReviewItems(getDb(), known.data));
}

/**
 * Takes answers back. Reachable from the answered list, not only from the
 * toast: an undo that expired would leave a decision with no way back.
 */
export async function reopenReviewsAction(ids: unknown): Promise<WriteResult> {
  const known = questionIds.safeParse(ids);
  if (!known.success) return INVALID_QUESTIONS;
  return refreshAfter(reopenReviewItems(getDb(), known.data));
}

// ---------------------------------------------------------------------------
// Looking it up instead
// ---------------------------------------------------------------------------

/** Spends one search for every page, and the button says how many. */
export async function requestLookAction(
  productId: unknown,
): Promise<WriteResult> {
  return writeTo(productId, requestLook);
}
