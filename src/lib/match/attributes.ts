/**
 * Matching a required attribute against an offer title.
 *
 * An attribute value is not generally a substring of a title. `season:
 * "winter"` appears as `Winterreifen`, `M+S` or `Alpin`; `size: "205/55 R16"`
 * appears with or without the space before the rim diameter. So each key gets
 * its own matcher rather than a shared substring check — a shared one would be
 * right often enough to be trusted and wrong often enough to matter.
 *
 * A key with no matcher here does NOT quietly pass. The filter escalates it,
 * which is the whole point: a stored requirement that changes nothing is
 * exactly the defect this module exists to remove.
 */
import type { RawOffer } from "@/lib/search/offer";
import type { ProductSpec } from "@/lib/spec";

import { directionOf, isSameAmount, measuresIn, readMeasure } from "./measures";

/**
 * Three outcomes, not two.
 *
 * `not-stated` is the common case — most titles say nothing about the season —
 * and collapsing it into `contradicted` would reject almost everything.
 * Absence of evidence is not contradiction.
 */
export type AttributeVerdict = "satisfied" | "contradicted" | "not-stated";

/** What an offer says about itself: its title, and one mark by the provider. */
export type OfferStatement = Pick<RawOffer, "rawTitle" | "secondHand">;

export type AttributeMatcher = (
  required: string,
  offer: OfferStatement,
) => AttributeVerdict;

// ---------------------------------------------------------------------------
// Condition
// ---------------------------------------------------------------------------

/**
 * Whatever is not sold as new: used, returned, on display, reworked. These are
 * the cheap offers, so one that passes as new is the one that gets announced.
 *
 * „Wie neu“ is one of them; `Used-Look` is a style and is not.
 */
const USED_MARKERS = new RegExp(
  String.raw`(?<!\p{L})(?:${[
    String.raw`gebraucht\p{L}*`,
    String.raw`second[- ]?hand`,
    String.raw`used(?![- ]?(?:look|optik|wash|effe[ck]t))`,
    String.raw`refurb\p{L}*`,
    "renewed",
    String.raw`(?:general|wieder)?(?:über|ueber)holt\p{L}*`,
    String.raw`(?:wieder)?aufbereitet\p{L}*`,
    String.raw`runderneuert\p{L}*`,
    String.raw`neuwertig\p{L}*`,
    "(?:wie|fast|nahezu|quasi)[- ]neu",
    "[bc][- ]?ware",
    String.raw`(?:kunden)?(?:rückläufer|retour\p{L}*)`,
    String.raw`(?:vorführ|ausstellungs)(?:er|gerät|modell|stück|ware)`,
    "defekt",
  ].join("|")})(?!\p{L})`,
  "iu",
);

const NEW_MARKERS = /(?<!\p{L})(neuware|fabrikneu|brandneu|neu)(?!\p{L})/iu;

/** A tread depth: `8 mm`, `6-6,5mm`. Not the `57,1mm` of a hub. */
const TREAD_DEPTH = /(?<![\d.,])\d(?:[.,]\d{1,2})?\s?mm(?!\p{L})/iu;

/**
 * Whether the title says how much tread a tyre has left. Nobody measures a new
 * one, and for a used one this is often the only hint.
 *
 * Asked only where the title names a tyre in full: the size alone also stands
 * on snow chains, and those have links of 9 mm.
 */
function statesTreadDepth(title: string): boolean {
  return (
    TREAD_DEPTH.test(title) &&
    sizesIn(title).length > 0 &&
    loadIndicesIn(title).length > 0
  );
}

/** `null` when the title says nothing — absence of evidence, not evidence. */
export function detectCondition(title: string): "new" | "used" | null {
  // First, because „wie neu“ contains the other list's word.
  if (USED_MARKERS.test(title)) return "used";
  if (NEW_MARKERS.test(title)) return "new";
  return statesTreadDepth(title) ? "used" : null;
}

/**
 * The provider's mark outranks the title: it is only ever set for second-hand
 * goods, and a title rarely mentions the condition at all. It is not always set
 * for them either, so its absence proves nothing.
 *
 * Lives here rather than in the filter so the condition attribute and the
 * top-level condition rule share one implementation instead of drifting apart.
 */
export function conditionOf({
  rawTitle,
  secondHand,
}: {
  /** Both null where a measurement is older than the column. */
  rawTitle: string | null;
  secondHand: boolean | null;
}): "new" | "used" | null {
  return secondHand === true ? "used" : detectCondition(rawTitle ?? "");
}

// ---------------------------------------------------------------------------
// Size
// ---------------------------------------------------------------------------

/**
 * Tyre size as it appears in titles: 205/55 R16, 205/55R16, 225/45 ZR17, but
 * also 205/55-16 and 205 55 16. Widths end in 5, aspect ratios in 0 or 5, and
 * rims go up to 24 inches, which keeps other numbers from being read as one.
 */
