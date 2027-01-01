/**
 * Amounts with a unit, in a title and in what is asked for: `60 cm`, `256GB`,
 * `55 Zoll`, `2000 W`.
 *
 * Whoever wants a fridge 60 cm wide does not want one of 50, and a title that
 * says so says it in one of a few spellings. Everything is brought to the
 * smallest unit of its kind, so `0,6 m` and `600 mm` are the same width.
 */

interface Unit {
  kind: string;
  factor: number;
}

const UNITS = new Map<string, Unit>(
  Object.entries({
    mm: ["length", 1],
    cm: ["length", 10],
    m: ["length", 1000],
    zoll: ["length", 25.4],
    inch: ["length", 25.4],
    '"': ["length", 25.4],
    "″": ["length", 25.4],
    mb: ["storage", 1],
    gb: ["storage", 1000],
    tb: ["storage", 1_000_000],
    w: ["power", 1],
    watt: ["power", 1],
    kw: ["power", 1000],
    wh: ["energy", 1],
    kwh: ["energy", 1000],
    mah: ["charge", 1],
    ah: ["charge", 1000],
    v: ["voltage", 1],
    volt: ["voltage", 1],
    ml: ["volume", 1],
    l: ["volume", 1000],
    liter: ["volume", 1000],
    g: ["weight", 1],
    kg: ["weight", 1000],
    hz: ["frequency", 1],
    // How fast a chip is says nothing about a picture of 144 Hz.
    mhz: ["clock", 1],
    ghz: ["clock", 1000],
    mp: ["resolution", 1],
    megapixel: ["resolution", 1],
  } satisfies Record<string, [string, number]>).map(
    ([name, [kind, factor]]) => [name, { kind, factor }] as const,
  ),
);

/** Whether a word is a unit: `cm`, `L`, `Watt`. */
export const isUnit = (word: string): boolean => UNITS.has(word.toLowerCase());

/**
 * The number, any others joined to it by `x`, and the unit behind the last.
 *
 * `60 x 60 x 85 cm` states three lengths. A word right behind says which one is
 * meant.
 */
const MEASURE = new RegExp(
  String.raw`(?<![\p{L}\d.,/])(\d{1,5}(?:[.,]\d{1,3})?(?:\s*[x×]\s*\d{1,5}(?:[.,]\d{1,3})?)*)\s?(${[
    ...UNITS.keys(),
  ]
    .sort((a, b) => b.length - a.length)
    .join("|")})(?![\p{L}\d])(?:\s+(\p{L}+))?`,
  "giu",
);

export interface Measure {
  kind: string;
  /** In the smallest unit of its kind. */
  amount: number;
  /** `breit`, `hoch`, … where the title says it. */
  direction: "width" | "height" | "depth" | null;
}

const DIRECTIONS: [RegExp, NonNullable<Measure["direction"]>][] = [
  [/breit/i, "width"],
  [/hoch|höhe/i, "height"],
  [/tief|lang|länge/i, "depth"],
];

/** Which way a word points: `Breite`, `hoch`, `Tiefe`. */
export function directionOf(word: string): Measure["direction"] {
  return DIRECTIONS.find(([pattern]) => pattern.test(word))?.[1] ?? null;
}

export function measuresIn(text: string): Measure[] {
  return [...text.matchAll(MEASURE)].flatMap(([, numbers, name, behind]) => {
    const unit = UNITS.get((name ?? "").toLowerCase());
    if (unit === undefined || numbers === undefined) return [];
    return numbers.split(/[x×]/i).map((number) => ({
      kind: unit.kind,
      amount: Number(number.trim().replace(",", ".")) * unit.factor,
      direction: directionOf(behind ?? ""),
    }));
  });
}

/** `59,6 cm` is a width of 60, and a terabyte has 1000 or 1024 of its parts. */
const TOLERANCE = 0.025;

export function isSameAmount(a: number, b: number): boolean {
  return Math.abs(a - b) <= Math.max(a, b) * TOLERANCE;
}

/** What a required value states, or null when it is not one single amount. */
export function readMeasure(value: string): Measure | null {
  const trimmed = value.trim();
  const [measure, ...others] = measuresIn(trimmed);
  return measure !== undefined &&
    others.length === 0 &&
    /^\d[\d.,]*\s?\S+(\s\p{L}+)?$/u.test(trimmed)
    ? measure
    : null;
}
