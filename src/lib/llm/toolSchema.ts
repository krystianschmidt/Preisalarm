/**
 * The definition chat's tool schema, derived from the Zod specification.
 *
 * Deliberately derived rather than hand-written: what the model is allowed to
 * produce and what the validator accepts must be the same statement, or they
 * drift silently. A field added to `productSpecSchema` appears here without a
 * separate edit.
 */
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";

import {
  acceptedValues,
  MATCHED_ATTRIBUTE_KEYS,
  MEASURED_VALUES,
} from "@/lib/match/attributes";
import { MAX_SEARCH_QUERIES } from "@/lib/spec-guard";

import { productSpecSchema } from "../spec";

/**
 * JSON Schema for the `save_product_spec` tool.
 *
 * `io: "input"` describes what may be *handed in*: a field with a default is
 * then optional, which is what the validator accepts. The output view would
 * require every field, and the model would be asked for values it was meant to
 * be able to leave out.
 *
 * Objects are closed, except for the attributes, whose keys are free. The
 * validator drops an unknown key without a word, so a model that invents one
 * would believe it had been recorded.
 *
 * Two rules live in `spec-guard.ts` because stored products may break them.
 * They are written into the schema here, where the model can still follow them
 * instead of being turned away afterwards.
 */
export function buildProductSpecToolSchema(): Record<string, unknown> {
  const { $schema: _ignored, ...schema } = z.toJSONSchema(productSpecSchema, {
    io: "input",
    override: ({ jsonSchema, path }) => {
      const field = path.join(".");
      if (field === "properties.requiredAttributes") {
        delete jsonSchema.propertyNames;
        jsonSchema.additionalProperties = {
          type: "string",
          description: MEASURED_VALUES,
        };
        jsonSchema.properties = Object.fromEntries(
          MATCHED_ATTRIBUTE_KEYS.map((key) => [
            key,
            { type: "string", description: acceptedValues(key) ?? key },
          ]),
        );
      }
      if (field === "properties.searchQueries") {
        jsonSchema.maxItems = MAX_SEARCH_QUERIES;
      }
      if (jsonSchema.type === "object") {
        jsonSchema.additionalProperties ??= false;
      }
    },
  });
  return schema;
}

/**
 * Typed as the SDK's own `Tool`, so a shape the API would reject fails at
 * compile time here rather than at the first real request.
 *
 * The cast on `input_schema` is the single place the derived schema is
 * asserted to be an object schema. `z.toJSONSchema` returns a general one;
 * `productSpecSchema` is a `z.object`, so the emitted `type` is always
 * `"object"` — a fact the type system cannot see through the generic return.
 */
export const SAVE_PRODUCT_SPEC_TOOL: Anthropic.Tool = {
  name: "save_product_spec",
  description:
    "Speichere das vollständige, eindeutige Produkt-Spec. Rufe dies erst auf, " +
    "wenn alle Pflichtangaben geklärt sind.",
  get input_schema(): Anthropic.Tool.InputSchema {
    return buildProductSpecToolSchema() as Anthropic.Tool.InputSchema;
  },
};

export const ASK_CLARIFYING_QUESTION_TOOL: Anthropic.Tool = {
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
};
