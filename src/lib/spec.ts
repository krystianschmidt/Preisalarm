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

import { countSearches } from "@/lib/ui/searches";

// ---------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------

/*
 * The descriptions are read by the model in the definition chat: they reach it
 * through the derived tool schema and are all it knows about a field.
 *
 * The messages are read by the user, behind the field's name.
 *
 * Rules a stored specification may already break belong in `spec-guard.ts`,
 * which runs only before writing. Tightened here, they would make products
 * unreadable that are running today.
 */
const NOT_EMPTY = "darf nicht leer sein";
const AT_LEAST_ONE = "muss eine ganze Zahl ab 1 sein";

const priceThresholdSchema = z.object({
  scope: z
    .enum(["per_unit", "total"])
    .describe("total: gilt für die ganze Menge. per_unit: gilt für ein Stück."),
  amount: z
    .number()
    .positive("muss größer als 0 sein")
    .describe("Gemeldet wird ab diesem Preis oder darunter."),
  currency: z
    .string()
    .min(1)
    .default("EUR")
    .describe("Währung als ISO-Code, im Normalfall EUR."),
});

const matchRulesSchema = z.object({
  mustInclude: z
    .array(z.string())
    .default([])
    .describe(
      "Begriffe, die im Titel jedes passenden Angebots stehen, etwa eine " +
        "Modellnummer. Fehlt einer davon, wird das Angebot verworfen – nimm " +
        "also nur, was jeder Händler in den Titel schreibt. Bindestriche, " +
        "Leerzeichen und Großschreibung spielen keine Rolle. Ein Begriff " +
        "darf mehrere Möglichkeiten nennen: „PC oder Rechner“.",
    ),
  mustIncludeAny: z
    .array(z.string())
    .default([])
    .describe(
      "Begriffe, von denen mindestens einer im Titel stehen muss, etwa " +
        "Kühlschrank und Kühlkombi. Für alles, was Händler verschieden nennen.",
    ),
  mustExclude: z
    .array(z.string())
    .default([])
    .describe(
      "Begriffe, die in keinem passenden Titel stehen dürfen, etwa Pro Max " +
        "bei der Suche nach dem kleineren Modell. Ersatzteile, Zubehör und " +
        "Defektes fallen ohnehin weg.",
    ),
  mustMatchBrand: z
    .boolean()
    .default(false)
    .describe(
      "true, wenn nur die Marken aus brandAllowlist zählen sollen. Sonst " +
        "zählen sie bei der Empfehlung mehr als andere.",
    ),
  excludeMerchants: z
    .array(z.string())
    .default([])
    .describe("Händler, bei denen nicht gekauft werden soll."),
});

const qualitySchema = z.object({
  priority: z
    .enum(["price", "balanced", "quality"])
    .default("balanced")
    .describe(
      "Was bei der Empfehlung mehr zählt. price: nur der Preis. balanced: " +
        "beides. quality: lieber gut bewertet als billig.",
    ),
  minRating: z
    .number()
    .min(1, "muss zwischen 1 und 5 liegen")
    .max(5, "muss zwischen 1 und 5 liegen")
    .optional()
    .describe(
      "Sterne, unter denen ein Angebot wegfällt. Weglassen, wenn niemand " +
        "danach gefragt hat: Viele Angebote haben keine Bewertung.",
    ),
});

/** Where to look besides Google Shopping. Each costs one search per run. */
const sourcesSchema = z.object({
  ebay: z
    .boolean()
    .default(false)
    .describe("Auch bei eBay suchen. true, wenn Gebrauchtes in Frage kommt."),
  classifieds: z
    .boolean()
    .default(false)
    .describe(
      "Auch nach Anzeigen auf Kleinanzeigen suchen. true, wenn Gebrauchtes " +
        "in Frage kommt und es so etwas dort gibt.",
    ),
  stores: z
    .boolean()
    .default(false)
    .describe(
      "Alle Händler mit Versandkosten zum besten Treffer laden. true bei " +
        "einem bestimmten Modell.",
    ),
});

