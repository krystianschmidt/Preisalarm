"use server";

import { revalidatePath } from "next/cache";

import { isDisregardReason } from "@/lib/view/disregard";
import { redirect } from "next/navigation";

import { getDb } from "@/db/index";
import {
  deleteProduct,
  disregardPricePoint,
  reinstatePricePoint,
  setAlertsEnabled,
  setStatus,
  updateSpec,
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
 * The specification editor's payload.
 *
 * Everything is a string, because that is what a form sends. Parsing happens
 * here rather than in the mutation layer for the same reason the threshold
 * does: this is the boundary where untrusted input stops being untrusted.
 *
 * Note what is absent: `type`. It is displayed as fixed on the form, and a
 * value arriving here would be ignored anyway — `amendSpec` re-asserts it from
 * the stored specification. Two refusals, because the form is not the only way
 * to reach this action.
 */
export interface SpecInput {
  title: string;
  category: string;
  /** One `key=value` pair per line, so the map survives a flat form. */
  requiredAttributes: string;
  optionalAttributes: string;
  /** Comma-separated. */
  brandAllowlist: string;
  quantity: string;
  condition: string;
  /** One per line. */
  searchQueries: string;
  /** Comma-separated. */
  mustInclude: string;
  mustMatchBrand?: string;
}

/** Splits a comma- or newline-separated list, dropping blanks. */
function toList(raw: string): string[] {
  return raw
    .split(/[\n,]/)
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

/** One `key=value` per line. A line without `=` is a rejection, not a skip. */
function toAttributeMap(
  raw: string,
  field: string,
): { ok: true; value: Record<string, string> } | { ok: false; line: string } {
  const value: Record<string, string> = {};

  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.length === 0) continue;

    const separator = trimmed.indexOf("=");
    const key = separator < 0 ? "" : trimmed.slice(0, separator).trim();
    const attribute = trimmed.slice(separator + 1).trim();

    // Skipping a malformed line would silently drop a constraint the user
    // believes they set — the same failure shape as a reconstruction.
    if (separator < 0 || key.length === 0 || attribute.length === 0) {
      return { ok: false, line: `${field}: „${trimmed}"` };
    }
    value[key] = attribute;
  }

  return { ok: true, value };
}

export async function saveSpecAction(
  productId: unknown,
  input: SpecInput,
): Promise<ActionResult> {
  const id = coerceId(productId);
  if (id === null) return INVALID_ID;

  const required = toAttributeMap(input.requiredAttributes, "Pflichtmerkmale");
  if (!required.ok) {
    return {
      ok: false,
      message: `Bitte je Zeile „merkmal=wert" angeben — ${required.line} passt nicht dazu.`,
      fieldPaths: ["requiredAttributes"],
    };
  }

  const optional = toAttributeMap(input.optionalAttributes, "Weitere Merkmale");
  if (!optional.ok) {
    return {
      ok: false,
      message: `Bitte je Zeile „merkmal=wert" angeben — ${optional.line} passt nicht dazu.`,
      fieldPaths: ["optionalAttributes"],
    };
  }

  const quantity = Number.parseInt(input.quantity.trim(), 10);
  if (!Number.isInteger(quantity) || quantity < 1) {
    return {
      ok: false,
      message: "Die Menge muss eine ganze Zahl ab 1 sein.",
      fieldPaths: ["quantity"],
    };
  }

  const condition =
    input.condition === "used" || input.condition === "any"
      ? input.condition
      : "new";

  const result = updateSpec(getDb(), id, {
    title: input.title.trim(),
    category: input.category.trim(),
    requiredAttributes: required.value,
    optionalAttributes: optional.value,
    brandAllowlist: toList(input.brandAllowlist),
    quantity,
    condition,
    searchQueries: toList(input.searchQueries),
    matchRules: {
      mustInclude: toList(input.mustInclude),
      mustMatchBrand: input.mustMatchBrand === "1",
    },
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

const INVALID_MEASUREMENT: ActionResult = {
  ok: false,
  message: "Ungültige Messung.",
  fieldPaths: [],
};

const INVALID_REASON: ActionResult = {
  ok: false,
  message: "Unbekannter Grund.",
  fieldPaths: ["reason"],
};

/**
 * Withdraws one measurement from every figure derived from price history.
 *
 * The reason is validated against the closed set rather than passed through: a
 * form is an affordance, not a boundary, and an unrecognised value stored here
 * would later be worded as "Anderer Grund" forever with no way to tell it from
 * a deliberate one.
 *
 * The alert history is deliberately revalidated too — an entry whose
 * measurement was just withdrawn now says so, and it is the one surface where
 * that statement appears without the user having navigated there.
 */
export async function disregardMeasurementAction(
  productId: unknown,
  pricePointId: unknown,
  reason: unknown,
): Promise<ActionResult> {
  const id = coerceId(productId);
  if (id === null) return INVALID_ID;

  const pointId = coerceId(pricePointId);
  if (pointId === null) return INVALID_MEASUREMENT;

  if (typeof reason !== "string" || !isDisregardReason(reason)) {
    return INVALID_REASON;
  }

  const result = disregardPricePoint(getDb(), id, pointId, reason);
  if (result.ok) {
    revalidateProduct(id);
    revalidatePath("/alarme");
  }
  return result;
}

/** Counts a withdrawn measurement again. */
export async function reinstateMeasurementAction(
  productId: unknown,
  pricePointId: unknown,
): Promise<ActionResult> {
  const id = coerceId(productId);
  if (id === null) return INVALID_ID;

  const pointId = coerceId(pricePointId);
  if (pointId === null) return INVALID_MEASUREMENT;

  const result = reinstatePricePoint(getDb(), id, pointId);
  if (result.ok) {
    revalidateProduct(id);
    revalidatePath("/alarme");
  }
  return result;
}
