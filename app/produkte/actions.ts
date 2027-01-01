"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import {
  acceptOffer,
  disregardPricePoint,
  excludeOffer,
  reinstatePricePoint,
  resetOffer,
  setModelExcluded,
} from "@/db/decisions";
import { getDb } from "@/db/index";
import {
  deleteProduct,
  markBought,
  requestDetails,
  requestSearch,
  requestSearchOfAll,
  setAlertWishes,
  setSearchInterval,
  setStatus,
  updateSpec,
  updateThreshold,
} from "@/db/mutations";
import {
  coerceId,
  readBundleCount,
  refreshAfter,
  writeTo,
} from "@/lib/actions";
import { ALERT_MODES, FALLS } from "@/lib/alert/kinds";
import { parseAmount } from "@/lib/price/money";
import { refuse, type WriteResult } from "@/lib/refusal";
import { SEARCH_INTERVALS } from "@/lib/schedule";
import { readSpecForm } from "@/lib/spec-form";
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

// ---------------------------------------------------------------------------
// The product
// ---------------------------------------------------------------------------

export async function pauseProductAction(
  productId: unknown,
): Promise<WriteResult> {
  return writeTo(productId, (db, id) => setStatus(db, id, "paused"));
}

export async function resumeProductAction(
  productId: unknown,
): Promise<WriteResult> {
  return writeTo(productId, (db, id) => setStatus(db, id, "active"));
}

/** Resuming is the way back from it. */
export async function markBoughtAction(
  productId: unknown,
  purchase: unknown,
): Promise<WriteResult> {
  const read = purchaseForm.safeParse(purchase);
  if (!read.success) return refuse("Ungültige Angaben.");
  const { price, from } = read.data;

  const amount = price === "" ? null : parseAmount(price);
  if (amount === null && price !== "") {
    return refuse(
      "Bitte einen Betrag eingeben, z. B. 480,00, oder das Feld leer lassen.",
      "price",
    );
  }
  return writeTo(productId, (db, id) =>
    markBought(db, id, { price: amount, from: from === "" ? null : from }),
  );
}

/** What a product reports. Given is only what changes. */
export async function setAlertWishesAction(
  productId: unknown,
  wishes: unknown,
): Promise<WriteResult> {
  const read = alertWishes.safeParse(wishes);
  if (!read.success) return refuse("Unbekannte Einstellung.");
  return writeTo(productId, (db, id) => setAlertWishes(db, id, read.data));
}

export async function setSearchIntervalAction(
  productId: unknown,
  interval: unknown,
): Promise<WriteResult> {
  const known = SEARCH_INTERVALS.find((value) => value === interval);
  if (known === undefined) return refuse("Unbekannter Rhythmus.");
  return writeTo(productId, (db, id) => setSearchInterval(db, id, known));
}

const shortText = z.string().trim().max(200);
const purchaseForm = z.object({ price: shortText, from: shortText });

const alertWishes = z
  .strictObject({
    alertsEnabled: z.boolean(),
    alertMode: z.enum(ALERT_MODES),
    alertOnLow: z.boolean(),
    alertOnFall: z.literal(FALLS).nullable(),
  })
  .partial()
  .refine((wishes) => Object.keys(wishes).length > 0);

export interface ThresholdInput {
  amount: string;
  scope: string;
  /** "1" removes the threshold entirely. */
  remove?: string;
}

export async function saveThresholdAction(
  productId: unknown,
  input: ThresholdInput,
): Promise<WriteResult> {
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

/** Everything about the product but its type, which is fixed. */
export async function saveSpecAction(
  productId: unknown,
  form: unknown,
): Promise<WriteResult> {
  const read = readSpecForm(form);
  if (!read.ok) return read;
  return writeTo(productId, (db, id) => updateSpec(db, id, read.fields));
}

const PRIORITIES = ["price", "balanced", "quality"] as const;

/** What counts for the recommendation. Turns no offer away. */
export async function setPriorityAction(
  productId: unknown,
  priority: unknown,
): Promise<WriteResult> {
  const known = PRIORITIES.find((value) => value === priority);
  if (known === undefined) return refuse("Unbekannte Gewichtung.");
  return writeTo(productId, (db, id) =>
    updateSpec(db, id, ({ quality }) => ({
      quality: { ...quality, priority: known },
    })),
  );
}

/** Can navigate away as well: the product's own screen is gone afterwards. */
export async function deleteProductAction(
  productId: unknown,
  options: { redirectToList?: boolean } = {},
): Promise<WriteResult> {
  const result = writeTo(productId, deleteProduct);

  // redirect() signals by throwing, so it must be the last thing that runs.
  if (result.ok && options.redirectToList === true) redirect("/produkte");
  return result;
}

// ---------------------------------------------------------------------------
// Asking the worker. Spends searches, and the button that leads here says so.
// ---------------------------------------------------------------------------

export async function searchNowAction(
  productId: unknown,
): Promise<WriteResult> {
  return writeTo(productId, requestSearch);
}

export async function searchAllAction(): Promise<WriteResult> {
  return refreshAfter(requestSearchOfAll(getDb()));
}

export async function requestDetailsAction(
  productId: unknown,
  modelKey: unknown,
): Promise<WriteResult> {
  if (typeof modelKey !== "string") return refuse("Unbekanntes Modell.");
  return writeTo(productId, (db, id) => requestDetails(db, id, modelKey));
}

// ---------------------------------------------------------------------------
// Offers
// ---------------------------------------------------------------------------

const id = z.int().positive();
/** An offer by itself, or the one behind a measurement. */
const offerRef = z.union([
  z.object({ offerId: id }),
  z.object({ pricePointId: id }),
]);

const INVALID_OFFER = refuse("Ungültiges Angebot.");

/** Takes an offer out of this product for good. */
export async function excludeOfferAction(
  productId: unknown,
  offer: unknown,
): Promise<WriteResult> {
  const ref = offerRef.safeParse(offer);
  if (!ref.success) return INVALID_OFFER;
  return writeTo(productId, (db, id) => excludeOffer(db, id, ref.data));
}

/** Leaves an offer to the rules again. */
export async function resetOfferAction(
  productId: unknown,
  offer: unknown,
): Promise<WriteResult> {
  const ref = offerRef.safeParse(offer);
  if (!ref.success) return INVALID_OFFER;
  return writeTo(productId, (db, id) => resetOffer(db, id, ref.data));
}

/** Takes in what was sorted out. */
export async function acceptOfferAction(
  productId: unknown,
  offerId: unknown,
  bundleCount?: unknown,
): Promise<WriteResult> {
  const known = coerceId(offerId);
  if (known === null) return INVALID_OFFER;
  const said = readBundleCount(bundleCount);
  if (!said.ok) return said;
  return writeTo(productId, (db, id) => acceptOffer(db, id, known, said.count));
}

export async function setModelExcludedAction(
  productId: unknown,
  modelKey: unknown,
  excluded: unknown,
): Promise<WriteResult> {
  if (typeof modelKey !== "string") return refuse("Unbekanntes Modell.");
  return writeTo(productId, (db, id) =>
    setModelExcluded(db, id, modelKey, excluded === true),
  );
}

// ---------------------------------------------------------------------------
// Measurements
// ---------------------------------------------------------------------------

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
): Promise<WriteResult> {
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
): Promise<WriteResult> {
  const pointId = coerceId(pricePointId);
  if (pointId === null) return INVALID_MEASUREMENT;

  return writeTo(productId, (db, id) => reinstatePricePoint(db, id, pointId));
}
