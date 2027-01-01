/**
 * Storing and recovering an `UncertainReason`.
 *
 * The review item keeps the German question *and* the structured reason. The
 * question is what was actually asked and must be shown verbatim; the reason
 * is what code has to compare — grouping the offers of an under-specified
 * product, and telling one question apart from another, are both impossible
 * against prose.
 *
 * Parsing back is deliberately total: a row written before these columns
 * existed, or one whose payload no longer matches the current shape, returns
 * `null` rather than throwing. A review screen that crashed on one unreadable
 * row would hide every other question on it.
 */
import { parseUnknownReason } from "@/lib/price/format";

import type { UncertainReason } from "./filter";
import { containsTerm, isBlank } from "./terms";

export interface StoredReason {
  rule: string;
  /** The payload minus the discriminant, or null when the rule carries none. */
  detail: string | null;
}

export function serializeUncertainReason(
  reason: UncertainReason,
): StoredReason {
  const { rule, ...rest } = reason;
  const hasPayload = Object.keys(rest).length > 0;

  return { rule, detail: hasPayload ? JSON.stringify(rest) : null };
}

/**
 * Returns `null` when the reason cannot be recovered — an older row, or a
 * payload that no longer fits the rule it claims. Callers treat that as
 * "an ordinary question", which is exactly what such an item still is.
 */
export function parseUncertainReason(
  rule: string | null,
  detail: string | null,
): UncertainReason | null {
  if (rule === null) return null;

  let payload: Record<string, unknown> = {};
  if (detail !== null) {
    try {
      const parsed: unknown = JSON.parse(detail);
      if (
        parsed === null ||
        typeof parsed !== "object" ||
        Array.isArray(parsed)
      )
        return null;
      payload = parsed as Record<string, unknown>;
    } catch {
      return null;
    }
  }

  switch (rule) {
    case "not-discriminating":
      return { rule: "not-discriminating" };

    case "unresolved-unit": {
      const known = parseUnknownReason(payload["detail"]);
      return known === null ? null : { rule: "unresolved-unit", detail: known };
    }

    case "uncheckable-attribute":
    case "unstated-attribute":
      return typeof payload["attribute"] === "string" &&
        typeof payload["required"] === "string"
        ? {
            rule,
            attribute: payload["attribute"],
            required: payload["required"],
          }
        : null;

    case "assistant":
      return typeof payload["doubt"] === "string"
        ? { rule, doubt: payload["doubt"] }
        : null;

    default:
      // A rule this build does not know. Not an error: the row was written by
      // a version that knew more, and the question is still readable.
      return null;
  }
}

/**
 * The term a confirmation could turn into a rule, or `null`.
 *
 * Only the attribute the question was about: learning anything else would put
 * a rule in the specification that the user never agreed to. And only a value
 * the title names, because a rule this very offer fails would turn away
 * everything.
 */
export function learnableToken(
  reason: UncertainReason | null,
  offerTitle: string,
): string | null {
  return reason?.rule === "uncheckable-attribute" &&
    !isBlank(reason.required) &&
    containsTerm(offerTitle, reason.required)
    ? reason.required
    : null;
}
