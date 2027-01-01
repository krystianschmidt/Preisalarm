/**
 * Whether a merchant's title names a term or a brand.
 *
 * Titles are typed by hand and by machines, so one thing is written many ways:
 * `WH-1000XM5` as `WH1000 XM5`, `warmweiß` as `WARM-WEISS`. A search for the
 * bare characters misses those, and it finds what is not there: `LG` in
 * `Felge`, `Dell` in `Modell`, `8 GB` in `128GB`.
 *
 * So title and term are cut into words and numbers, and the term has to begin
 * and end where one of them does. What stands between the pieces is ignored.
 */

/** A few thousand titles, which are a few megabytes. */
const MOST_REMEMBERED = 5000;

/**
 * Every rule asks about the same title, and after an answer the prices of
 * months are judged again. Nearly all of that time went into cutting up the
 * same words.
 *
 * With too many of them all are forgotten, and worked out again when asked for.
 */
function remembering<Result>(
  work: (text: string) => Result,
): (text: string) => Result {
  const known = new Map<string, Result>();
  return (text) => {
    const before = known.get(text);
    if (before !== undefined) return before;
    if (known.size >= MOST_REMEMBERED) known.clear();
    const result = work(text);
    known.set(text, result);
    return result;
  };
}

const SPELLED_OUT = new Map([
  ["Ä", "AE"],
  ["Ö", "OE"],
  ["Ü", "UE"],
]);

/** Words and numbers, with the usual spelling variants made equal. */
const piecesOf = remembering((text): readonly string[] => {
  const folded = text
    .normalize("NFC")
    // `ContinentalWinter Contact`: merchants join fields without a space, and
    // only the capital still tells where.
    .replace(/(?<=\p{Ll})(?=\p{Lu})/gu, " ")
    // Upper case, because only that direction turns „ß“ into „SS“.
    .toUpperCase()
    .replace(/[ÄÖÜ]/g, (letter) => SPELLED_OUT.get(letter) ?? letter)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    // `S24+` is another phone than `S24`, and is also written `S24 Plus`.
    .replace(/(?<=[\p{L}\d+])\+(?![\p{L}\d])/gu, " PLUS")
    // `10.000` is one number, and so is `1,5`.
    .replace(/(?<=\d)\.(?=\d{3}(?!\d))/g, "")
    .replace(/(?<=\d),(?=\d)/g, ".")
    // `205/55 ZR16` fits an R16 rim; the Z is a speed class.
    .replace(/(?<!\p{L})ZR(?=\s?\d{2}(?!\d))/gu, "R");

  return folded.match(/\p{L}+|\d+(?:\.\d+)?/gu) ?? [];
});

/** A title as the patterns below expect it: `|SONY|WH|1000|XM|5|`. */
const lineOf = remembering((title) => `|${piecesOf(title).join("|")}|`);

const isNumber = (piece: string) => /^\d/.test(piece);

/**
 * The term as a pattern over the line of a title.
 *
 * A gap may stand anywhere in a term, `Run Flat` for `Runflat`, but it decides
 * between two numbers: `205/55` is not `20555`, and `15` is not `1 5`.
 */
function patternOf(pieces: readonly string[]): string {
  return pieces
    .map((piece, index) => {
      const previous = pieces[index - 1];
      const gap =
        previous === undefined
          ? ""
          : isNumber(previous) && isNumber(piece)
            ? "\\|"
            : "\\|?";
      return (
        gap +
        (isNumber(piece) ? piece.replace(".", "\\.") : [...piece].join("\\|?"))
      );
    })
    .join("");
}

/** Endings a German word takes without becoming another one. */
const INFLECTION = "(?:E[MNRS]?|N|S)?";

/**
 * Below four letters a word is as often a fragment as a part: `rot` in `Brot`,
 * `Eis` in `Preis`. The rest of a compound is a word as well, which is what
 * separates `Kaffee|pads` from `Mo|dell`.
 */
