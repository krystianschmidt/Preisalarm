/**
 * Looks at the page of an offer before anybody is asked about it.
 *
 * A title is short, and the one a search engine shows is shorter still. What it
 * leaves out mostly stands right below it. But every page takes a search, so it
 * is opened only for what would otherwise be a question, the cheapest offer
 * first, and once.
 */
import { and, count, eq } from "drizzle-orm";

import type { AppDatabase, DbExecutor } from "@/db/index";
import { selectOffers, storeFindings, type FoundOffer } from "@/db/offers";
import { reviewItems } from "@/db/schema";
import type { OfferReader } from "@/lib/assistant/read-offers";
import type { OfferReading } from "@/lib/assistant/reading";
import { decideOffer } from "@/lib/match/decide";
import { pageKey } from "@/lib/offer-key";
import type { UsualPrice } from "@/lib/price/usual";
import { ebayItemOf } from "@/lib/search/ebay";
import {
  listingKey,
  NOTHING_THERE,
  totalPriceOf,
  type OfferPage,
  type RawOffer,
} from "@/lib/search/offer";
import { pageOf, type ProductPage } from "@/lib/search/product-page";
import { obstacleOf } from "@/lib/search/serpapi";
import type { Sources } from "@/lib/search/sources";

import { MAX_PAGES } from "./allowance";
import { Readings } from "./read";
import { settle } from "./settle";
import { readStanding, situationOf, type Standing } from "./situation";

// ---------------------------------------------------------------------------
// What is worth a look
// ---------------------------------------------------------------------------

/**
 * The doubts a page can settle. A description that is too loose stays loose,
 * and how many pieces a price is for stands in the title or nowhere.
 */
const SETTLED_BY_PAGE: ReadonlySet<string | null> = new Set([
  "unstated-attribute",
  "assistant",
]);

export function isUnclear(
  standing: Standing,
  offer: RawOffer,
  reading: OfferReading | null,
  usual: UsualPrice | null,
): boolean {
  const decision = decideOffer(situationOf(standing, offer, reading, usual));
  return (
    decision.verdict === "question" && SETTLED_BY_PAGE.has(decision.reason.rule)
  );
}

/** The same of an offer on record, by what was decided about it. */
const isAskedAbout = ({ isCurrent, verdict, rule }: FoundOffer): boolean =>
  isCurrent && verdict === "question" && SETTLED_BY_PAGE.has(rule);

// ---------------------------------------------------------------------------
// The pages
// ---------------------------------------------------------------------------

interface ClosedPage {
  key: string;
  /** Its number at eBay, or the token that opens it at Google. */
  by: { item: string } | { token: string };
  /** Those that stand on it. */
  offers: RawOffer[];
}

/** The key under which a page is opened once, whichever offer led there. */
export const pageOfOffer = (offer: RawOffer): string =>
  offer.url === null ? listingKey(offer) : pageKey(offer.url);

/** The pages behind these offers, the one with the cheapest of them first. */
function pagesBehind(offers: readonly RawOffer[]): ClosedPage[] {
  const priceOf = (offer: RawOffer) => totalPriceOf(offer) ?? Infinity;
  const pages = new Map<string, ClosedPage>();

  for (const offer of [...offers].sort((a, b) => priceOf(a) - priceOf(b))) {
    const item = ebayItemOf(offer.url);
    if (offer.page !== null || (item === null && offer.pageToken === null)) {
      continue;
    }
    const key = pageOfOffer(offer);
    const page = pages.get(key);
    if (page !== undefined) page.offers.push(offer);
    else {
      pages.set(key, {
        key,
        by: item === null ? { token: offer.pageToken! } : { item },
        offers: [offer],
      });
    }
  }
  return [...pages.values()].slice(0, MAX_PAGES);
}

/** Opens a page, or is undefined where that did not work or is too much. */
export type OpenPage = <T>(search: () => Promise<T>) => Promise<T | undefined>;

/**
 * What was found out, by the key of the offer. Null where Google has nothing
 * to show for what opens the page.
 */
export type LookedUp = Map<string, OfferPage | null>;

