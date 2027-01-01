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
import { readMeasure } from "./measures";
import { alternativesIn, containsTerm, wordsAfter } from "./terms";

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

/** Broken, good for its parts only, or the box without what was in it. */
const MARKERS = [
  "defekt",
  "defect",
  "kaputt",
  "bastler",
  "ersatzteil",
  "teileträger",
  "ausgeschlachtet",
  "zur reparatur",
  "display reparatur",
  "funktionslos",
  "ohne funktion",
  "nicht funktionsfähig",
  "funktioniert nicht",
  "for parts",
  "parts only",
  "for repair",
  "spares or repair",
  "not working",
  "non working",
  "broken",
  "faulty",
  "as is",
  "leerkarton",
  "leerverpackung",
  "leere verpackung",
  "leere originalverpackung",
  "leere ovp",
  "ohne inhalt",
  "ohne gerät",
  "empty box",
  "box only",
  "attrappe",
  "dummy",
  "replika",
  "replica",
  "bedienungsanleitung",
];

/** Whole words only: a „Glasbruchmelder“ has none. */
const DAMAGE =
  /(?<!\p{L}|(?:gegen|vor|bei)\s)((?:wasser|display|glas|sturz)(?:schaden|bruch))(?!\p{L})/iu;

/** „ohne Defekte“, „kein Wasserschaden“, and the colour „broken white“. */
const INTACT =
  /(?<!\p{L})(?:(?:ohne|kein(?:e[nr]?|erlei)?|nicht|no|not)\s+(?:defe[ck]t|kaputt|broken|faulty|\p{L}*(?:schaden|schäden|bruch))\p{L}*|broken[\s-]white)/giu;

/** Not „nur Gehäuse“: of a camera that is the camera. */
const ONLY =
  /(?<!\p{L})nur\s+(?:(?:der|die|das)\s+)?(OVP|(?:original)?verpackung|karton|schachtel|box|hülle|etui|tasche|(?:lade)?case)(?!\p{L})/iu;

function markerIn(title: string, wanted: string): string | null {
  const said = title.replace(INTACT, " ");
  const marker = MARKERS.find(
    (word) => containsTerm(said, word) && !containsTerm(wanted, word),
  );
  if (marker !== undefined) return marker;

  const asked = wanted.toLowerCase();
  const damage = DAMAGE.exec(said)?.[1]?.toLowerCase();
  if (damage !== undefined && !asked.includes(damage)) return damage;

  // „Toniebox, nur Box“ is the whole of it.
  const only = ONLY.exec(title)?.[1]?.toLowerCase();
  return only === undefined || asked.includes(only) ? null : `nur ${only}`;
}

/**
 * „Karton ohne Kopfhörer“: what is missing is what the product is called by.
 *
 * Only whole words of it. An „Akku-Bohrschrauber ohne Akku“ is one.
 */
function leftOut(
  title: string,
  wanted: string,
  spec: ProductSpec,
): string | null {
  if (/(?<!\p{L})ohne(?!\p{L})/iu.test(wanted)) return null;
  const names = [spec.category, ...spec.title.split(/[\s,/()]+/)].filter(
    (word) => /\p{L}{4}/u.test(word),
  );
  for (const [, missing = ""] of title.matchAll(
    // „mit oder ohne“ leaves the choice.
    /(?<!\p{L}|oder\s|\/\s?)ohne\s+([\p{L}\d-]+)/giu,
  )) {
    const name = names.find((word) => containsTerm(missing, word));
    if (name !== undefined) return `ohne ${name}`;
  }
  return null;
}

const MADE_FOR =
  /(?<!\p{L})(?:für|fuer|for|passend zu|kompatibel mit|geeignet für)\s+(.{3,60})/giu;

/**
 * What the product is called by, as far as it is worth recognising behind a
 * „für“.
 *
 * What stands behind a „für“ of its own is what it is for: that of „Ohrpolster
 * für Kopfhörer“ are the headphones, and every offer names them.
 */
function namesOf(spec: ProductSpec): string[] {
  const purpose = [spec.title, ...spec.searchQueries]
    .map((name) => name.split(/(?<!\p{L})(?:für|fuer|for)(?!\p{L})/iu)[1] ?? "")
    .join(" ");
  const required = [
    ...spec.matchRules.mustInclude,
    ...spec.matchRules.mustIncludeAny,
  ].flatMap(alternativesIn);
  const isNumbered =
    spec.type === "concrete"
      ? // `S24`, `5070`
        (word: string) => /^(?=.*\d)(?=.*\p{L}|\d{3,}$)/u.test(word)
      : // Of a kind only a model it asks for. A tyre may be „für 205/55 R16“,
        // and a dishwasher „für 60 cm“.
        (word: string) =>
          /\d{3}/.test(word) &&
          !word.includes("/") &&
          readMeasure(word) === null &&
          required.includes(word);

  return [...spec.title.split(/[\s,/()-]+/), spec.category, ...required].filter(
    (word) =>
      (/\p{L}{4}/u.test(word) || isNumbered(word)) &&
      !containsTerm(purpose, word),
  );
}

