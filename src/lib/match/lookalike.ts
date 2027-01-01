/**
 * Offers that carry the name of a product and are not the product for that
 * price: the spare part, the case, the empty box, the larger model of the same
 * name, the phone that costs this only together with a contract.
 *
 * They are the cheapest hits of nearly every search, so one that slips through
 * is the one that gets announced. What gives them away is a handful of words,
 * and where those stand.
 */
import type { ProductSpec } from "@/lib/spec";

import { designationIn } from "./model";
import { containsTerm, wordsAfter } from "./terms";

/**
 * What the product is called and looked for by. None of it gives anything away:
 * somebody may well be looking for a spare part, or for a contract.
 */
const namesIn = ({
  title,
  searchQueries,
  matchRules,
}: ProductSpec): string[] => [
  title,
  ...searchQueries,
  ...matchRules.mustInclude,
  ...matchRules.mustIncludeAny,
];

// ---------------------------------------------------------------------------
// Something else
// ---------------------------------------------------------------------------

/** Broken or incomplete. */
const MARKERS = [
  "defekt",
  "kaputt",
  "bastler",
  "ersatzteil",
  "ersatzteilträger",
  "leerkarton",
  "leerverpackung",
  "leere verpackung",
  "leere ovp",
  "nur ovp",
  "nur verpackung",
  "attrappe",
  "dummy",
  "bedienungsanleitung",
];

const MADE_FOR =
  /(?<!\p{L})(?:für|fuer|for|passend zu|kompatibel mit|geeignet für)\s+(.{3,60})/giu;

/** Words of the product that are worth recognising behind a „für“. */
function namesOf(spec: ProductSpec): string[] {
  return [
    ...spec.title.split(/[\s,/()-]+/),
    spec.category,
    ...spec.matchRules.mustInclude,
    ...spec.matchRules.mustIncludeAny,
  ].filter(
    (word) =>
      /\p{L}{4}/u.test(word) ||
      // `S24`, but only of a single product: a tyre may be „für 205/55 R16“.
      (spec.type === "concrete" && /\p{L}/u.test(word) && /\d/.test(word)),
  );
}

