/**
 * The checks a specification must pass before it is stored, whatever wrote it.
 *
 * These used to live beside the definition chat, because the chat was the only
 * thing producing specifications. It is not any more — a specification can now
 * be edited by hand — and neither rule below has anything to do with where the
 * input came from:
 *
 *  1. **The specification must pass `validateSpec`** — the same validator the
 *     worker reads through. Anything that satisfies a form or a JSON Schema and
 *     fails Zod gets stored and is then unreadable: listed on every screen,
 *     processed by nothing.
 *
 *  2. **Required attribute keys must have a matcher.** A key with none
 *     escalates *every* offer for that product to `uncertain` — by design,
 *     because the alternative is deciding silently. A product with `farbe` as a
 *     required attribute therefore turns every offer into a review question,
 *     and no answer to any of them helps, because what cannot be checked is the
 *     specification itself. A model can invent such a key; so can a person.
 *
 *  3. **Search queries are bounded.** Each is a metered search spent on every
 *     run, forever. Five is not a budget policy — one product at five daily
 *     queries is already 150 searches a month against an allowance of about
 *     100 — it is a safety net.
 *
 * Nothing is repaired. Filling in a default for a field that arrived wrong
 * produces a product the user never agreed to.
 *
 * One implementation, deliberately. Two copies of the attribute-key rule drift
 * the moment a matcher is added, and the stale copy's failure is a product that
 * can never be reviewed.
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
 * Checks an already-valid specification against the rules Zod cannot express.
 *
 * Split from `guardSpecInput` so a caller holding a parsed specification — an
 * amendment, which starts from one — does not have to round-trip through
 * `unknown` to be checked.
 */
export function guardSpec(spec: ProductSpec): GuardResult {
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

  // `productSpecSchema` already requires at least one, but this is the one
  // place a whole specification is checked, and the consequence — a product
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
 * Validates and then guards.
 *
 * `input` is deliberately `unknown`: trusting its shape is the mistake this
 * function exists to prevent, and both of its callers — an LLM tool call and a
 * form body — arrive shapeless.
 */
export function guardSpecInput(input: unknown): GuardResult {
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

  return guardSpec(spec);
}

/**
 * The attribute keys the matcher can check, for the system prompt and for the
 * editing surface's field list.
 *
 * Derived, never written out by hand: a matcher added to the table has to
 * reach both without a second edit, or the model keeps avoiding a key that
 * would now work and the form keeps not offering it.
 */
export function describeCheckableAttributes(): string {
  return MATCHED_ATTRIBUTE_KEYS.join(", ");
}