/** The first few words behind „für“, up to where the sentence turns. */
function objectOf(phrase: string): string {
  return (phrase.split(/\s[-–|]\s|[,;(]|\s(?:mit|und|inkl)\s/iu)[0] ?? "")
    .split(/\s+/)
    .slice(0, 4)
    .join(" ");
}

function madeFor(
  title: string,
  wanted: string,
  spec: ProductSpec,
): string | null {
  if (/(?<!\p{L})zubehör(?!\p{L})/iu.test(wanted)) return null;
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

const GRAPHICS_CARD = /grafikkarte|(?<!\p{L})gpu/iu;
const GRAPHICS_CHIP = /(?<!\p{L})(?:[GR]TX|geforce|radeon)(?!\p{L})/iu;

/** Somebody has taken the chip off. The rest still looks like the card. */
const GUTTED =
  /(?<!\p{L})(?:ohne|no)\s+(core|gpu|vram|chip|kern)(?![\p{L}-])/iu;

const COMPUTER =
  /(?<!\p{L})(?:gaming|gamer)?(PC|Computer|Laptop|Notebook|Rechner|Workstation|Komplettsystem)(?![\p{L}\d]|[\s-]*(?:gaming[\s-]*)?(?:grafik|graphic|gpu|komponente|teile))/iu;

/** The computer a title is about, and not the one a card is „für“. */
function computerIn(title: string): { word: string; before: string } | null {
  const found = COMPUTER.exec(title);
  const before = title.slice(0, found?.index);
  return found === null ||
    /(?<!\p{L})(?:für|for|im|aus)\s+(?:\p{L}+[\s-]+){0,2}$/iu.test(before)
    ? null
    : { word: found[1] ?? "", before };
}

/** What is in a computer as well, where its title does not call it one. */
const OTHER_PARTS =
  /(?<!\p{L})(?:i[3579]|r[3579]|ryzen|xeon|threadripper|intel|cpu|prozessor|ram|ssd|hdd|windows|win|tower)(?!\p{L})/iu;

/**
 * A graphics card is also sold inside a computer, and without its chip. Whoever
 * looks for the computer finds the bare card, at a fraction of the price.
 */
function cardOrComputer(
  title: string,
  wanted: string,
  spec: ProductSpec,
): string | null {
  const computer = computerIn(title);

  // By the kind of product alone: a computer is described by its card as well.
  if (COMPUTER.test(spec.category)) {
    return GRAPHICS_CHIP.test(title) &&
      computer === null &&
      !OTHER_PARTS.test(title)
      ? "Grafikkarte"
      : null;
  }
  if (!GRAPHICS_CARD.test(spec.category)) return null;

  const gone = GUTTED.exec(title)?.[1];
  if (gone !== undefined) return `ohne ${gone.toLowerCase()}`;

  return computer === null ||
    COMPUTER.test(wanted) ||
    namesOf(spec).some((word) => containsTerm(computer.before, word))
    ? null
    : computer.word;
}

/** What marks the title as something else, or null. */
export function lookalikeMarker(
  title: string,
  spec: ProductSpec,
): string | null {
  const wanted = [spec.category, ...namesIn(spec)].join(" ");
  return (
    markerIn(title, wanted) ??
    leftOut(title, wanted, spec) ??
    madeFor(title, wanted, spec) ??
    cardOrComputer(title, wanted, spec)
  );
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

/**
 * Of a graphics card only these name another chip. „FE“ and „Ultra“ are
 * editions, by whoever built the card around it.
 */
const OTHER_CHIP = /^(?:TI|SUPER|XTX?|GRE)$/;

/** Where the word belongs to the next one: „Ultra HD“, „pro Stück“. */
const PART_OF_THE_NEXT =
  /^(?:PRO (?:STUECK|STK|PAAR|SET|SATZ)|ULTRA (?:HDR?|WIDE|LEI|SLIM|DUENN|FLACH)|MINI (?:LED|PC)|NEO QLED|AIR (?:FRYER|PURIFIER)|SUPER (?:ZUSTAND|PREIS|ANGEBOT|ERHALTEN|LEISE|SCHNELL|GUT))/;

/** „max. 60 Nm“, with the full stop: „Pro Max 256 GB“ is a name. */
const AT_MOST = /(?<!\p{L})max\.\s*\d/iu;

const spelled = (word: string): string =>
  /^(?:XL|SE|FE|TI|XTX?|GRE)$/.test(word)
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

  const variant = GRAPHICS_CHIP.test(title) ? OTHER_CHIP : VARIANT;
  let model = term;
  for (const [index, word] of rest.entries()) {
    const withNext = rest.slice(index, index + 2).join(" ");
    if (!variant.test(word) || PART_OF_THE_NEXT.test(withNext)) return null;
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

  const terms = [
    ...spec.matchRules.mustInclude.flatMap(alternativesIn),
    spec.title,
  ];
  for (const term of terms) {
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
