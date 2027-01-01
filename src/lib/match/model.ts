/**
 * Which model an offer is of.
 *
 * Whoever looks for a kind of product finds the same one ten times over, under
 * ten titles. Grouped by model it is one entry with ten sellers.
 *
 * The assistant names the model. Without it only a designation can be
 * recognised, such as `KG36NVIEB` or `G 7110 SC`. A title that says neither can
 * still stand on the page of a product at Google. Two offers are never put
 * together on less than that: a wrong pair would show one model at the price of
 * another, while a pair that is missed is merely listed twice.
 */
import type { OfferReading } from "@/lib/assistant/reading";
import type { RawOffer } from "@/lib/search/offer";
import type { ProductSpec } from "@/lib/spec";

import { isUnit } from "./measures";
import { containsName } from "./terms";

export interface ModelName {
  /** The same however it is spelled. */
  key: string;
  name: string;
}

const keyOf = (name: string): string =>
  name.toUpperCase().replace(/[^\p{L}\d]/gu, "");

/** Standards and speeds, with nothing but digits behind: `EN14604`, `AX3000`. */
const STANDARDS =
  "AC|AX|BE|CE|DIN|DOT|EN|EU|GSM|IEC|ISO|LGA|LTE|PMR|RAL|(?:OEKO)?TEX|UL|VDE|VESA";

/** Connections, chips and systems, whatever is behind: `USB3.2GEN2`, `WIN11`. */
const TECHNOLOGY =
  "CAT|DLSS|DVB|(?:G|LP)?DDR|GEN|GTX|HDMI|HDR|IPX?|PCI?E?|RTX|RX|SATA|USB|WIFI|WIN|WPA";

/** What is in a computer, and in many: `I7-12700KF`, `R5-5600X`, `B550M`. */
const INSIDE = [
  String.raw`I[3579]\d{4,5}[A-Z]{0,2}`,
  String.raw`R[3579]\d{4}(?:[A-Z]{0,2}|X3D)`,
  String.raw`E[357]\d{4}[A-Z]?V\d`,
  String.raw`[ABHXZ]\d{3}[EIM]`,
  // 16GB/512GB
  String.raw`(?:\d+[GT]B?)+`,
  // The power supply.
  String.raw`P\d{3,4}W`,
];

/** Makers with a digit in their name. */
const MAKERS = "INNO3D|INSTA360|8BITDO|1MORE|7ARTISANS";

/** Looks like a designation and is on many models. */
const COMMON = new RegExp(
  `^(?:${[
    // 256GB, 1920x1080, 205/55R16, B160T80H75
    String.raw`\d+[A-Z]{1,3}`,
    String.raw`\d+X\d.*`,
    String.raw`[12]\d{4}Z?R\d.*`,
    String.raw`(?:[BDHLT]\d+)+[BDHLT]?`,
    // The battery. Which of its tools this is stands in front: GSR 18V-55.
    String.raw`\d+V\d.*`,
    // NEU2026
    String.raw`[A-Z]+20[1-3]\d`,
    String.raw`3PMSF`,
    String.raw`(?:${STANDARDS})+\d{2,5}`,
    String.raw`(?:${TECHNOLOGY})[CST]?\d.*`,
    ...INSIDE,
    MAKERS,
  ].join("|")})$`,
);

/**
 * At least five letters and digits, or it is on too many things. Behind a slash
 * there may be something common again: `I7-12700K/32GB/1TB`.
 */
function isDesignation(text: string): boolean {
  const key = keyOf(
    text
      .split("/")
      .filter((part) => !COMMON.test(keyOf(part)))
      .join(""),
  );
  return (
    key.length >= 5 && /[A-Z]/.test(key) && /\d/.test(key) && !COMMON.test(key)
  );
}

/** Capitals and digits in one piece: `KG36NVIEB`, `ECAM22.110.B`. */
const IN_ONE_PIECE =
  /(?<![\p{L}\d])[A-Z\d](?:[A-Z\d]|[-/.](?=[A-Z\d])){4,}(?![\p{L}\d])/gu;

/** What a designation in pieces begins with, `NKG E` in `NKG E 610 X`. */
const LEAD = /^[A-Z]{1,4}$/;

/** In capitals in front of a number, and no part of a designation. */
const NO_LEAD = new RegExp(
  `^(?:${STANDARDS}|${TECHNOLOGY}|AB|AEG|BIS|CA|[CG]PU|F?HD|LED|MAX|MIN|NEU|NR|NUR|PACK|SET|SSD|TOP|TV|TYP|UHD|UVP|V?RAM|WLAN|X+L?)$`,
);