/**
 * Opens the pages behind these offers. Google's are added to `known`, and one
 * that is in there already costs nothing: several shops stand on the same.
 */
export async function lookAtPages(
  offers: readonly RawOffer[],
  open: OpenPage,
  sources: Pick<Sources, "productPage" | "ebayItem">,
  known = new Map<string, ProductPage>(),
): Promise<LookedUp> {
  const found: LookedUp = new Map();

  for (const { key, by, offers: onIt } of pagesBehind(offers)) {
    if ("item" in by) {
      const page = await open(() => sources.ebayItem(by.item));
      if (page === undefined) continue;
      // A listing keeps its number. One that is gone does not come back.
      for (const offer of onIt) {
        found.set(listingKey(offer), page ?? NOTHING_THERE);
      }
      continue;
    }

    const page =
      known.get(key) ?? (await open(() => sources.productPage(by.token)));
    if (page === undefined) continue;
    if (page !== null) known.set(key, page);
    for (const offer of onIt) {
      found.set(listingKey(offer), page === null ? null : pageOf(offer, page));
    }
  }
  return found;
}

// ---------------------------------------------------------------------------
// On request
// ---------------------------------------------------------------------------

/** How many pages the open questions about a product would take. */
export const countPagesToOpen = (rows: readonly FoundOffer[]): number =>
  pagesBehind(rows.filter(isAskedAbout).map(({ offer }) => offer)).length;

const countQuestions = (db: DbExecutor, productId: number): number =>
  db
    .select({ open: count() })
    .from(reviewItems)
    .where(
      and(eq(reviewItems.productId, productId), eq(reviewItems.status, "open")),
    )
    .get()?.open ?? 0;

export interface LookResult {
  /** Pages that had something to say. */
  opened: number;
  /** Pages that are no longer there. */
  gone: number;
  /** Questions that are gone, and those that stay. */
  settled: number;
  left: number;
  problem: string | null;
}

/**
 * Looks up what is being asked about a product, without searching for it again.
 * Nothing is announced: whoever asks for this is looking at the offers.
 */
export async function lookAtProduct(
  db: AppDatabase,
  productId: number,
  {
    sources,
    read,
  }: {
    sources: Pick<Sources, "productPage" | "ebayItem">;
    read: OfferReader;
  },
): Promise<LookResult | null> {
  const standing = readStanding(db, productId);
  if (standing === null) return null;

  let opened = 0;
  let gone = 0;
  let problem: string | null = null;
  let isHopeless = false;
  const open: OpenPage = async (search) => {
    if (isHopeless) return undefined;
    try {
      const page = await search();
      if (page === null) gone += 1;
      else opened += 1;
      return page;
    } catch (error) {
      problem ??= error instanceof Error ? error.message : String(error);
      isHopeless = obstacleOf(error) !== null;
      return undefined;
    }
  };

  const rows = selectOffers(db, productId);
  const asked = rows.filter(isAskedAbout).map(({ offer }) => offer);
  const found = await lookAtPages(asked, open, sources);
  const offers = asked.flatMap((offer) => {
    const page = found.get(listingKey(offer));
    if (page === undefined) return [];
    // What opens a page runs out, and asked again it would cost again. The next
    // search brings a new one.
    return page === null ? { ...offer, pageToken: null } : { ...offer, page };
  });
  const readings = new Readings(standing, rows);
  const unread = await readings.complete(offers, read);
  if (unread !== null) {
    problem ??= `Die KI-Hilfe hat nicht alles gelesen: ${unread}`;
  }

  return db.transaction((tx) => {
    // Edited in the meantime, or deleted: what counts is what is there now.
    const now = readStanding(tx, productId);
    if (now === null) return null;
    const before = countQuestions(tx, productId);
    storeFindings(
      tx,
      productId,
      offers.map((offer) => readings.sighting(offer)),
    );
    settle(tx, now);
    const left = countQuestions(tx, productId);
    return {
      opened,
      gone,
      settled: Math.max(0, before - left),
      left,
      problem,
    };
  });
}
