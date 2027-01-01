/**
 * What the Server Actions have in common at their edges.
 *
 * An ordinary module on purpose: everything a "use server" file exports
 * becomes an endpoint of its own.
 */
import { revalidatePath } from "next/cache";

import { getDb, type AppDatabase } from "@/db/index";

import { refuse, type Refusal, type WriteResult } from "./refusal";

/**
 * An id as it arrives from outside, or null.
 *
 * Nothing is repaired: `parseInt` turns „7abc“ into the seventh product, and
 * the next thing that happens to it may be its deletion.
 */
export function coerceId(value: unknown): number | null {
  const id =
    typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
  return Number.isSafeInteger(id) && (id as number) > 0 ? (id as number) : null;
}

/** For the question „how many pieces does this price cover?“. */
export function readBundleCount(
  text: unknown,
): { ok: true; count: number | undefined } | Refusal {
  if (text === undefined || text === "") return { ok: true, count: undefined };
  const count = Number(text);
  return Number.isInteger(count) && count >= 1
    ? { ok: true, count }
    : refuse("Bitte eine ganze Stückzahl ab 1 angeben.", "bundleCount");
}

/**
 * Refreshes the screens once something was written.
 *
 * All of them. A price target shows on five and an answered question on four,
 * and a list of them is out of date with the next screen that shows either.
 */
export function refreshAfter<T extends { ok: boolean }>(result: T): T {
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

/** Writes to one thing, whose id came from the browser. */
export function writeTo(
  id: unknown,
  write: (db: AppDatabase, id: number) => WriteResult,
): WriteResult {
  const known = coerceId(id);
  return known === null
    ? refuse("Ungültige Kennung.")
    : refreshAfter(write(getDb(), known));
}
