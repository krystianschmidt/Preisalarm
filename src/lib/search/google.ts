/**
 * The ordinary Google search, for the two things only it can find:
 * advertisements on Kleinanzeigen, and what people write about a model.
 *
 * Kleinanzeigen itself is never asked. Its terms forbid that, and it offers no
 * interface. The search engine knows the recent advertisements by title, place
 * and day, and about every second one by its price: most amounts in its previews
 * belong to the other advertisements shown on the same page. See
 * docs/findings/weitere-quellen.md.
 */
import { z } from "zod";

import { parseAmount } from "@/lib/price/money";

import { anOffer, webAddress, type RawOffer } from "./offer";
import { askSerpApi, readAnswer, regionOf, type SearchDeps } from "./serpapi";

const resultSchema = z.looseObject({
  title: z.string(),
  link: z.string().nullish(),
  snippet: z.string().nullish(),
  /** „04.12.2026“ or „vor 5 Tagen“. */
  date: z.string().nullish(),
  /** The name of the site. */
  source: z.string().nullish(),
});

function readResults(answer: unknown): z.infer<typeof resultSchema>[] {
  return readAnswer(answer, "organic_results", z.array(resultSchema)) ?? [];
}

// ---------------------------------------------------------------------------
// Kleinanzeigen
// ---------------------------------------------------------------------------

/** What was put up in the last month. Older ones are mostly gone. */
export function classifiedsQuestion(
  query: string,
  env: SearchDeps["env"] = process.env,
): Record<string, string> {
  return {
    engine: "google",
    // Google previews a page around the words that were looked for. With these
    // it is the line that holds the price.
    q: `site:kleinanzeigen.de/s-anzeige ${query} "€ VB"`,
    tbs: "qdr:m",
    ...regionOf(env),
  };
}

const slugOf = (text: string) =>
  text
    .toLowerCase()
    .replace(/[äöüß]/g, (letter) => SPELLED_OUT[letter] ?? letter)
    .replace(/[^\p{L}\d]+/gu, "-")
    .replace(/^-|-$/g, "");

const SPELLED_OUT: Record<string, string> = {
  ä: "ae",
  ö: "oe",
  ü: "ue",
  ß: "ss",
};

/** „… in Berlin - Mitte“ at the end of a title, which Google adds. */
const PLACE = /^(.+) in (\p{Lu}[\p{L} .()/-]+)$/u;

/** The heading of a list, which Google now and then takes for the title. */
const LIST_HEADING = / gebraucht kaufen$/;

/**
 * Splits what Google shows into the title and the place.
 *
 * A long title is cut off. The address holds all of it, without capitals and
 * umlauts, and what is missing is taken from there.
 */
function readTitle(
  shown: string,
  slug: string,
): { rawTitle: string; place: string | null } {
  const title = (shown.split(" | ")[0] ?? shown).trim();
  const cut = title.replace(/\s*(?:\.{3}|…)$/, "");

  if (cut === title) {
    const [, before = title, place = null] = PLACE.exec(title) ?? [];
    return {
      rawTitle: LIST_HEADING.test(before) ? slug.replaceAll("-", " ") : before,
      place,
    };
  }
  const known = slugOf(cut);
  return {
    rawTitle: slug.startsWith(`${known}-`)
      ? `${cut} ${slug.slice(known.length + 1).replaceAll("-", " ")}`
      : cut,
    place: null,
  };
}

const AGE = /^vor (\d+) (Minute|Stunde|Tag|Woche)/;
const HOURS = { Minute: 0, Stunde: 1, Tag: 24, Woche: 168 };

/** The day in the form `2026-12-04`, or null when the text names none. */
function readDay(text: string | null | undefined, now: Date): string | null {
  const [, day, month, year] =
    /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(text ?? "") ?? [];
  if (day !== undefined) return `${year}-${month}-${day}`;

  const [, count, unit] = AGE.exec(text ?? "") ?? [];
  if (count === undefined) return null;
  const hours = Number(count) * HOURS[unit as keyof typeof HOURS];
  return new Date(now.getTime() - hours * 3_600_000).toISOString().slice(0, 10);
}

/** What a preview says about the advertisement it belongs to. */
interface Asked {
  title: string;
  price: number | null;
  negotiable: boolean;
  pickupOnly: boolean | null;
  postcode: string | null;
  town: string | null;
  day: string | null;
}

const AMOUNT = /(?<![\d.,])(\d[\d.]*(?:,\d\d)?) €/g;

/**
 * What follows on the amount, in this order and as far as the preview goes:
 * „ VB. Nur Abholung. 12345 Musterstadt. 30.12.2026“.
 */
const BEHIND_AMOUNT = new RegExp(
  [
    String.raw`^(?<vb> VB)?[.\s]*(?:Direkt kaufen[.\s]*)?`,
    String.raw`(?:(?<fetch>Nur Abholung)|(?<send>Versand möglich|\+ (?:Versand ab [\d.,]+ €|\.{3}|…)))?[.\s]*`,
    // A town that is cut off is not known: „83547 Bad ...“.
    String.raw`(?:(?<postcode>\d{5})(?!\d)(?: (?<town>(?:St\. )?\p{L}[^.…]*)\.(?!\.)\s*)?)?`,
    String.raw`(?<day>\d{2}\.\d{2}\.\d{4})?`,
  ].join(""),
  "u",
);