/** The first few words behind „für“, up to where the sentence turns. */
function objectOf(phrase: string): string {
  return (phrase.split(/\s[-–|]\s|[,;(]|\s(?:mit|und|inkl)\s/iu)[0] ?? "")
    .split(/\s+/)
    .slice(0, 4)
    .join(" ");
}

/** What marks the title as something else, or null. */
export function lookalikeMarker(
  title: string,
  spec: ProductSpec,
): string | null {
  const wanted = [spec.category, ...namesIn(spec)].join(" ");

  const marker = MARKERS.find(
    (word) => containsTerm(title, word) && !containsTerm(wanted, word),
  );
  if (marker !== undefined) return marker;

  if (/(?<!\p{L})(?:für|for|zubehör)(?!\p{L})/iu.test(wanted)) return null;
  for (const match of title.matchAll(MADE_FOR)) {
    const before = title.slice(0, match.index);
    const object = objectOf(match[1] ?? "");
    const name = namesOf(spec).find(
      // „M18 Schrauber für M18 Akkus“ is the product itself.
      (word) => containsTerm(object, word) && !containsTerm(before, word),
    );
    if (name !== undefined) return `für ${name}`;
  }
  return null;
}

// ---------------------------------------------------------------------------
// With a contract
// ---------------------------------------------------------------------------

/** „ohne Vertrag“, „vertragsfrei“. Whoever says so is believed. */
const WITHOUT_CONTRACT =
  /(?<!\p{L})(?:ohne|kein(?:en?)?)\s+(?:(?!mit\s|inkl)[\p{L}\d-]+[\s/,&+]+){0,3}?\p{L}*(?:vertrag|tarif)|(?:vertrags|tarif)[\s-]?(?:frei|los)/iu;

const CONTRACT = [
  // Not the dealer or the garage a maker has one with.
  /vertrag(?!s(?:händler|haendler|partner|werkstatt))/iu,
  /tarife?(?!\p{L})/iu,
  /allnet|datenvolumen|magenta\s?mobil|gigamobil/iu,
  // These sell nothing but tariffs.
  /(?<!\p{L})(?:otelo|congstar|klarmobil|mobilcom|premiumsim|winsim|yourfone|smartmobil|simplytel|fraenk)(?!\p{L})/iu,
  // A network is also named for a lock, or where a phone works in all of them.
  /(?:(?<!\p{L})(?:mit|inkl\.?|inklusive|plus)\s+|\+\s*)(?:telekom|vodafone|o2|1&1)(?![\p{L}\d]|[\s-]?(?:branding|logo|sim-?lock|sensor|mess|sättigung))/iu,
];

const namesContract = (text: string): boolean =>
  !WITHOUT_CONTRACT.test(text) &&
  CONTRACT.some((pattern) => pattern.test(text));

/** Shops where a phone costs what they name only with a contract. */
const CONTRACT_SHOP =
  /^(?:handyhelden|starmobile|sparhandy|deinhandy|handyvertrag|logitel|preisboerse24|telekom|vodafone|o2|1&1|1und1|blau|freenet|otelo|congstar|klarmobil|mobilcom|premiumsim|winsim|yourfone|smartmobil|simplytel)(?![\p{L}\d])/iu;

const PHONE = /smartphone|handy|telefon|iphone/iu;

/**
 * What says that the price holds only together with a contract, or null: the
 * title, or a shop that sells phones no other way and leaves it unsaid.
 */
export function contractSign(
  title: string,
  merchant: string | null,
  spec: ProductSpec,
): "title" | "merchant" | null {
  const wanted = [spec.category, ...namesIn(spec)];
  if (WITHOUT_CONTRACT.test(title) || wanted.some(namesContract)) return null;
  if (namesContract(title)) return "title";
  return merchant !== null &&
    CONTRACT_SHOP.test(merchant) &&
    wanted.some((text) => PHONE.test(text))
    ? "merchant"
    : null;
}

// ---------------------------------------------------------------------------
// Another model of the same name
// ---------------------------------------------------------------------------

/** What makers put behind a name to call another device by it. */
const VARIANT =
  /^(?:MAX|PLUS|PRO|ULTRA|MINI|LITE|AIR|XL|SE|FE|EDGE|FOLD|FLIP|NEO|TI|XTX?)$/;

/** Where the word belongs to the next one: „Ultra HD“, „pro Stück“. */
const PART_OF_THE_NEXT =
  /^(?:PRO (?:STUECK|STK|PAAR|SET|SATZ)|ULTRA (?:HDR?|WIDE|LEI|SLIM|DUENN|FLACH)|MINI (?:LED|PC)|NEO QLED|AIR (?:FRYER|PURIFIER))/;

/** „max. 60 Nm“, with the full stop: „Pro Max 256 GB“ is a name. */
const AT_MOST = /(?<!\p{L})max\.\s*\d/iu;

const spelled = (word: string): string =>
  /^(?:XL|SE|FE|TI|XTX?)$/.test(word)
    ? word
    : word.charAt(0) + word.slice(1).toLowerCase();

/** The model named by a term together with what stands behind it. */
function modelBehind(
  term: string,
  rest: readonly string[],
  title: string,
  isWanted: (word: string) => boolean,
): string | null {
  // „Pixel 9a“: the letter is part of the number. In „iPhone 16 A-Ware“ not.
  const number = /(?<!\d)\d{1,2}$/.exec(term)?.[0];
  const letter = /^[AERST]$/.exec(rest[0] ?? "")?.[0];
  if (
    number !== undefined &&
    letter !== undefined &&
    new RegExp(`${number}${letter}(?![\\p{L}\\d])`, "iu").test(title) &&
    !isWanted(number + letter)
  ) {
    return term + letter.toLowerCase();
  }

  let model = term;
  for (const [index, word] of rest.entries()) {
    const withNext = rest.slice(index, index + 2).join(" ");
    if (!VARIANT.test(word) || PART_OF_THE_NEXT.test(withNext)) return null;
    if (word === "MAX" && AT_MOST.test(title)) return null;
    model += ` ${spelled(word)}`;
    if (!isWanted(word)) return model;
  }
  return null;
}

/**
 * The other model a title is about, or null: the „Max“ behind the „iPhone 16
 * Pro“ somebody is looking for, the „Pixel 9a“ found for a „Pixel 9“.
 *
 * Only for a single product. Of a kind of product every model is welcome.
 */
export function otherModel(title: string, spec: ProductSpec): string | null {
  if (spec.type !== "concrete") return null;
  const wanted = namesIn(spec);
  const isWanted = (word: string) =>
    wanted.some((text) => containsTerm(text, word));

  for (const term of [...spec.matchRules.mustInclude, spec.title]) {
    // `WH-1000XM5` is one device, whatever praise follows it. And behind a bare
    // word, a brand above all, nothing of this kind is part of a name.
    const isName =
      designationIn(term) === null &&
      (/\d/.test(term) ||
        term.split(/\s+/).some((word) => VARIANT.test(word.toUpperCase())));
    if (!isName) continue;

    const models = wordsAfter(title, term).map((rest) =>
      modelBehind(term.trim(), rest, title, isWanted),
    );
    const [first] = models;
    // A mention with nothing behind it is the one that counts.
    if (first != null && !models.includes(null)) return first;
  }
  return null;
}
