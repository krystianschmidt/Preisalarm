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

/** As it is typed: the key itself where nobody wrote a name for it. */
export function attributeName(key: string): string {
  return ATTRIBUTES.get(key) ?? key;
}

/** As it is read: „speicher“ is a noun, and „eSIM“ keeps its own capitals. */
export function attributeLabel(key: string): string {
  const name = attributeName(key);
  return /\p{Lu}/u.test(name)
    ? name
    : name.charAt(0).toUpperCase() + name.slice(1);
}

/** The value itself unless it is one of a closed set of English words. */
export function attributeValueLabel(key: string, value: string): string {
  return VALUES.get(key)?.get(value.trim().toLowerCase()) ?? value;
}

/** The entry that carries this name, as its key or as its label. */
function keyOf(names: ReadonlyMap<string, string>, text: string): string {
  const wanted = text.trim().toLowerCase();
  const entry = [...names].find(
    ([key, label]) => key === wanted || label.toLowerCase() === wanted,
  );
  return entry?.[0] ?? text.trim();
}

/** The key somebody means who writes „Größe“. Any other name stays as it is. */
export function attributeKeyOf(name: string): string {
  return keyOf(ATTRIBUTES, name);
}

/** The value somebody means who writes „Winter“. */
export function attributeValueOf(key: string, text: string): string {
  return keyOf(VALUES.get(key) ?? new Map(), text);
}

export function conditionLabel(condition: ProductSpec["condition"]): string {
  return CONDITIONS[condition];
}
