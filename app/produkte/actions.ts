"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getDb } from "@/db/index";
import {
  deleteProduct,
  setAlertsEnabled,
  setStatus,
  updateThreshold,
  type MutationResult,
} from "@/db/mutations";

/**
 * Server Actions for the write path.
 *
 * These are the entry points for untrusted input: a client component sends
 * whatever it sends, so every value is coerced and checked here before it
 * reaches the mutation layer.
 *
 * Errors are returned, not thrown — a Server Action that throws tends to
 * surface as a silent no-op, and the caller needs something to render.
 */

export type ActionResult = MutationResult;

const INVALID_ID: ActionResult = {
  ok: false,
  message: "Ungültige Produkt-ID.",
  fieldPaths: [],
};

function coerceId(value: unknown): number | null {
  const id =
    typeof value === "number" ? value : Number.parseInt(String(value), 10);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** Refreshes every surface that shows this product. */
function revalidateProduct(productId: number): void {
  revalidatePath("/");
  revalidatePath("/produkte");
  revalidatePath(`/produkte/${productId}`);
}

export async function pauseProductAction(
  productId: unknown,
): Promise<ActionResult> {
  const id = coerceId(productId);
  if (id === null) return INVALID_ID;

  const result = setStatus(getDb(), id, "paused");
  if (result.ok) revalidateProduct(id);
  return result;
}

export async function resumeProductAction(
  productId: unknown,
): Promise<ActionResult> {
  const id = coerceId(productId);
  if (id === null) return INVALID_ID;

  const result = setStatus(getDb(), id, "active");
  if (result.ok) revalidateProduct(id);
  return result;
}

export async function setAlertsEnabledAction(
  productId: unknown,
  enabled: unknown,
): Promise<ActionResult> {
  const id = coerceId(productId);
  if (id === null) return INVALID_ID;

  const result = setAlertsEnabled(getDb(), id, enabled === true);
  if (result.ok) revalidateProduct(id);
  return result;
}

export interface ThresholdInput {
  amount: string;
  scope: string;
  /** "1" removes the threshold entirely. */
  remove?: string;
}

export async function saveThresholdAction(
  productId: unknown,
  input: ThresholdInput,
): Promise<ActionResult> {
  const id = coerceId(productId);
  if (id === null) return INVALID_ID;

  if (input.remove === "1") {
    const removed = updateThreshold(getDb(), id, null);
    if (removed.ok) revalidateProduct(id);
    return removed;
  }

  const scope = input.scope === "per_unit" ? "per_unit" : "total";

  // German decimal input: "480,50" must parse, and thousands separators must
  // not survive into the number.
  const normalized = input.amount.trim().replace(/\./g, "").replace(",", ".");
  const amount = Number.parseFloat(normalized);

  if (!Number.isFinite(amount)) {
    return {
      ok: false,
      message: "Bitte einen Betrag eingeben, z. B. 480,00",
      fieldPaths: ["amount"],
    };
  }

  const result = updateThreshold(getDb(), id, {
    scope,
    amount,
    currency: "EUR",
  });
  if (result.ok) revalidateProduct(id);
  return result;
}

/**
 * Deletes and navigates away. Called from the detail screen, whose route no
 * longer exists once this succeeds.
 */
export async function deleteProductAction(
  productId: unknown,
  options: { redirectToList?: boolean } = {},
): Promise<ActionResult> {
  const id = coerceId(productId);
  if (id === null) return INVALID_ID;

  const result = deleteProduct(getDb(), id);
  if (!result.ok) return result;

  revalidatePath("/");
  revalidatePath("/produkte");

  // redirect() signals by throwing, so it must be the last thing that runs.
  if (options.redirectToList === true) redirect("/produkte");
  return result;
}