const SHORTEST_COMPOUND_PART = 4;
const SHORTEST_REST = 3;
const REST_OF_COMPOUND = `\\p{L}{${SHORTEST_REST}}`;

/** An entry naming nothing. It can require nothing either. */
export function isBlank(entry: string): boolean {
  return piecesOf(entry).length === 0;
}

/** „PC oder Rechner“ is one entry, and either will do. */
export function alternativesIn(entry: string): string[] {
  const all = entry.trim().split(/\s+oder\s+/iu);
  const saying = all.filter((one) => !isBlank(one));
  return saying.length > 0 ? saying : all;
}

/** Whether a title contains a term, on its own or as part of a compound. */
export function containsTerm(title: string, term: string): boolean {
  return alternativesIn(term).some((one) => containsOne(title, one));
}

/** Where a term stands in a title. Null for one that names nothing. */
const asTerm = remembering((term): RegExp | null => {
  const pieces = piecesOf(term);
  const [first] = pieces;
  const last = pieces.at(-1);
  if (first === undefined || last === undefined) return null;

  const pattern = patternOf(pieces);
  const contexts = [`\\|${pattern}${INFLECTION}\\|`];
  // A number on that side never joins a word: the gap stands in between.
  if (last.length >= SHORTEST_COMPOUND_PART) {
    contexts.push(`\\|${pattern}${REST_OF_COMPOUND}`);
  }
  if (first.length >= SHORTEST_COMPOUND_PART) {
    contexts.push(`${REST_OF_COMPOUND}${pattern}${INFLECTION}\\|`);
  }
  return new RegExp(contexts.join("|"), "u");
});

const containsOne = (title: string, term: string): boolean =>
  asTerm(term)?.test(lineOf(title)) ?? true;

/**
 * The compounds in the name of a product that a short word begins or ends.
 *
 * Behind „mit“ stands only a part of it: a „Grill mit Gasanzünder“ is not
 * called a lighter.
 */
function compoundsIn(name: string, term: string): string[] {
  const [part, ...more] = piecesOf(term);
  if (
    part === undefined ||
    more.length > 0 ||
    isNumber(part) ||
    part.length >= SHORTEST_COMPOUND_PART
  ) {
    return [];
  }
  const [itself = ""] = name.split(/\s(?:mit|inkl\.?|und|für)\s/iu);
  return piecesOf(itself).filter(
    (word) =>
      word.length >= part.length + SHORTEST_REST &&
      (word.startsWith(part) || word.endsWith(part)),
  );
}

/**
 * Whether a title has a required term, for a product that is called and looked
 * for by these names.
 *
 * A short word counts on its own only, because „Gas“ begins „Gasse“ as well.
 * Where the product itself is called „Gasgrill“, that is what is meant.
 */
export function hasRequired(
  title: string,
  term: string,
  names: readonly string[],
): boolean {
  return alternativesIn(term).some(
    (one) =>
      containsOne(title, one) ||
      names.some((name) =>
        compoundsIn(name, one).some((word) => containsOne(title, word)),
      ),
  );
}

/** What follows each mention of a term: words and numbers, in capitals. */
export function wordsAfter(title: string, term: string): string[][] {
  const pieces = piecesOf(term);
  if (pieces.length === 0) return [];
  const line = lineOf(title);
  const mentions = new RegExp(`\\|${patternOf(pieces)}(?=\\|)`, "gu");
  return [...line.matchAll(mentions)].map(({ 0: mention, index }) =>
    line
      .slice(index + mention.length)
      .split("|")
      .filter((piece) => piece !== ""),
  );
}

const asName = remembering((name): RegExp | null => {
  const pieces = piecesOf(name);
  return pieces.length === 0
    ? null
    : new RegExp(`\\|${patternOf(pieces)}\\|`, "u");
});

/**
 * Whether a title contains a brand. A name forms no compounds: `dunkelbraun`
 * is not made by Braun, and `Legosteine` are rarely made by LEGO.
 */
export const containsName = (title: string, name: string): boolean =>
  asName(name)?.test(lineOf(title)) ?? true;
