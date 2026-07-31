/**
 * The specification panel beside the definition chat.
 *
 * **The mockup imagines progressive slot-filling** — fields appearing one by
 * one as the conversation advances. The two-tool design does not work that
 * way: the model either asks one question or delivers a *complete*
 * specification, so there is no half-filled intermediate to render.
 *
 * Rather than fake it, the panel lists the fields that will be filled and
 * marks them open until a specification exists. That keeps the promise the
 * mockup was making — "you see what you are agreeing to before you agree" —
 * without inventing a progression the conversation does not have.
 */
import { formatAmount } from "@/lib/price/format";
import type { ProductSpec } from "@/lib/spec";

export interface SpecField {
  label: string;
  /** Null while still open — distinct from an empty value. */
  value: string | null;
}

const ATTRIBUTE_LABELS: Record<string, string> = {
  size: "Größe",
  season: "Saison",
  condition: "Zustand",
  load_index: "Lastindex",
  speed_rating: "Geschwindigkeitsindex",
};

function label(key: string): string {
  return ATTRIBUTE_LABELS[key] ?? key;
}

/** What the panel shows before anything is settled. */
export const OPEN_PANEL: SpecField[] = [
  { label: "Titel", value: null },
  { label: "Typ", value: null },
  { label: "Kategorie", value: null },
  { label: "Menge", value: null },
  { label: "Preisziel", value: null },
  { label: "Suchanfragen", value: null },
];

export function describeSpec(spec: ProductSpec): SpecField[] {
  const fields: SpecField[] = [
    { label: "Titel", value: spec.title },
    {
      label: "Typ",
      value: spec.type === "category" ? "Kategorie" : "Konkret",
    },
    { label: "Kategorie", value: spec.category },
  ];

  for (const [key, value] of Object.entries(spec.requiredAttributes)) {
    fields.push({ label: label(key), value });
  }

  if (spec.brandAllowlist.length > 0) {
    fields.push({ label: "Marken", value: spec.brandAllowlist.join(", ") });
  }

  fields.push({
    label: "Menge",
    value: spec.quantity === 1 ? "1 Stück" : `${spec.quantity} Stück`,
  });

  fields.push({
    label: "Preisziel",
    value:
      spec.priceThreshold === undefined
        ? "kein Ziel — wird verfolgt, meldet aber nicht"
        : // The unit is stated with the amount, never separately: for a
          // multi-quantity product the two differ by a factor of four.
          `${formatAmount(spec.priceThreshold.amount, spec.priceThreshold.currency)} ${
            spec.priceThreshold.scope === "total"
              ? `für alle ${spec.quantity}`
              : "pro Stück"
          }`,
  });

  fields.push({
    label: "Suchanfragen",
    value: spec.searchQueries.join(" · "),
  });

  if (spec.matchRules.mustInclude.length > 0) {
    fields.push({
      label: "Pflichtbegriffe",
      value: spec.matchRules.mustInclude.join(", "),
    });
  }

  return fields;
}

/** Suggestions for the empty state, from the UI specification. */
export const STARTING_SUGGESTIONS: readonly string[] = [
  "Winterreifen 205/55 R16, Continental oder Michelin, 4 Stück, höchstens 480 € für den Satz",
  "Sony WH-1000XM5 in schwarz, ab 279 € melden",
  "LEGO Technic 42158, nicht mehr als 180 €",
];

export const ONBOARDING_START_TOKEN = "winterreifen";

export interface DefinitionStart {
  initialDraft: string;
  /** Navigation prepares text. Only the existing submit action may send it. */
  submitsAutomatically: false;
}

/** Resolve one allowlisted route token; arbitrary query text is never echoed. */
export function resolveDefinitionStart(
  token: string | string[] | undefined,
): DefinitionStart {
  return {
    initialDraft:
      token === ONBOARDING_START_TOKEN ? (STARTING_SUGGESTIONS[0] ?? "") : "",
    submitsAutomatically: false,
  };
}
