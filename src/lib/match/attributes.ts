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

/**
 * Three outcomes, not two.
 *
 * `not-stated` is the common case — most titles say nothing about the season —
 * and collapsing it into `contradicted` would reject almost everything.
 * Absence of evidence is not contradiction.
 */
export type AttributeVerdict = "satisfied" | "contradicted" | "not-stated";

export type AttributeMatcher = (
  required: string,
  title: string,
) => AttributeVerdict;

// ---------------------------------------------------------------------------
// Condition
// ---------------------------------------------------------------------------

const USED_MARKERS =
  /(?<![\w])(gebraucht\w*|second[- ]hand|refurbished|generalüberholt|used)(?![\w])/i;

const NEW_MARKERS = /(?<![\w])(neuware|fabrikneu|brandneu|neu)(?![\w])/i;

/**
 * `null` when the title says nothing — absence of evidence, not evidence.
 *
 * Lives here rather than in the filter so the condition attribute and the
 * top-level condition rule share one implementation instead of drifting apart.
 */
export function detectCondition(title: string): "new" | "used" | null {
  if (USED_MARKERS.test(title)) return "used";
  if (NEW_MARKERS.test(title)) return "new";
  return null;
}

// ---------------------------------------------------------------------------
// Size
// ---------------------------------------------------------------------------

/** Tyre size as it appears in titles: 205/55 R16, 205/55R16, 225/45 ZR17. */
const SIZE_PATTERN = /(\d{3})\s*\/\s*(\d{2})\s*z?r\s*(\d{2})(?!\d)/gi;

function normalizeSize(value: string): string | null {
  const scoped = new RegExp(SIZE_PATTERN.source, SIZE_PATTERN.flags);
  const match = scoped.exec(value);
  return match === null ? null : `${match[1]}/${match[2]}r${match[3]}`;
}

function allSizesIn(title: string): string[] {
  const scoped = new RegExp(SIZE_PATTERN.source, SIZE_PATTERN.flags);
  return [...title.matchAll(scoped)].map((m) => `${m[1]}/${m[2]}r${m[3]}`);
}

const matchSize: AttributeMatcher = (required, title) => {
  const wanted = normalizeSize(required);
  // A required value we cannot parse is not a title problem — treat it as
  // unstated rather than rejecting every offer.
  if (wanted === null) return "not-stated";

  const found = allSizesIn(title);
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
  // Checked first: "Ganzjahresreifen" must not be read as winter or summer.
  all: /(?<![\w])(ganzjahres\w*|ganzjahr|allwetter\w*|all[- ]?season|quatrac|crossclimate|vector 4seasons)(?![\w])/i,
  winter:
    /(?<![\w])(winterreifen|winter|m\s*[+&]\s*s|alpin\w*|wintercontact|ultragrip|blizzak|snowcontact)(?![\w])/i,
  summer:
    /(?<![\w])(sommerreifen|sommer|premiumcontact|primacy|ecocontact|pilot sport)(?![\w])/i,
};

export function detectSeason(title: string): string | null {
  for (const [season, pattern] of Object.entries(SEASON_MARKERS)) {
    if (pattern.test(title)) return season;
  }
  return null;
}

const matchSeason: AttributeMatcher = (required, title) => {
  const wanted = required.trim().toLowerCase();
  const found = detectSeason(title);

  if (found === null) return "not-stated";
  return found === wanted ? "satisfied" : "contradicted";
};

// ---------------------------------------------------------------------------
// Condition as an attribute
// ---------------------------------------------------------------------------

const matchCondition: AttributeMatcher = (required, title) => {
  const wanted = required.trim().toLowerCase();
  if (wanted === "any") return "satisfied";

  const found = detectCondition(title);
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

const matchLoadIndex: AttributeMatcher = (required, title) => {
  const wanted = required.trim().replace(/\D/g, "");
  if (wanted === "") return "not-stated";

  const scoped = new RegExp(
    LOAD_INDEX_PATTERN.source,
    LOAD_INDEX_PATTERN.flags,
  );
  const found = [...title.matchAll(scoped)]
    .map((m) => m[1])
    .filter((v): v is string => v !== undefined);

  if (found.length === 0) return "not-stated";
  return found.includes(wanted) ? "satisfied" : "contradicted";
};

// ---------------------------------------------------------------------------
// Table
// ---------------------------------------------------------------------------

/**
 * Four keys, because four keys appear in practice. Speculative matchers for
 * keys nobody uses would be untested code that looks like coverage — adding an
 * entry later is a small, obvious change with an obvious test.
 */
export const ATTRIBUTE_MATCHERS: Record<string, AttributeMatcher> = {
  size: matchSize,
  season: matchSeason,
  condition: matchCondition,
  load_index: matchLoadIndex,
};

export const MATCHED_ATTRIBUTE_KEYS: readonly string[] =
  Object.keys(ATTRIBUTE_MATCHERS);

export function hasMatcher(key: string): boolean {
  return key in ATTRIBUTE_MATCHERS;
}

export function matchAttribute(
  key: string,
  required: string,
  title: string,
): AttributeVerdict | null {
  const matcher = ATTRIBUTE_MATCHERS[key];
  // null means "no matcher exists", which the caller must escalate. Distinct
  // from "not-stated", which means the title simply does not say.
  return matcher === undefined ? null : matcher(required, title);
}
