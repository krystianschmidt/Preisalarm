"use server";

import { redirect } from "next/navigation";

import { getDb } from "@/db/index";
import {
  deleteProduct,
  disregardPricePoint,
  excludeOffer,
  readmitOffer,
  reinstatePricePoint,
  requestSearch,
  requestSearchOfAll,
  setAlertsEnabled,
  setSearchInterval,
  setStatus,
  updateSpec,
  updateThreshold,
  type MutationResult,
} from "@/db/mutations";
import { coerceId, refreshAfter, writeTo } from "@/lib/actions";
import { parseAmount } from "@/lib/price/money";
import { refuse, type Refusal } from "@/lib/refusal";
import { SEARCH_INTERVALS } from "@/lib/schedule";
import type { ProductSpec } from "@/lib/spec";
import { isDisregardReason } from "@/lib/view/disregard";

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

export async function pauseProductAction(
  productId: unknown,
): Promise<ActionResult> {
  return writeTo(productId, (db, id) => setStatus(db, id, "paused"));
}

export async function resumeProductAction(
  productId: unknown,
): Promise<ActionResult> {
  return writeTo(productId, (db, id) => setStatus(db, id, "active"));
}

export async function setAlertsEnabledAction(
  productId: unknown,
  enabled: unknown,
): Promise<ActionResult> {
  return writeTo(productId, (db, id) =>
    setAlertsEnabled(db, id, enabled === true),
  );
}

/** Spends searches, and says so on the button that leads here. */
export async function searchNowAction(
  productId: unknown,
): Promise<ActionResult> {
  return writeTo(productId, requestSearch);
}

export async function searchAllAction(): Promise<ActionResult> {
  return refreshAfter(requestSearchOfAll(getDb()));
}

export async function setSearchIntervalAction(
  productId: unknown,
  interval: unknown,
): Promise<ActionResult> {
  const known = SEARCH_INTERVALS.find((value) => value === interval);
  if (known === undefined) return refuse("Unbekannter Rhythmus.");
  return writeTo(productId, (db, id) => setSearchInterval(db, id, known));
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
  if (input.remove === "1") {
    return writeTo(productId, (db, id) => updateThreshold(db, id, null));
  }

  const amount = parseAmount(input.amount);
  if (amount === null) {
    return refuse("Bitte einen Betrag eingeben, z. B. 480,00", "amount");
  }

  // No currency: the form does not ask for one, and the product knows.
  return writeTo(productId, (db, id) =>
    updateThreshold(db, id, {
      scope: input.scope === "per_unit" ? "per_unit" : "total",
      amount,
    }),
  );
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
  /** Comma- or newline-separated. */
  brandAllowlist: string;
  quantity: string;
  condition: string;
  /** One per line. */
  searchQueries: string;
  /** One per line. */
  mustInclude: string;
  mustMatchBrand?: string;
}

/**
 * Splits a list, dropping blanks.
 *
 * Search queries and tokens are split at line breaks only. A comma occurs
 * inside them: „1,5 TB“ became the tokens „1“ and „5 TB“.
 */
function toList(raw: string, separator: RegExp = /\n/): string[] {
  return raw
    .split(separator)
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

/** One `key=value` per line. A line without `=` is a refusal, not a skip. */
function toAttributeMap(
  raw: string,
  label: string,
  fieldPath: string,
): { ok: true; value: Record<string, string> } | Refusal {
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
      return refuse(
        `Bitte je Zeile „merkmal=wert“ angeben — ${label}: „${trimmed}“ passt nicht dazu.`,
        fieldPath,
      );
    }
    value[key] = attribute;
  }

  return { ok: true, value };
}

export async function saveSpecAction(
  productId: unknown,
  input: SpecInput,
): Promise<ActionResult> {
  const required = toAttributeMap(
    input.requiredAttributes,
    "Pflichtmerkmale",
    "requiredAttributes",
  );
  if (!required.ok) return required;

  const optional = toAttributeMap(
    input.optionalAttributes,
    "Weitere Merkmale",
    "optionalAttributes",
  );
  if (!optional.ok) return optional;

  const quantity = Number(input.quantity);
  if (!Number.isInteger(quantity) || quantity < 1) {
    return refuse("Die Menge muss eine ganze Zahl ab 1 sein.", "quantity");
  }

  return writeTo(productId, (db, id) =>
    updateSpec(db, id, {
      title: input.title.trim(),
      category: input.category.trim(),
      requiredAttributes: required.value,
      optionalAttributes: optional.value,
      brandAllowlist: toList(input.brandAllowlist, /[\n,]/),
      quantity,
      // Anything else is refused by the schema, not replaced by a default.
      condition: input.condition as ProductSpec["condition"],
      searchQueries: toList(input.searchQueries),
      matchRules: {
        mustInclude: toList(input.mustInclude),
        mustMatchBrand: input.mustMatchBrand === "1",
      },
    }),
  );
}

/** Can navigate away as well: the product's own screen is gone afterwards. */
export async function deleteProductAction(
  productId: unknown,
  options: { redirectToList?: boolean } = {},
): Promise<ActionResult> {
  const result = writeTo(productId, deleteProduct);

  // redirect() signals by throwing, so it must be the last thing that runs.
  if (result.ok && options.redirectToList === true) redirect("/produkte");
  return result;
}

const INVALID_MEASUREMENT = refuse("Ungültige Messung.");

/**
 * Withdraws one measurement from every figure derived from price history.
 *
 * The reason is validated against the closed set rather than passed through: a
 * form is an affordance, not a boundary, and an unrecognised value stored here
 * would later be worded as "Anderer Grund" forever with no way to tell it from
 * a deliberate one.
 */
export async function disregardMeasurementAction(
  productId: unknown,
  pricePointId: unknown,
  reason: unknown,
): Promise<ActionResult> {
  const pointId = coerceId(pricePointId);
  if (pointId === null) return INVALID_MEASUREMENT;

  if (typeof reason !== "string" || !isDisregardReason(reason)) {
    return refuse("Unbekannter Grund.", "reason");
  }

  return writeTo(productId, (db, id) =>
    disregardPricePoint(db, id, pointId, reason),
  );
}

/** Counts a withdrawn measurement again. */
export async function reinstateMeasurementAction(
  productId: unknown,
  pricePointId: unknown,
): Promise<ActionResult> {
  const pointId = coerceId(pricePointId);
  if (pointId === null) return INVALID_MEASUREMENT;

  return writeTo(productId, (db, id) => reinstatePricePoint(db, id, pointId));
}

/** Takes the offer behind a measurement out of this product for good. */
export async function excludeOfferAction(
  productId: unknown,
  pricePointId: unknown,
): Promise<ActionResult> {
  const pointId = coerceId(pricePointId);
  if (pointId === null) return INVALID_MEASUREMENT;

  return writeTo(productId, (db, id) => excludeOffer(db, id, pointId));
}

/** Lets an excluded offer be measured again. */
export async function readmitOfferAction(
  productId: unknown,
  pricePointId: unknown,
): Promise<ActionResult> {
  const pointId = coerceId(pricePointId);
  if (pointId === null) return INVALID_MEASUREMENT;

  return writeTo(productId, (db, id) => readmitOffer(db, id, pointId));
}
