/**
 * The product specification — the single source of truth.
 *
 * Search queries, matching, alerting and every UI surface derive from this
 * object. It is defined once, here, and serves three consumers:
 *
 *   1. runtime validation (Zod)
 *   2. the TypeScript type (inferred, never hand-written)
 *   3. the definition chat's LLM tool schema (derived, see toolSchema.ts)
 *
 * The implementation plan hand-writes the JSON Schema as a second copy; the
 * two had already drifted inside the document itself. Two definitions of one
 * shape fail asymmetrically — the model produces a field the validator
 * rejects, and it surfaces as a confusing chat loop rather than a type error.
 */
import { z } from "zod";

// ---------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------

export const priceThresholdSchema = z.object({
  /** Whether `amount` covers one item or the whole desired quantity. */
  scope: z.enum(["per_unit", "total"]),
  amount: z.number().positive(),
  currency: z.string().min(1).default("EUR"),
});

export const matchRulesSchema = z.object({
  /** Substrings that must appear in an offer title, e.g. "205/55", "R16". */
  mustInclude: z.array(z.string()).default([]),
  mustMatchBrand: z.boolean().default(false),
});

export const productSpecSchema = z.object({
  /** `concrete` = a fixed model; `category` = attributes plus a brand allowlist. */
  type: z.enum(["concrete", "category"]),
  title: z.string().min(1),
  category: z.string().min(1),
  requiredAttributes: z.record(z.string()).default({}),
  optionalAttributes: z.record(z.string()).default({}),
  brandAllowlist: z.array(z.string()).default([]),
  quantity: z.number().int().positive().default(1),
  condition: z.enum(["new", "used", "any"]).default("new"),
  /** Absent means: track price history, never alert. */
  priceThreshold: priceThresholdSchema.optional(),
  /**
   * At least one query is required. A specification that cannot be searched
   * for is inert — it would hold a scheduling slot forever without ever
   * producing an offer.
   */
  searchQueries: z.array(z.string().min(1)).min(1),
  matchRules: matchRulesSchema.default({}),
});

export type ProductSpec = z.infer<typeof productSpecSchema>;
export type PriceThreshold = z.infer<typeof priceThresholdSchema>;
export type MatchRules = z.infer<typeof matchRulesSchema>;

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export class SpecValidationError extends Error {
  constructor(
    message: string,
    /** Dot-separated field paths that failed, e.g. `priceThreshold.scope`. */
    readonly fieldPaths: string[],
    readonly issues?: unknown,
  ) {
    super(message);
    this.name = "SpecValidationError";
  }
}

function toValidationError(
  error: z.ZodError,
  context: string,
): SpecValidationError {
  const fieldPaths = error.issues.map((issue) => issue.path.join("."));
  const detail = error.issues
    .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
    .join("; ");
  return new SpecValidationError(
    `${context}: ${detail}`,
    fieldPaths,
    error.issues,
  );
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

/**
 * Validates an arbitrary object as a specification, applying defaults.
 * Use for LLM tool output and for API request bodies.
 */
export function validateSpec(input: unknown): ProductSpec {
  const parsed = productSpecSchema.safeParse(input);
  if (!parsed.success) {
    throw toValidationError(parsed.error, "Invalid product specification");
  }
  return parsed.data;
}

/** Serializes for storage. Validates first, so defaults are persisted explicitly. */
export function serializeSpec(spec: unknown): string {
  return JSON.stringify(validateSpec(spec));
}

/**
 * Reads a specification back from storage.
 *
 * Validates on read, not only on write. "It was valid when we wrote it" has a
 * shelf life: the stored blob survives schema changes, hand edits during
 * debugging, and specs written by an older version. A stale specification must
 * fail here, with a field name, rather than three layers down as an
 * unexplained matching result.
 */
export function parseSpec(json: string): ProductSpec {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new SpecValidationError(
      "Stored specification is not valid JSON",
      ["(root)"],
    );
  }

  const parsed = productSpecSchema.safeParse(raw);
  if (!parsed.success) {
    throw toValidationError(parsed.error, "Stored specification is invalid");
  }
  return parsed.data;
}
