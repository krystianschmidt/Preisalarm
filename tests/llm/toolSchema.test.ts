import { describe, expect, it } from "vitest";

import {
  ASK_CLARIFYING_QUESTION_TOOL,
  SAVE_PRODUCT_SPEC_TOOL,
  buildProductSpecToolSchema,
} from "../../src/lib/llm/toolSchema";
import { MATCHED_ATTRIBUTE_KEYS } from "../../src/lib/match/attributes";
import { productSpecSchema, validateSpec } from "../../src/lib/spec";
import { MAX_SEARCH_QUERIES } from "../../src/lib/spec-guard";

type JsonSchema = {
  type?: string;
  properties?: Record<string, unknown>;
  required?: string[];
  $ref?: string;
  definitions?: unknown;
};

const schema = buildProductSpecToolSchema() as JsonSchema;

describe("derived tool schema", () => {
  it("declares every specification field", () => {
    const specFields = Object.keys(productSpecSchema.shape);
    const schemaFields = Object.keys(schema.properties ?? {});
    expect(schemaFields.sort()).toEqual(specFields.sort());
  });

  it("requires exactly what the validator demands", () => {
    // Fields with a default or marked optional are not required as *input*.
    const requiredByValidator = Object.entries(productSpecSchema.shape)
      .filter(([, field]) => !field.isOptional())
      .map(([name]) => name);

    expect((schema.required ?? []).sort()).toEqual(requiredByValidator.sort());
  });

  it("is self-contained — no $ref pointers for the tool API to resolve", () => {
    expect(JSON.stringify(schema)).not.toContain("$ref");
    expect(schema.definitions).toBeUndefined();
  });

  it("omits the $schema key the tool API has no use for", () => {
    expect(schema).not.toHaveProperty("$schema");
  });

  it("describes an object", () => {
    expect(schema.type).toBe("object");
  });
});

describe("agreement between tool schema and validator", () => {
  it("accepts an object shaped by the tool schema", () => {
    // The minimum a model could return while satisfying `required`.
    const modelOutput = {
      type: "category",
      title: "Winterreifen 205/55 R16",
      category: "Winterreifen",
      searchQueries: ["Winterreifen 205/55 R16 Continental"],
    };

    expect(() => validateSpec(modelOutput)).not.toThrow();
  });

  it("accepts a fully populated object shaped by the tool schema", () => {
    const modelOutput = {
      type: "category",
      title: "Winterreifen 205/55 R16",
      category: "Winterreifen",
      requiredAttributes: { size: "205/55 R16" },
      optionalAttributes: {},
      brandAllowlist: ["Continental"],
      quantity: 4,
      condition: "new",
      priceThreshold: { scope: "total", amount: 480, currency: "EUR" },
      searchQueries: ["Winterreifen 205/55 R16 Continental"],
      matchRules: { mustInclude: ["205/55"], mustMatchBrand: true },
    };

    expect(() => validateSpec(modelOutput)).not.toThrow();
  });

  it("stays in step when the specification schema grows", () => {
    // Guards the reason this schema is derived rather than hand-written: a new
    // field must appear here without a separate edit.
    const specFieldCount = Object.keys(productSpecSchema.shape).length;
    expect(Object.keys(schema.properties ?? {})).toHaveLength(specFieldCount);
  });
});

describe("what the guard would refuse", () => {
  const { requiredAttributes, searchQueries } = schema.properties as Record<
    string,
    {
      properties?: Record<string, { description: string }>;
      additionalProperties?: unknown;
      maxItems?: number;
    }
  >;

  it("says which values each checkable attribute understands", () => {
    expect(Object.keys(requiredAttributes?.properties ?? {})).toEqual(
      MATCHED_ATTRIBUTE_KEYS,
    );
    expect(requiredAttributes?.properties?.["size"]?.description).toContain(
      "205/55 R16",
    );
  });

  it("takes a measure under any other name", () => {
    expect(requiredAttributes?.additionalProperties).toEqual({
      type: "string",
      description: expect.stringContaining("60 cm"),
    });
  });

  it("allows no more queries than a run may make", () => {
    expect(searchQueries?.maxItems).toBe(MAX_SEARCH_QUERIES);
  });

  it("closes every object whose fields are known", () => {
    // The validator drops an unknown key without a word, and the model would
    // believe it had been recorded.
    const closed = JSON.parse(JSON.stringify(schema)) as {
      additionalProperties?: unknown;
      properties: Record<string, { additionalProperties?: unknown }>;
    };
    expect(closed.additionalProperties).toBe(false);
    for (const field of ["matchRules", "sources", "quality"]) {
      expect(closed.properties[field]?.additionalProperties, field).toBe(false);
    }
  });
});

describe("tool definitions", () => {
  it("exposes the save tool with a derived schema", () => {
    expect(SAVE_PRODUCT_SPEC_TOOL.name).toBe("save_product_spec");
    expect(SAVE_PRODUCT_SPEC_TOOL.input_schema).toHaveProperty("properties");
  });

  it("exposes the clarifying-question tool with a single question field", () => {
    expect(ASK_CLARIFYING_QUESTION_TOOL.name).toBe("ask_clarifying_question");
    expect(ASK_CLARIFYING_QUESTION_TOOL.input_schema.required).toEqual([
      "question",
    ]);
  });
});