export const productSpecSchema = z.object({
  type: z
    .enum(["concrete", "category"])
    .describe(
      "concrete: ein bestimmtes Modell. category: eine Produktart mit Merkmalen.",
    ),
  title: z
    .string()
    .min(1, NOT_EMPTY)
    .describe("Kurzer Name, unter dem das Produkt in der Liste steht."),
  notes: z
    .string()
    .default("")
    .describe(
      "Worauf es ankommt, in ein bis drei Sätzen und den Worten des Nutzers: " +
        "Zweck, Wünsche, was nicht in Frage kommt. Die KI-Hilfe liest das, " +
        "wenn sie Angebote beurteilt.",
    ),
  category: z
    .string()
    .min(1, NOT_EMPTY)
    .describe("Produktart, z. B. Winterreifen oder Kopfhörer."),
  requiredAttributes: z
    .record(z.string(), z.string())
    .default({})
    .describe("Merkmale, denen kein Angebot widersprechen darf."),
  optionalAttributes: z
    .record(z.string(), z.string())
    .default({})
    .describe("Weitere Merkmale. Sie beschreiben nur und werden nie geprüft."),
  brandAllowlist: z
    .array(z.string())
    .default([])
    .describe("Gewünschte Marken. Leer heißt: jede Marke."),
  quantity: z
    .number()
    .int(AT_LEAST_ONE)
    .positive(AT_LEAST_ONE)
    .default(1)
    .describe("Wie viele Stück insgesamt gekauft werden sollen."),
  condition: z
    .enum(["new", "used", "any"])
    .default("new")
    .describe("Zustand: neu, gebraucht oder egal."),
  /** On the basis of the target, like every other amount. */
  usedMaxPrice: z
    .number()
    .positive("muss größer als 0 sein")
    .optional()
    .describe(
      "Nur wenn Neues und Gebrauchtes in Frage kommen: was Gebrauchtes " +
        "höchstens kosten darf, gerechnet wie das Preisziel. Teureres fällt " +
        "weg.",
    ),
  /** Absent means: track price history, never alert. */
  priceThreshold: priceThresholdSchema
    .optional()
    .describe(
      "Preisziel. Weglassen, wenn der Preis nur beobachtet und nichts " +
        "gemeldet werden soll.",
    ),
  /**
   * At least one query is required. A specification that cannot be searched
   * for is inert — it would hold a scheduling slot forever without ever
   * producing an offer.
   */
  searchQueries: z
    .array(z.string().min(1, NOT_EMPTY))
    .min(1, "braucht mindestens einen Eintrag")
    .describe(
      "Suchanfragen für Google Shopping, so wie man sie dort eintippen würde.",
    ),
  usedQuery: z
    .string()
    .default("")
    .describe(
      "Suchworte für eBay und Kleinanzeigen, höchstens drei bis vier. Leer " +
        "heißt: die erste Suchanfrage.",
    ),
  sources: sourcesSchema
    .prefault({})
    .describe("Wo außer bei Google Shopping gesucht wird."),
  quality: qualitySchema
    .prefault({})
    .describe("Wie Preis und Qualität gegeneinander abgewogen werden."),
  /**
   * `prefault`, not `default`: an absent value is run through the schema, so
   * the inner defaults apply. `default` would hand back whatever is written
   * here unparsed, and the two lists of defaults would drift.
   */
  matchRules: matchRulesSchema
    .prefault({})
    .describe("Feste Regeln für den Titel eines Angebots."),
});

export type ProductSpec = z.infer<typeof productSpecSchema>;
export type PriceThreshold = z.infer<typeof priceThresholdSchema>;
export type MatchRules = z.infer<typeof matchRulesSchema>;
export type QualityPriority = z.infer<typeof qualitySchema>["priority"];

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

/** The fields as every screen names them. */
const FIELD_LABELS: Record<keyof ProductSpec, string> = {
  type: "Gesucht wird",
  title: "Titel",
  notes: "Worauf es ankommt",
  category: "Produktart",
  requiredAttributes: "Maße und Merkmale",
  optionalAttributes: "Weitere Merkmale",
  brandAllowlist: "Marken",
  quantity: "Menge",
  condition: "Zustand",
  usedMaxPrice: "Gebraucht höchstens",
  priceThreshold: "Preisziel",
  searchQueries: "Suchanfragen",
  usedQuery: "Suchworte für Gebrauchtes",
  sources: "Quellen",
  quality: "Qualität",
  matchRules: "Suchregeln",
};

const GERMAN = { error: z.locales.de().localeError };

function toValidationError(
  error: z.ZodError,
  context: string,
): SpecValidationError {
  const fieldPaths = error.issues.map((issue) => issue.path.join("."));
  const detail = error.issues
    .map((issue) => {
      const field = String(issue.path[0] ?? "");
      const label = FIELD_LABELS[field as keyof ProductSpec] ?? field;
      return label === "" ? issue.message : `${label}: ${issue.message}`;
    })
    .join("; ");
  return new SpecValidationError(
    `${context}. ${detail}`,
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
  const parsed = productSpecSchema.safeParse(input, GERMAN);
  if (!parsed.success) {
    throw toValidationError(parsed.error, "So geht es noch nicht");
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
      "Die gespeicherte Spezifikation ist kein gültiges JSON",
      ["(root)"],
    );
  }

  const parsed = productSpecSchema.safeParse(raw, GERMAN);
  if (!parsed.success) {
    throw toValidationError(
      parsed.error,
      "Die gespeicherte Spezifikation ist ungültig",
    );
  }
  return parsed.data;
}

// ---------------------------------------------------------------------------
// Amendment
// ---------------------------------------------------------------------------

