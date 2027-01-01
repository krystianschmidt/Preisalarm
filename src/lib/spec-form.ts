/**
 * A specification as a form holds it: every value is text, a list has one entry
 * per line.
 *
 * One form for a product typed in by hand, for what the chat proposes and for
 * every later edit. What is read here is checked like anything else that wants
 * to become a specification, see `spec-guard.ts`.
 */
import { z } from "zod";

import { parseAmount } from "@/lib/price/money";
import { refuse, type Refusal } from "@/lib/refusal";
import type { ProductSpec, SpecPatch } from "@/lib/spec";
import {
  attributeKeyOf,
  attributeLabel,
  attributeName,
  attributeValueLabel,
  attributeValueOf,
} from "@/lib/spec-labels";

const formSchema = z.object({
  type: z.enum(["concrete", "category"]),
  title: z.string(),
  category: z.string(),
  notes: z.string(),
  /** What amounts are in. Shown beside them and fixed once a product exists. */
  currency: z.string(),
  targetAmount: z.string(),
  targetScope: z.enum(["total", "per_unit"]),
  quantity: z.string(),
  condition: z.enum(["new", "used", "any"]),
  usedMaxPrice: z.string(),
  searchQueries: z.string(),
  usedQuery: z.string(),
  ebay: z.boolean(),
  classifieds: z.boolean(),
  stores: z.boolean(),
  mustInclude: z.string(),
  mustIncludeAny: z.string(),
  mustExclude: z.string(),
  brandAllowlist: z.string(),
  mustMatchBrand: z.boolean(),
  excludeMerchants: z.string(),
  requiredAttributes: z.string(),
  optionalAttributes: z.string(),
  priority: z.enum(["price", "balanced", "quality"]),
  minRating: z.string(),
});

export type SpecForm = z.infer<typeof formSchema>;

export const EMPTY_SPEC_FORM: SpecForm = {
  type: "category",
  title: "",
  category: "",
  notes: "",
  currency: "EUR",
  targetAmount: "",
  targetScope: "total",
  quantity: "1",
  condition: "new",
  usedMaxPrice: "",
  searchQueries: "",
  usedQuery: "",
  ebay: false,
  classifieds: false,
  stores: false,
  mustInclude: "",
  mustIncludeAny: "",
  mustExclude: "",
  brandAllowlist: "",
  mustMatchBrand: false,
  excludeMerchants: "",
  requiredAttributes: "",
  optionalAttributes: "",
  priority: "balanced",
  minRating: "",
};

// ---------------------------------------------------------------------------
// From a specification
// ---------------------------------------------------------------------------

const lines = (entries: readonly string[]) => entries.join("\n");

const pairs = (map: Record<string, string>) =>
  lines(
    Object.entries(map).map(
      ([key, value]) =>
        `${attributeName(key)}: ${attributeValueLabel(key, value)}`,
    ),
  );

/** „480“ and „480,50“, as somebody would type it. */
export function amountAsTyped(amount: number | undefined): string {
  if (amount === undefined) return "";
  return Number.isInteger(amount)
    ? String(amount)
    : amount.toFixed(2).replace(".", ",");
}

export function toSpecForm(
  spec: ProductSpec,
  currency = spec.priceThreshold?.currency ?? "EUR",
): SpecForm {
  const { matchRules, sources, quality, priceThreshold } = spec;
  return {
    type: spec.type,
    title: spec.title,
    category: spec.category,
    notes: spec.notes,
    currency,
    targetAmount: amountAsTyped(priceThreshold?.amount),
    targetScope: priceThreshold?.scope ?? "total",
    quantity: String(spec.quantity),
    condition: spec.condition,
    usedMaxPrice: amountAsTyped(spec.usedMaxPrice),
    searchQueries: lines(spec.searchQueries),
    usedQuery: spec.usedQuery,
    ...sources,
    mustInclude: lines(matchRules.mustInclude),
    mustIncludeAny: lines(matchRules.mustIncludeAny),
    mustExclude: lines(matchRules.mustExclude),
    brandAllowlist: lines(spec.brandAllowlist),
    mustMatchBrand: matchRules.mustMatchBrand,
    excludeMerchants: lines(matchRules.excludeMerchants),
    requiredAttributes: pairs(spec.requiredAttributes),
    optionalAttributes: pairs(spec.optionalAttributes),
    priority: quality.priority,
    minRating: quality.minRating?.toString().replace(".", ",") ?? "",
  };
}

// ---------------------------------------------------------------------------
// To a specification
// ---------------------------------------------------------------------------

/** Everything the form shows. A field it does not know must fail to compile. */
export type SpecFields = Required<SpecPatch>;

export type SpecFormResult =
  | {
      ok: true;
      type: ProductSpec["type"];
      currency: string;
      fields: SpecFields;
    }
  | Refusal;

/** Split at line breaks only: a query may well contain a comma. */
function toList(text: string): string[] {
  return text
    .split("\n")
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "");
}

