/**
 * A specification's keys and values in German, the same on every screen.
 *
 * Attribute keys are free text — optional ones may be called anything — so
 * these are maps and not objects: looked up in an object, a merchant's
 * „constructor“ would come back as a function.
 */
import type { ProductSpec } from "@/lib/spec";

const ATTRIBUTES = new Map([
  ["size", "Größe"],
  ["season", "Saison"],
  ["condition", "Zustand"],
  ["load_index", "Lastindex"],
  ["speed_rating", "Geschwindigkeitsindex"],
]);

const CONDITIONS: Record<ProductSpec["condition"], string> = {
  new: "Neu",
  used: "Gebraucht",
  any: "Egal",
};

const VALUES = new Map([
  [
    "season",
    new Map([
      ["summer", "Sommer"],
      ["winter", "Winter"],
      ["all", "Ganzjahr"],
    ]),
  ],
  ["condition", new Map(Object.entries(CONDITIONS))],
]);

/** The key itself where nobody wrote a name for it. */
export function attributeLabel(key: string): string {
  return ATTRIBUTES.get(key) ?? key;
}

/** The value itself unless it is one of a closed set of English words. */
export function attributeValueLabel(key: string, value: string): string {
  return VALUES.get(key)?.get(value.trim().toLowerCase()) ?? value;
}

export function conditionLabel(condition: ProductSpec["condition"]): string {
  return CONDITIONS[condition];
}