const SIZE_PATTERN =
  /(?<!\d)([1-3]\d5)\s*[/ -]\s*([2-9][05])\s*(?:[/-]\s*)?(?:z?r\s*)?(1\d|2[0-4])(?!\d)/gi;

function sizesIn(text: string): string[] {
  return [...text.matchAll(SIZE_PATTERN)].map(
    ([, width, aspect, rim]) => `${width}/${aspect}r${rim}`,
  );
}

const matchSize: AttributeMatcher = (required, { rawTitle }) => {
  const [wanted] = sizesIn(required);
  // A required value we cannot parse is not a title problem — treat it as
  // unstated rather than rejecting every offer.
  if (wanted === undefined) return "not-stated";

  const found = sizesIn(rawTitle);
  if (found.length === 0) return "not-stated";
  return found.includes(wanted) ? "satisfied" : "contradicted";
};

// ---------------------------------------------------------------------------
// Season
// ---------------------------------------------------------------------------

/**
 * Brand-specific tyre lines carry the season without naming it. The list is
 * necessarily incomplete — an unrecognised winter line yields `not-stated`,
 * so the failure mode is a missed rejection rather than a wrong one.
 */
const SEASON_MARKERS: Record<string, RegExp> = {
  // Checked first: an all-season tyre carries the winter mark M+S as well.
  all: /(?<!\w)(ganzjahr\w*|allwetter\w*|all[- ]?season\w*|4[- ]?seasons?|quatrac\w*|quadraxer\w*|crossclimate\w*)(?!\w)/i,
  winter:
    /(?<!\w)(\w*winter\w*|m\s*[+&]\s*s|alpin\w*|ultra ?grip|blizzak|snow\w*)(?!\w)/i,
  summer:
    /(?<!\w)(sommer\w*|(?:conti)?(?:premium|eco|sport|ultra)contact|primacy|pilot sport)(?!\w)/i,
};

export function detectSeason(title: string): string | null {
  for (const [season, pattern] of Object.entries(SEASON_MARKERS)) {
    if (pattern.test(title)) return season;
  }
  return null;
}

const matchSeason: AttributeMatcher = (required, { rawTitle }) => {
  const wanted = required.trim().toLowerCase();
  const found = detectSeason(rawTitle);

  if (found === null) return "not-stated";
  return found === wanted ? "satisfied" : "contradicted";
};

// ---------------------------------------------------------------------------
// Condition as an attribute
// ---------------------------------------------------------------------------

const matchCondition: AttributeMatcher = (required, offer) => {
  const wanted = required.trim().toLowerCase();
  if (wanted === "any") return "satisfied";

  const found = conditionOf(offer);
  if (found === null) return "not-stated";
  return found === wanted ? "satisfied" : "contradicted";
};

// ---------------------------------------------------------------------------
// Load index
// ---------------------------------------------------------------------------

/**
 * Load index plus speed symbol, e.g. `91H`, `94 V`, `98Y`. The speed symbol is
 * required by the pattern so an ordinary number in the title is not mistaken
 * for a load index.
 */
const LOAD_INDEX_PATTERN = /(?<![\d/])(\d{2,3})\s?([hvtwyqrs])(?![a-z0-9])/gi;

function loadIndicesIn(title: string): (string | undefined)[] {
  // Without the size, whose „55 R 16“ reads like an index with its symbol.
  return [...title.replace(SIZE_PATTERN, " ").matchAll(LOAD_INDEX_PATTERN)].map(
    ([, index]) => index,
  );
}

const matchLoadIndex: AttributeMatcher = (required, { rawTitle }) => {
  const wanted = required.trim().replace(/\D/g, "");
  if (wanted === "") return "not-stated";

  const found = loadIndicesIn(rawTitle);
  if (found.length === 0) return "not-stated";
  return found.includes(wanted) ? "satisfied" : "contradicted";
};

// ---------------------------------------------------------------------------
// Table
// ---------------------------------------------------------------------------

interface CheckableAttribute {
  match: AttributeMatcher;
  /**
   * Whether `match` can work with this value. One it cannot read compares
   * equal to nothing or contradicts nothing — a requirement without effect, or
   * one no offer can meet.
   */
  reads: (value: string) => boolean;
  /**
   * Whether a fitting offer says so in its title. Where it does, silence is a
   * doubt: a listing without a size usually stands for all of them, at the
   * price of the cheapest. The season is often left to the model name, and the
   * condition is stated only when it is not new.
   */
  expected: boolean;
  /** The readable values, for whoever writes them as they are stored. */
  accepts: string;
  /** The same as the form shows them, where that differs. */
  inWords?: string;
}