/**
 * Words and names. A comma separates them as well, because that is how people
 * write a list: „Kühlschrank, Kühlkombi“ as a single term is in no title. The
 * one between two digits belongs to a number, as in „1,5 TB“.
 */
function toTerms(text: string): string[] {
  return toList(text.replace(/(?<!\d),|,(?!\d)/g, "\n"));
}

/** Marks what cannot be read, instead of skipping or replacing it. */
class Unreadable extends Error {
  constructor(
    message: string,
    readonly field: string,
  ) {
    super(message);
  }
}

/** One „Breite: 60 cm“ per line. */
function toAttributes(
  text: string,
  label: string,
  field: string,
): Record<string, string> {
  const attributes = new Map<string, string>();
  for (const line of toList(text)) {
    const [, name = "", value = ""] = /^([^:=]*)[:=](.*)$/.exec(line) ?? [];
    const key = attributeKeyOf(name);
    // Skipped, it would be a constraint the user believes they set.
    if (key === "" || value.trim() === "") {
      throw new Unreadable(
        `Bitte je Zeile „Merkmal: Wert“ angeben. ${label}: „${line}“ passt nicht dazu.`,
        field,
      );
    }
    if (attributes.has(key)) {
      throw new Unreadable(
        `${label}: „${attributeLabel(key)}“ steht zweimal da.`,
        field,
      );
    }
    attributes.set(key, attributeValueOf(key, value));
  }
  return Object.fromEntries(attributes);
}

function toAmount(text: string, field: string): number | null {
  if (text.trim() === "") return null;
  const amount = parseAmount(text);
  if (amount === null) {
    throw new Unreadable(
      `„${text.trim()}“ ist kein Betrag. So geht es: 480 oder 480,50.`,
      field,
    );
  }
  return amount;
}

function toQuantity(text: string): number {
  const quantity = Number(text);
  if (!Number.isInteger(quantity) || quantity < 1) {
    throw new Unreadable(
      "Die Menge muss eine ganze Zahl ab 1 sein.",
      "quantity",
    );
  }
  return quantity;
}

function toRating(text: string): number | undefined {
  if (text.trim() === "") return undefined;
  const rating = Number(text.trim().replace(",", "."));
  if (!(rating >= 1 && rating <= 5)) {
    throw new Unreadable(
      "Die Mindestbewertung liegt zwischen 1 und 5 Sternen.",
      "quality.minRating",
    );
  }
  return rating;
}

/** `input` is whatever arrived: a form is no boundary. */
export function readSpecForm(input: unknown): SpecFormResult {
  const parsed = formSchema.safeParse(input);
  if (!parsed.success) return refuse("Das Formular ist nicht lesbar.");
  const form = parsed.data;

  try {
    const target = toAmount(form.targetAmount, "priceThreshold.amount");
    const minRating = toRating(form.minRating);
    return {
      ok: true,
      type: form.type,
      currency: form.currency,
      fields: {
        title: form.title.trim(),
        category: form.category.trim(),
        notes: form.notes.trim(),
        // No currency: an existing product knows its own.
        priceThreshold:
          target === null ? null : { scope: form.targetScope, amount: target },
        quantity: toQuantity(form.quantity),
        condition: form.condition,
        // Shown only where both are wanted, so what is left in it is not meant.
        usedMaxPrice:
          form.condition === "any"
            ? toAmount(form.usedMaxPrice, "usedMaxPrice")
            : null,
        searchQueries: toList(form.searchQueries),
        usedQuery: form.usedQuery.trim(),
        sources: {
          ebay: form.ebay,
          classifieds: form.classifieds,
          stores: form.stores,
        },
        requiredAttributes: toAttributes(
          form.requiredAttributes,
          "Maße und Merkmale",
          "requiredAttributes",
        ),
        optionalAttributes: toAttributes(
          form.optionalAttributes,
          "Weitere Merkmale",
          "optionalAttributes",
        ),
        brandAllowlist: toTerms(form.brandAllowlist),
        quality: {
          priority: form.priority,
          ...(minRating === undefined ? {} : { minRating }),
        },
        matchRules: {
          mustInclude: toTerms(form.mustInclude),
          mustIncludeAny: toTerms(form.mustIncludeAny),
          mustExclude: toTerms(form.mustExclude),
          mustMatchBrand: form.mustMatchBrand,
          excludeMerchants: toTerms(form.excludeMerchants),
        },
      },
    };
  } catch (error) {
    if (error instanceof Unreadable) return refuse(error.message, error.field);
    throw error;
  }
}

/** For a product that does not exist yet. */
export function toNewSpec({
  type,
  currency,
  fields: { priceThreshold, usedMaxPrice, ...fields },
}: Extract<SpecFormResult, { ok: true }>): unknown {
  return {
    type,
    ...fields,
    ...(priceThreshold === null
      ? {}
      : { priceThreshold: { currency, ...priceThreshold } }),
    ...(usedMaxPrice === null ? {} : { usedMaxPrice }),
  };
}
