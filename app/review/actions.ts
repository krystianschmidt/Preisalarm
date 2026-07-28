"use server";

import { revalidatePath } from "next/cache";

import { getDb } from "@/db/index";
import {
  reopenReviewItem,
  resolveReviewItem,
  type MutationResult,
} from "@/db/mutations";

/**
 * Server Actions for answering review questions.
 *
 * Same rules as the product write path: everything arriving here is untrusted
 * and is coerced before it reaches the mutation layer, and failures are
 * returned rather than thrown — a Server Action that throws surfaces as a
 * silent no-op, which on this screen would look like the answer was accepted.
 */

export type ReviewActionResult = MutationResult;

const INVALID_ID: ReviewActionResult = {
  ok: false,
  message: "Ungültige Kennung.",
  fieldPaths: [],
};

function coerceId(value: unknown): number | null {
  const id =
    typeof value === "number" ? value : Number.parseInt(String(value), 10);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** Refreshes every surface that counts or shows open questions. */
function revalidateReview(productId?: number): void {
  revalidatePath("/");
  revalidatePath("/review");
  revalidatePath("/produkte");
  if (productId !== undefined) revalidatePath(`/produkte/${productId}`);
}

export interface AnswerInput {
  /**
   * The token to add to the product's match rules, when the user chose to
   * apply this answer to similar offers. Absent means "decide this offer
   * only".
   */
  learnToken?: string;
  /** A count, not a price — no German decimal parsing here. */
  bundleCount?: string;
}

export async function confirmReviewAction(
  reviewItemId: unknown,
  input: AnswerInput = {},
): Promise<ReviewActionResult> {
  const id = coerceId(reviewItemId);
  if (id === null) return INVALID_ID;

  let bundleCount: number | undefined;
  if (input.bundleCount !== undefined && input.bundleCount.trim() !== "") {
    const parsed = Number.parseInt(input.bundleCount.trim(), 10);
    if (!Number.isInteger(parsed) || parsed < 1) {
      return {
        ok: false,
        message: "Bitte eine ganze Stückzahl ab 1 angeben.",
        fieldPaths: ["bundleCount"],
      };
    }
    bundleCount = parsed;
  }

  const learnToken = input.learnToken?.trim();

  const result = resolveReviewItem(getDb(), id, {
    decision: "confirmed",
    ...(bundleCount === undefined ? {} : { bundleCount }),
    ...(learnToken ? { learnToken } : {}),
  });

  if (result.ok) revalidateReview();
  return result;
}

export async function rejectReviewAction(
  reviewItemId: unknown,
): Promise<ReviewActionResult> {
  const id = coerceId(reviewItemId);
  if (id === null) return INVALID_ID;

  const result = resolveReviewItem(getDb(), id, { decision: "rejected" });
  if (result.ok) revalidateReview();
  return result;
}

/**
 * Takes an answer back. Reachable from the answered list, not only from the
 * toast — a rejected offer appears on no other screen, so an undo that expired
 * would leave a permanent decision with no way to reach it.
 */
export async function reopenReviewAction(
  reviewItemId: unknown,
): Promise<ReviewActionResult> {
  const id = coerceId(reviewItemId);
  if (id === null) return INVALID_ID;

  const result = reopenReviewItem(getDb(), id);
  if (result.ok) revalidateReview();
  return result;
}