/** Nobody sells it for that. It stands for „make me an offer“. */
const NO_PRICE = 1;

/**
 * Finds what the advertisement itself asks.
 *
 * Its page shows others as well, each with title and amount, and the preview
 * quotes from anywhere on it. So an amount counts only where right in front of
 * it stands the advertisement's own title, as the address spells it. Behind a
 * day it is one of the others, of the same name: those come as title, place,
 * day, and then title and amount once more.
 */
function readAsked(preview: string, slug: string): Asked | null {
  for (const amount of preview.matchAll(AMOUNT)) {
    const before = preview.slice(0, amount.index).trimEnd();
    // Whatever stood in between was cut out.
    if (/(?:\.{3}|…)$/.test(before)) continue;

    const starts = [...before.matchAll(/[.…]\s+/g)].map(
      ({ index, 0: gap }) => index + gap.length,
    );
    const start = [0, ...starts].find(
      (from) =>
        slugOf(before.slice(from)) === slugOf(slug) &&
        !/\d{2}\.\d{2}\.\d{4}\.\s+$/.test(before.slice(0, from)),
    );
    if (start === undefined) continue;

    const { vb, fetch, send, postcode, town, day } =
      BEHIND_AMOUNT.exec(preview.slice(amount.index + amount[0].length))
        ?.groups ?? {};
    const price = parseAmount(amount[1] ?? "");
    return {
      title: before.slice(start).replace(/\.$/, ""),
      price: price === null || price <= NO_PRICE ? null : price,
      negotiable: vb !== undefined,
      pickupOnly:
        fetch !== undefined ? true : send !== undefined ? false : null,
      postcode: postcode ?? null,
      town: town ?? null,
      day: day ?? null,
    };
  }
  return null;
}

/** Every advertisement in an answer. About every second one has a price. */
export function readClassifieds(answer: unknown, now = new Date()): RawOffer[] {
  return readResults(answer).flatMap((result) => {
    const address = URL.parse(result.link ?? "");
    const [, slug] =
      /^\/s-anzeige\/([^/]+)\/[\d-]+\/?$/.exec(address?.pathname ?? "") ?? [];
    // The search also returns lists of advertisements.
    if (address === null || slug === undefined) return [];

    const shown = readTitle(result.title, slug);
    const asked = readAsked(result.snippet ?? "", slug);
    const rawTitle = asked?.title ?? shown.rawTitle;
    const price = asked?.price ?? null;
    // Google may name the federal state and nothing else.
    const place = shown.place?.includes(" - ")
      ? shown.place
      : (asked?.town ?? shown.place);
    return anOffer({
      origin: "classifieds",
      rawTitle,
      price,
      currency: price === null ? null : "EUR",
      negotiable: price !== null && asked?.negotiable === true,
      pickupOnly: asked?.pickupOnly ?? null,
      // As the site itself writes it: „10115 Berlin - Mitte“.
      place: [asked?.postcode, place].filter(Boolean).join(" ") || null,
      postedOn: readDay(asked?.day, now) ?? readDay(result.date, now),
      merchant: "Kleinanzeigen",
      url: `${address.origin}${address.pathname}`,
      secondHand: !/(?<!\p{L})(?:neu|originalverpackt|ovp)(?!\p{L})/iu.test(
        rawTitle,
      ),
    });
  });
}

/** Looks for advertisements. **Spends quota.** */
export async function searchClassifieds(
  query: string,
  deps: SearchDeps = {},
): Promise<RawOffer[]> {
  return readClassifieds(
    await askSerpApi(classifiedsQuestion(query, deps.env), deps),
  );
}

// ---------------------------------------------------------------------------
// Tests and experiences
// ---------------------------------------------------------------------------

/** A page that says how good something is. */
export interface Report {
  title: string;
  url: string;
  source: string | null;
  excerpt: string | null;
}

export function reportsQuestion(
  model: string,
  env: SearchDeps["env"] = process.env,
): Record<string, string> {
  return { engine: "google", q: `${model} Test Erfahrungen`, ...regionOf(env) };
}

/** They describe what they sell, which is advertising and not a test. */
const SHOPS =
  /(?:^|\.)(?:amazon|ebay|kaufland|mediamarkt|otto|saturn)\.[a-z.]+$/;

export function readReports(answer: unknown): Report[] {
  return readResults(answer).flatMap((result) => {
    const url = webAddress(result.link);
    return url === null || SHOPS.test(new URL(url).hostname)
      ? []
      : {
          title: result.title,
          url,
          source: result.source ?? null,
          excerpt: result.snippet ?? null,
        };
  });
}

/** Looks for tests and reports about a model. **Spends quota.** */
export async function searchReports(
  model: string,
  deps: SearchDeps = {},
): Promise<Report[]> {
  return readReports(await askSerpApi(reportsQuestion(model, deps.env), deps));
}
