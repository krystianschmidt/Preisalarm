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
        "Leerzeichen und Großschreibung spielen keine Rolle; eine zweite " +
        "Schreibweise wäre ein zweiter Pflichtbegriff.",
    ),
  mustMatchBrand: z
    .boolean()
    .default(false)
    .describe(
      "true, wenn nur die Marken aus brandAllowlist zählen sollen. Sonst " +
        "wird die Marke nicht geprüft.",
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
  type: "Typ",
  title: "Titel",
  category: "Kategorie",
  requiredAttributes: "Pflichtmerkmale",
  optionalAttributes: "Weitere Merkmale",
  brandAllowlist: "Marken",
  quantity: "Menge",
  condition: "Zustand",
  priceThreshold: "Preisziel",
  searchQueries: "Suchanfragen",
  matchRules: "Titelregeln",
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
  const parsed = productSpecSchema.safeParse(input, GERMAN);
  if (!parsed.success) {
    throw toValidationError(
      parsed.error,
      "Die Spezifikation ist unvollständig oder widersprüchlich",
    );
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
 * `priceThreshold` accepts `null` to mean *remove it*, which a plain partial
 * cannot express: an absent key means "leave alone" and there would otherwise
 * be no way to say "there is no target any more".
 */
export type SpecPatch = Partial<
  Omit<ProductSpec, "type" | "priceThreshold">
> & {
  priceThreshold?:
    | PriceThreshold
    | { scope: PriceThreshold["scope"]; amount: number; currency?: string }
    | null;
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
  const { priceThreshold, ...rest } = patch;

  const amended: Record<string, unknown> = { ...spec, ...rest };

  // Re-asserted after the spread rather than trusted to the patch type, so a
  // value arriving from an untyped boundary cannot change it either.
  amended.type = spec.type;

  if ("priceThreshold" in patch) {
    if (priceThreshold == null) delete amended.priceThreshold;
    else amended.priceThreshold = priceThreshold;
  }

  return validateSpec(amended);
}

/**
 * The specification fields the deterministic filter reads.
 *
 * This decides whether a change invalidates a product's recorded match
 * decisions, so it has to track `classifyOffer`'s actual inputs. It
 * deliberately excludes `title` and `category`, which are labels, and
 * `searchQueries`, which change what is *found* rather than how a found offer
 * is judged. `optionalAttributes` is excluded because nothing checks it.
 *
 * It lives here rather than beside the mutation so the editing surface can
 * warn against the same list the server decides by. Over-warning costs a
 * sentence; under-warning is the silent failure the invalidation exists to
 * prevent, so a field belongs in here when in doubt.
 */
export const FILTER_VISIBLE_FIELDS = [
  "requiredAttributes",
  "brandAllowlist",
  "condition",
  "quantity",
  "matchRules",
] as const satisfies readonly (keyof ProductSpec)[];

/** Whether an amendment changed anything the filter would notice. */
export function filterInputChanged(
  before: ProductSpec,
  after: ProductSpec,
): boolean {
  return FILTER_VISIBLE_FIELDS.some(
    (field) => JSON.stringify(before[field]) !== JSON.stringify(after[field]),
  );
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