function oneOf(...values: string[]): CheckableAttribute["reads"] {
  return (value) => values.includes(value.trim().toLowerCase());
}

/** The keys that need a reading of their own. */
const CHECKABLE_ATTRIBUTES = new Map<string, CheckableAttribute>([
  [
    "size",
    {
      match: matchSize,
      reads: (value) => sizesIn(value).length > 0,
      expected: true,
      accepts: "Reifengröße wie 205/55 R16",
    },
  ],
  [
    "season",
    {
      match: matchSeason,
      reads: oneOf(...Object.keys(SEASON_MARKERS)),
      expected: false,
      accepts: "summer, winter oder all (Ganzjahr)",
      inWords: "Sommer, Winter oder Ganzjahr",
    },
  ],
  [
    "condition",
    {
      match: matchCondition,
      reads: oneOf("new", "used", "any"),
      expected: false,
      accepts: "new, used oder any (egal)",
      inWords: "Neu, Gebraucht oder Egal",
    },
  ],
  [
    "load_index",
    {
      match: matchLoadIndex,
      reads: (value) => /^\d{2,3}\s?[a-z]?$/i.test(value.trim()),
      expected: true,
      accepts: "Tragfähigkeitsindex wie 91 oder 91H",
    },
  ],
]);

/**
 * An amount with a unit, under whatever name: `breite: 60 cm`.
 *
 * Another amount of the same kind contradicts it, unless the title says that it
 * runs the other way: 85 cm high says nothing about the width.
 */
function measured(key: string): CheckableAttribute {
  return {
    match: (required, { rawTitle }) => {
      const wanted = readMeasure(required);
      if (wanted === null) return "not-stated";
      const direction = directionOf(`${key} ${required}`);

      const found = measuresIn(rawTitle).filter(
        (measure) =>
          measure.kind === wanted.kind &&
          (measure.direction === null ||
            direction === null ||
            measure.direction === direction),
      );
      if (found.length === 0) return "not-stated";
      return found.some(({ amount }) => isSameAmount(amount, wanted.amount))
        ? "satisfied"
        : "contradicted";
    },
    reads: (value) => readMeasure(value) !== null,
    expected: true,
    accepts: "Zahl mit Einheit wie 60 cm, 256 GB oder 2000 W",
  };
}

/** What can check this value under this key, or undefined. */
function checkerFor(
  key: string,
  value: string,
): CheckableAttribute | undefined {
  const own = CHECKABLE_ATTRIBUTES.get(key);
  if (own?.reads(value)) return own;
  return readMeasure(value) === null ? own : measured(key);
}

export const MATCHED_ATTRIBUTE_KEYS: readonly string[] = [
  ...CHECKABLE_ATTRIBUTES.keys(),
];

/**
 * The required attributes the filter can say nothing about.
 *
 * An attribute without a matcher is settled all the same once its value is a
 * required term: the title is then searched for exactly that. It is how an
 * answer in the review queue stops the question it was given to.
 */
export function uncheckableAttributes(
  spec: Pick<ProductSpec, "requiredAttributes" | "matchRules">,
): [key: string, required: string][] {
  return Object.entries(spec.requiredAttributes).filter(
    ([key, required]) =>
      checkerFor(key, required) === undefined &&
      !spec.matchRules.mustInclude.includes(required),
  );
}

/** The required attributes the title should name and does not. */
export function unstatedAttributes(
  spec: Pick<ProductSpec, "requiredAttributes">,
  offer: OfferStatement,
): [key: string, required: string][] {
  return Object.entries(spec.requiredAttributes).filter(([key, required]) => {
    const attribute = checkerFor(key, required);
    return (
      attribute?.expected === true &&
      // A requirement nobody can read is not left out by the title.
      attribute.reads(required) &&
      attribute.match(required, offer) === "not-stated"
    );
  });
}

/** Whether requiring `value` for `key` would have an effect. */
export function canCheck(key: string, value: string): boolean {
  return checkerFor(key, value)?.reads(value) ?? false;
}

/** The values a key with a reading of its own understands, as stored. */
export function acceptedValues(key: string): string | null {
  return CHECKABLE_ATTRIBUTES.get(key)?.accepts ?? null;
}

/** The same for a person. */
export function acceptedWords(key: string): string | null {
  return CHECKABLE_ATTRIBUTES.get(key)?.inWords ?? acceptedValues(key);
}

/** What any other key can be checked with. */
export const MEASURED_VALUES = measured("").accepts;

export function matchAttribute(
  key: string,
  required: string,
  offer: OfferStatement,
): AttributeVerdict | null {
  // null means "no matcher exists", which the caller must escalate. Distinct
  // from "not-stated", which means the title simply does not say.
  return checkerFor(key, required)?.match(required, offer) ?? null;
}