/**
 * What an amendment may change.
 *
 * `type` is absent on purpose. It selects which of the remaining fields carry
 * meaning, so changing it turns the product's accumulated price history into
 * the answer to a different question — closer to deleting the product than to
 * editing it.
 *
 * The two optional amounts accept `null` to mean *remove it*, which a plain
 * partial cannot express: an absent key means "leave alone".
 */
export type SpecPatch = Partial<
  Omit<ProductSpec, "type" | "priceThreshold" | "usedMaxPrice">
> & {
  priceThreshold?:
    | PriceThreshold
    | { scope: PriceThreshold["scope"]; amount: number; currency?: string }
    | null;
  usedMaxPrice?: number | null;
};

/**
 * Returns a copy of `spec` with the patch applied and the result validated.
 *
 * **Amendment, never reconstruction.** The tempting shortcut is to build a
 * fresh spec object from an editing surface's fields — which silently drops
 * `searchQueries`, `matchRules` and both attribute maps whenever that surface
 * does not show them. The result would still validate, because every one of
 * those fields has a default, and the product would keep running while quietly
 * matching different things. Nothing would report an error.
 *
 * That is why this takes the *parsed* specification rather than an arbitrary
 * object: a caller holding only what its form knows cannot reach this function
 * without first reading what it does not know.
 */
export function amendSpec(spec: ProductSpec, patch: SpecPatch): ProductSpec {
  const amended: Record<string, unknown> = { ...spec, ...patch };

  // Re-asserted after the spread rather than trusted to the patch type, so a
  // value arriving from an untyped boundary cannot change it either.
  amended.type = spec.type;

  for (const field of ["priceThreshold", "usedMaxPrice"] as const) {
    if (amended[field] == null) delete amended[field];
  }

  return validateSpec(amended);
}

/** What the rules read. The target says what is too cheap to be believed. */
const FILTER_INPUT = (spec: ProductSpec) => [
  spec.requiredAttributes,
  spec.brandAllowlist,
  spec.condition,
  spec.quantity,
  spec.usedMaxPrice,
  spec.priceThreshold,
  spec.quality.minRating,
  spec.matchRules,
];

/**
 * What the assistant is told about the product. Nothing the rules check without
 * it: teaching one a word would have everything read again.
 */
const ASSISTANT_INPUT = (spec: ProductSpec) => [
  spec.type,
  spec.title,
  spec.category,
  spec.notes,
  spec.requiredAttributes,
  spec.optionalAttributes,
];

/** Stands for everything a reading by the assistant rests on. */
export function assistantBasis(spec: ProductSpec): string {
  return JSON.stringify(ASSISTANT_INPUT(spec));
}

/** Whether offers already found have to be looked at again. */
export function verdictsMayChange(
  before: ProductSpec,
  after: ProductSpec,
): boolean {
  return (
    JSON.stringify(FILTER_INPUT(before)) !==
      JSON.stringify(FILTER_INPUT(after)) ||
    assistantBasis(before) !== assistantBasis(after)
  );
}

/** How many searches one run of this product takes. */
export function searchesPerRun({
  searchQueries,
  sources,
}: Pick<ProductSpec, "searchQueries" | "sources">): number {
  return countSearches(searchQueries.length, sources);
}

/**
 * What a used one may cost beside new ones.
 *
 * Where only used ones are wanted it means nothing: there is nothing new they
 * would have to be cheaper than, and what is too dear is said by the target.
 */
export function usedLimitOf({
  condition,
  usedMaxPrice,
}: Pick<ProductSpec, "condition" | "usedMaxPrice">): number | undefined {
  return condition === "any" ? usedMaxPrice : undefined;
}

/** What eBay and Kleinanzeigen are asked for. */
export function usedQueryOf(
  spec: Pick<ProductSpec, "usedQuery" | "searchQueries">,
): string {
  return spec.usedQuery.trim() || (spec.searchQueries[0] ?? "");
}

/**
 * Returns a copy of `spec` with one required token added to or removed from
 * `matchRules.mustInclude`.
 *
 * This is the path by which a review answer teaches the deterministic filter,
 * so the same case is decided without asking next time. Same amendment rule as
 * `amendSpec`, and for a sharper reason: the answer knows about a token in a
 * title and nothing else, so a spec rebuilt from what the answer knows would
 * lose every field the answer never saw — and still validate.
 *
 * Adding a token the spec already has is a no-op rather than a duplicate: the
 * filter would check it twice for the same result, and undo would then remove
 * only one of them.
 */
export function amendMatchRules(
  spec: ProductSpec,
  change: { add: string } | { remove: string },
): ProductSpec {
  const current = spec.matchRules.mustInclude;

  const mustInclude =
    "add" in change
      ? current.some((token) => token === change.add)
        ? current
        : [...current, change.add]
      : current.filter((token) => token !== change.remove);

  return amendSpec(spec, {
    matchRules: { ...spec.matchRules, mustInclude },
  });
}
