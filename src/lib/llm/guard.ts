/**
 * What stands between the model's output and the database.
 *
 * Three checks, each preventing a product that would look fine and then not
 * work:
 *
 *  1. **The specification must pass `parseSpec`** — the same validator the
 *     worker reads through. The model satisfies a JSON Schema; the worker
 *     satisfies Zod. Anything passing the first and failing the second gets
 *     stored and is then unreadable: listed on every screen, processed by
 *     nothing.
 *
 *  2. **Required attribute keys must have a matcher.** A key with none
 *     escalates *every* offer for that product to `uncertain` — by design,
 *     because the alternative is deciding silently. A model free to invent
 *     `farbe` therefore creates a product whose every offer becomes a review
 *     question, and no answer to any of them helps, because what cannot be
 *     checked is the specification itself.
 *
 *  3. **Search queries are bounded.** Each is a metered search spent on every
 *     run, forever. Five is not a budget policy — one product at five daily
 *     queries is already 150 searches a month against an allowance of about
 *     100 — it is a safety net against a model that pattern-matches "be
 *     thorough".
 *
 * Nothing is repaired. Filling in a default for a field the model got wrong
 * produces a product the user never agreed to.
 */
import { MATCHED_ATTRIBUTE_KEYS } from "@/lib/match/attributes";
import {
  validateSpec,
  SpecValidationError,
  type ProductSpec,
} from "@/lib/spec";

/** A safety net, not a frequency policy. `WORKER_SCHEDULE` is that lever. */
export const MAX_SEARCH_QUERIES = 5;

export type GuardResult =
  | { ok: true; spec: ProductSpec }
  | { ok: false; message: string; fieldPaths: string[] };

function reject(message: string, ...fieldPaths: string[]): GuardResult {
  return { ok: false, message, fieldPaths };
}

/**
 * Validates a specification the model produced.
 *
 * `input` is whatever arrived in the tool call — deliberately `unknown`,
 * because trusting its shape is the mistake this function exists to prevent.
 */
export function guardProducedSpec(input: unknown): GuardResult {
  let spec: ProductSpec;
  try {
    spec = validateSpec(input);
  } catch (error) {
    if (error instanceof SpecValidationError) {
      return {
        ok: false,
        message: `Die Spezifikation ist unvollständig oder widersprüchlich: ${error.message}`,
        fieldPaths: error.fieldPaths,
      };
    }
    return reject(error instanceof Error ? error.message : String(error));
  }

  const unknownKeys = Object.keys(spec.requiredAttributes).filter(
    (key) => !MATCHED_ATTRIBUTE_KEYS.includes(key),
  );

  if (unknownKeys.length > 0) {
    // Named, because a product that quietly cannot match is indistinguishable
    // from one for which nothing is on sale.
    return reject(
      `Das Pflichtmerkmal „${unknownKeys[0]}" kann nicht automatisch geprüft ` +
        `werden. Prüfbar sind: ${MATCHED_ATTRIBUTE_KEYS.join(", ")}. ` +
        `Ein Produkt mit einem ungeprüften Pflichtmerkmal würde bei jedem ` +
        `Angebot nachfragen, ohne dass eine Antwort hilft.`,
      ...unknownKeys.map((key) => `requiredAttributes.${key}`),
    );
  }

  if (spec.searchQueries.length > MAX_SEARCH_QUERIES) {
    return reject(
      `${spec.searchQueries.length} Suchanfragen sind zu viele — höchstens ` +
        `${MAX_SEARCH_QUERIES}. Jede Anfrage wird bei jedem Lauf verbraucht.`,
      "searchQueries",
    );
  }

  // `productSpecSchema` already requires at least one, but this path is the
  // one place a produced spec is checked, and the consequence — a product
  // that is never searched while looking active — is worth its own line.
  if (spec.searchQueries.length === 0) {
    return reject(
      "Ohne Suchanfrage würde das Produkt nie gesucht.",
      "searchQueries",
    );
  }

  return { ok: true, spec };
}

/**
 * The attribute keys the matcher can check, for the system prompt.
 *
 * Derived, never written out by hand: a matcher added to the table has to
 * reach the model without a second edit, or the model keeps avoiding a key
 * that would now work.
 */
export function describeCheckableAttributes(): string {
  return MATCHED_ATTRIBUTE_KEYS.join(", ");
}
