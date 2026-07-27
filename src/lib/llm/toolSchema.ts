/**
 * The definition chat's tool schema, derived from the Zod specification.
 *
 * Deliberately derived rather than hand-written: what the model is allowed to
 * produce and what the validator accepts must be the same statement, or they
 * drift silently. A field added to `productSpecSchema` appears here without a
 * separate edit.
 */
import { zodToJsonSchema } from "zod-to-json-schema";

import { productSpecSchema } from "../spec";

/**
 * JSON Schema for the `save_product_spec` tool.
 *
 * `$refStrategy: "none"` inlines everything: the Anthropic tool API expects a
 * self-contained `input_schema`, and `$ref` pointers into a `definitions`
 * block are not reliably resolved there.
 */
export function buildProductSpecToolSchema(): Record<string, unknown> {
  const schema = zodToJsonSchema(productSpecSchema, {
    $refStrategy: "none",
    target: "jsonSchema7",
  });

  // zodToJsonSchema emits a $schema key that the tool API has no use for.
  const { $schema: _ignored, ...rest } = schema as Record<string, unknown>;
  return rest;
}

export const SAVE_PRODUCT_SPEC_TOOL = {
  name: "save_product_spec",
  description:
    "Speichere das vollständige, eindeutige Produkt-Spec. Rufe dies erst auf, " +
    "wenn alle Pflichtangaben geklärt sind.",
  get input_schema(): Record<string, unknown> {
    return buildProductSpecToolSchema();
  },
} as const;

export const ASK_CLARIFYING_QUESTION_TOOL = {
  name: "ask_clarifying_question",
  description:
    "Stelle EINE gezielte Rückfrage, wenn Angaben fehlen oder mehrdeutig sind.",
  input_schema: {
    type: "object",
    properties: {
      question: {
        type: "string",
        description: "Die Rückfrage auf Deutsch. Immer nur eine Frage.",
      },
    },
    required: ["question"],
    additionalProperties: false,
  },
} as const;