/** Its number, with what is joined to it: `610`, `22.110.B`, `18V-55`. */
const NUMBER = /^\d{2,}(?:[-.]?[A-Z\d]+)*$/;

/** What else is a part of it: `X`, `MX6`, `C-M`. */
const TAIL = /^(?=.{1,4}$)[A-Z][A-Z\d]*(?:-[A-Z\d]+)?$/;

/** Whether the number there is an amount: `60 cm`, `1000W`, `60 x 85`. */
function isAmount(words: readonly string[], at: number): boolean {
  const [, unit = words[at + 1] ?? ""] =
    /^\d+([A-Z]+)$/.exec(words[at] ?? "") ?? [];
  return (
    isUnit(unit) || (/^[x×]$/i.test(unit) && /^\d/.test(words[at + 2] ?? ""))
  );
}

/**
 * A designation in pieces: `G 7110 SC`, `SMV 46 KX 01 E`.
 *
 * It is taken with everything that may belong to it. `NKG E 610` and
 * `NKG E 610 X` are two models, and the letter is the only thing that says so.
 */
function inPieces(text: string, brand: string | null): string | null {
  const words = text
    .replace(/[(),;:|+]|\.(?!\S)/g, " $& ")
    .trim()
    .split(/\s+/);
  // In a title written in capitals throughout they tell nothing.
  if (words.length > 6 && !/\p{Ll}/u.test(text)) return null;

  const leads = (word = "") =>
    LEAD.test(word) && !NO_LEAD.test(word) && word !== brand?.toUpperCase();

  for (const [at, word] of words.entries()) {
    if (!NUMBER.test(word) || !leads(words[at - 1]) || isAmount(words, at)) {
      continue;
    }
    let end = at + 1;
    while (
      TAIL.test(words[end] ?? "") ||
      // `01` in `KX 01 E`, and not in `484 2 Akkus`.
      (end > at + 1 &&
        /^\d{1,2}$/.test(words[end] ?? "") &&
        !isAmount(words, end))
    ) {
      end += 1;
    }

    const found = words
      .slice(leads(words[at - 2]) ? at - 2 : at - 1, end)
      .join(" ");
    if (isDesignation(found) && /(?:\d.*){3}/.test(found)) return found;
  }
  return null;
}

/**
 * The designation a text names, such as `KG36NVIEB`.
 *
 * Where it names two it is both. A set names what comes along as well, and two
 * sets with the same monitor are not one.
 *
 * The brand is no part of one, and in front of a number it would look like it.
 */
export function designationIn(
  text: string,
  brand: string | null = null,
): string | null {
  const inOne = [...text.matchAll(IN_ONE_PIECE)]
    .map(([found]) => found)
    .filter(isDesignation)
    // The longest says most.
    .reduce<string | null>(
      (best, found) =>
        best === null || found.length > best.length ? found : best,
      null,
    );
  const apart = inPieces(text, brand);
  if (inOne === null || apart === null) return inOne ?? apart;

  if (keyOf(apart).includes(keyOf(inOne))) return apart;
  return keyOf(inOne).includes(keyOf(apart)) ? inOne : `${apart} ${inOne}`;
}

/** What a text begins with. Mostly it is the brand. */
const firstWordOf = (text: string): string | null =>
  /^\p{L}[\p{L}&'’-]+/u.exec(text)?.[0] ?? null;

/**
 * By the name alone, so a model has one key whoever named it. A designation is
 * one maker's. „Classic 3“ may be anybody's and needs the brand beside it.
 */
function named(model: string, brand: string | null): ModelName {
  const name =
    brand === null || containsName(model, brand) ? model : `${brand} ${model}`;
  return { key: keyOf(designationIn(model, brand) ?? name), name };
}

export function modelOf(
  spec: Pick<ProductSpec, "type" | "brandAllowlist">,
  { rawTitle, product }: Pick<RawOffer, "rawTitle" | "product">,
  reading: OfferReading | null,
): ModelName | null {
  // Every offer that fits is of the one model that is being looked for.
  if (spec.type === "concrete") return null;

  const brand =
    reading?.brand ??
    spec.brandAllowlist.find((name) => containsName(rawTitle, name)) ??
    // Most titles begin with it. Where the assistant saw none, they do not.
    (reading === null ? firstWordOf(rawTitle) : null);
  const model = reading?.model ?? designationIn(rawTitle, brand);

  if (model === null || keyOf(model) === "") {
    return product === null ? null : named(product, firstWordOf(product));
  }
  return named(model, brand);
}
