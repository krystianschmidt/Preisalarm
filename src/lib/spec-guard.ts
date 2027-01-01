/**
 * The checks a specification must pass before it is stored, whatever wrote it.
 *
 * These used to live beside the definition chat, because the chat was the only
 * thing producing specifications. It is not any more — a specification can now
 * be edited by hand — and none of the rules below has anything to do with
 * where the input came from.
 *
 * First it must pass `validateSpec`, the validator the worker reads through.
 * Anything that satisfies a form or a JSON Schema and fails Zod gets stored
 * and is then unreadable: listed on every screen, processed by nothing.
 *
 * Then it must do what it says. Most rules here refuse a constraint that would
 * be stored and shown and have no effect, or one that no offer can meet. Both
 * look fine on every screen. A model can produce one; so can a person.
 *
 * Nothing is repaired. Filling in a default for a field that arrived wrong
 * produces a product the user never agreed to.
 *
 * Only what is about to be **written** is checked. A product stored before a
 * rule existed stays readable and keeps running.
 *
 * One implementation, deliberately. Two copies of the attribute-key rule drift
 * the moment a matcher is added, and the stale copy's failure is a product that
 * can never be reviewed.
 */
import {
  acceptedValues,
  acceptedWords,
  canCheck,
  MATCHED_ATTRIBUTE_KEYS,
  MEASURED_VALUES,
  uncheckableAttributes,
} from "@/lib/match/attributes";
import { containsTerm, hasRequired, isBlank } from "@/lib/match/terms";
import {
  validateSpec,
  SpecValidationError,
  type ProductSpec,
} from "@/lib/spec";
import { refuse, type Refusal } from "@/lib/refusal";
import { attributeLabel } from "@/lib/spec-labels";

/**
 * A safety net, not a frequency policy — `WORKER_SCHEDULE` is that lever. Each
 * query is a metered search spent on every run, forever: one product at five
 * daily queries is already 150 of the 250 searches a free month allows.
 */
export const MAX_SEARCH_QUERIES = 5;

export type GuardResult = { ok: true; spec: ProductSpec } | Refusal;

/** Every rule, in the order they are reported. The first refusal wins. */
const RULES: readonly ((spec: ProductSpec) => Refusal | null)[] = [
  checkAttributeKeys,
  checkAttributeValues,
  checkCondition,
  checkBlankEntries,
  checkBrandRule,
  findSelfContradiction,
  checkUsedLimit,
  checkSearchQueries,
  checkCurrency,
];

/**
 * A key without a matcher escalates *every* offer for that product to
 * `uncertain` — by design, because the alternative is deciding silently. A
 * product with `farbe` as a required attribute therefore turns every offer
 * into a review question, and no answer to any of them helps, because what
 * cannot be checked is the specification itself.
 */
function checkAttributeKeys(spec: ProductSpec): Refusal | null {
  const unknown = uncheckableAttributes(spec).map(([key]) => key);
  if (unknown.length === 0) return null;

  const checkable = MATCHED_ATTRIBUTE_KEYS.map(attributeLabel);

  // Named, because a product that quietly cannot match is indistinguishable
  // from one for which nothing is on sale.
  return refuse(
    `Das Merkmal „${unknown[0]}“ kann nicht automatisch geprüft ` +
      `werden. Prüfbar sind: ${checkable.join(", ")} und jede ` +
      `${MEASURED_VALUES}. Alles andere gehört unter „Muss im Titel stehen“ ` +
      `oder „Worauf es ankommt“.`,
    ...unknown.map((key) => `requiredAttributes.${key}`),
  );
}

/** `size: „XL“` has a matcher and still rules out nothing. */
function checkAttributeValues(spec: ProductSpec): Refusal | null {
  const unreadable = Object.entries(spec.requiredAttributes).find(
    ([key, value]) => acceptedValues(key) !== null && !canCheck(key, value),
  );
  if (unreadable === undefined) return null;

  const [key, value] = unreadable;
  return refuse(
    `Das Merkmal „${attributeLabel(key)}“ kann mit dem Wert ` +
      `„${value}“ nicht geprüft werden. Möglich ist: ${acceptedWords(key)}. ` +
      `Alles andere gehört unter „Muss im Titel stehen“.`,
    `requiredAttributes.${key}`,
  );
}

/**
 * The condition can be stated twice, and the field has a default. „used“ as an
 * attribute beside the default „new“ turns away every used offer and every new
 * one.
 */
function checkCondition(spec: ProductSpec): Refusal | null {
  const attribute = spec.requiredAttributes["condition"];
  if (
    attribute === undefined ||
    attribute.trim().toLowerCase() === spec.condition
  ) {
    return null;
  }
  return refuse(
    "Der Zustand steht zweimal da und widerspricht sich. " +
      "Das Merkmal „Zustand“ kann entfallen.",
    "requiredAttributes.condition",
    "condition",
  );
}

/** An entry without a word or a number rules nothing out and finds nothing. */
function checkBlankEntries(spec: ProductSpec): Refusal | null {
  const lists: [string, string, readonly string[]][] = [
    ["Marken", "brandAllowlist", spec.brandAllowlist],
    [
      "Muss im Titel stehen",
      "matchRules.mustInclude",
      spec.matchRules.mustInclude,
    ],
    [
      "Eins davon im Titel",
      "matchRules.mustIncludeAny",
      spec.matchRules.mustIncludeAny,
    ],
    [
      "Darf nicht im Titel stehen",
      "matchRules.mustExclude",
      spec.matchRules.mustExclude,
    ],
    [
      "Nicht bei",
      "matchRules.excludeMerchants",
      spec.matchRules.excludeMerchants,
    ],
    ["Suchanfragen", "searchQueries", spec.searchQueries],
  ];
  const blank = lists.find(([, , entries]) => entries.some(isBlank));
  return blank === undefined
    ? null
    : refuse(
        `${blank[0]}: Ein Eintrag enthält weder ein Wort noch eine Zahl.`,
        blank[1],
      );
}

