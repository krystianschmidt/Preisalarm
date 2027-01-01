/**
 * The ordinary Google search, for the two things only it can find:
 * advertisements on Kleinanzeigen, and what people write about a model.
 *
 * Kleinanzeigen itself is never asked. Its terms forbid that, and it offers no
 * interface. The search engine knows the recent advertisements by title, place
 * and day. It does not know their price: the amounts in its excerpts belong to
 * the other advertisements shown on the same page. See
 * docs/findings/weitere-quellen.md.
 */
import { z } from "zod";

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
    q: `site:kleinanzeigen.de/s-anzeige ${query}`,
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
    const [, before, place] = PLACE.exec(title) ?? [];
    return { rawTitle: before ?? title, place: place ?? null };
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

/** Every advertisement in an answer. None of them has a price. */
export function readClassifieds(answer: unknown, now = new Date()): RawOffer[] {
  return readResults(answer).flatMap((result) => {
    const address = URL.parse(result.link ?? "");
    const [, slug] =
      /^\/s-anzeige\/([^/]+)\/[\d-]+\/?$/.exec(address?.pathname ?? "") ?? [];
    // The search also returns lists of advertisements.
    if (address === null || slug === undefined) return [];

    const { rawTitle, place } = readTitle(result.title, slug);
    return anOffer({
      origin: "classifieds",
      rawTitle,
      place,
      postedOn: readDay(result.date, now),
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