function checkBrandRule(spec: ProductSpec): Refusal | null {
  return spec.matchRules.mustMatchBrand && spec.brandAllowlist.length === 0
    ? refuse(
        "Es sollen nur bestimmte Marken zählen, aber es ist keine angegeben.",
        "brandAllowlist",
        "matchRules.mustMatchBrand",
      )
    : null;
}

/**
 * A rule that turns away what the product's own queries look for.
 *
 * „Rad“ required and „Fahrradkorb“ searched: a word below four letters is not
 * recognised in the middle of another, so every basket is rejected. Nothing on
 * any screen looks wrong.
 */
export function findSelfContradiction(spec: ProductSpec): Refusal | null {
  const { mustInclude, mustIncludeAny, mustExclude } = spec.matchRules;
  const named = [spec.title, ...spec.searchQueries];

  const buried = (term: string) =>
    !named.some((text) => hasRequired(text, term, named)) &&
    named.find((text) => text.toLowerCase().includes(term.toLowerCase()));

  const required = [
    ...mustInclude,
    // One of these is enough, so all of them have to be hidden.
    ...(mustIncludeAny.every((term) => buried(term)) ? mustIncludeAny : []),
  ];
  for (const term of required) {
    const text = buried(term);
    if (!text) continue;
    const word =
      text
        .split(/\s+/)
        .find((part) => part.toLowerCase().includes(term.toLowerCase())) ??
      text;
    return refuse(
      `„${term}“ wird in „${word}“ nicht erkannt. Nimm das ganze Wort, ` +
        `sonst fällt fast alles weg.`,
      "matchRules.mustInclude",
    );
  }

  const excluded = mustExclude.find(
    (term) =>
      mustInclude.some((other) => containsTerm(other, term)) ||
      named.every((text) => containsTerm(text, term)),
  );
  return excluded === undefined
    ? null
    : refuse(
        `„${excluded}“ ist ausgeschlossen und wird zugleich gesucht.`,
        "matchRules.mustExclude",
      );
}

/** A limit for used goods while none are wanted has no effect. */
function checkUsedLimit(spec: ProductSpec): Refusal | null {
  return spec.usedMaxPrice !== undefined && spec.condition === "new"
    ? refuse(
        "Es gibt einen Höchstpreis für Gebrauchtes, aber gesucht wird nur Neues.",
        "usedMaxPrice",
        "condition",
      )
    : null;
}

function checkSearchQueries(spec: ProductSpec): Refusal | null {
  const { length } = spec.searchQueries;
  if (length > MAX_SEARCH_QUERIES) {
    return refuse(
      `${length} Suchanfragen sind zu viele — höchstens ` +
        `${MAX_SEARCH_QUERIES}. Jede kostet bei jedem Suchlauf eine Suche.`,
      "searchQueries",
    );
  }

  // `productSpecSchema` already requires at least one, but this is the one
  // place a whole specification is checked, and the consequence — a product
  // that is never searched while looking active — is worth its own line.
  return length === 0
    ? refuse("Ohne Suchanfrage würde das Produkt nie gesucht.", "searchQueries")
    : null;
}

/** Prices are compared and formatted by this code; „€“ is neither. */
function checkCurrency(spec: ProductSpec): Refusal | null {
  const currency = spec.priceThreshold?.currency;
  return currency === undefined || /^[A-Z]{3}$/.test(currency)
    ? null
    : refuse(
        `„${currency}“ ist kein Währungscode. Gemeint ist zum Beispiel EUR.`,
        "priceThreshold.currency",
      );
}

/**
 * Checks an already-valid specification against the rules above.
 *
 * Split from `guardSpecInput` so a caller holding a parsed specification — an
 * amendment, which starts from one — does not have to round-trip through
 * `unknown` to be checked.
 */
export function guardSpec(spec: ProductSpec): GuardResult {
  for (const rule of RULES) {
    const refusal = rule(spec);
    if (refusal !== null) return refusal;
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
    return error instanceof SpecValidationError
      ? refuse(error.message, ...error.fieldPaths)
      : refuse(error instanceof Error ? error.message : String(error));
  }

  return guardSpec(spec);
}

/**
 * The checkable attributes with the values they understand, one per entry, for
 * the system prompt.
 *
 * Derived, never written out by hand, like the form's: a matcher added to the
 * table has to reach both without a second edit, or the model keeps avoiding a
 * key that would now work and the form keeps not offering it.
 */
export function describeCheckableAttributes(): string[] {
  return [
    ...MATCHED_ATTRIBUTE_KEYS.map((key) => `${key}: ${acceptedValues(key)}`),
    `jeder andere Name, etwa breite oder speicher: ${MEASURED_VALUES}`,
  ];
}

/** The same as the form takes them. It asks for the condition by itself. */
export function describeAttributesInWords(): string[] {
  return [
    `Jeder Name, etwa Breite oder Speicher: ${MEASURED_VALUES}`,
    ...MATCHED_ATTRIBUTE_KEYS.filter((key) => key !== "condition").map(
      (key) => `${attributeLabel(key)}: ${acceptedWords(key)}`,
    ),
  ];
}
