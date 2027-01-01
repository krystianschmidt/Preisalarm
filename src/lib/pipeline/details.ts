/**
 * Finds out about one model: its page at Google with shops, stars and opinions,
 * and what is written about it elsewhere.
 *
 * Only on request. It takes two searches, and what comes of it stays true for
 * longer than a price.
 */
import type { AppDatabase } from "@/db/index";
import { storeModelDetails, THE_PRODUCT } from "@/db/models";
import { selectOffers } from "@/db/offers";
import type { Summarizer } from "@/lib/assistant/summarize";
import { modelOf } from "@/lib/match/model";
import type { ModelDetails } from "@/lib/model-details";
import type { Sources } from "@/lib/search/sources";

import { readStanding, validReading } from "./situation";

export interface DetailsDeps {
  sources: Pick<Sources, "productPage" | "reports">;
  /** The assistant, or whatever stands in for it while it is off. */
  summarize: Summarizer;
}

export interface DetailsResult {
  /** What did not work, although something was found. */
  problems: string[];
}

const wordsOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/**
 * Null when there is nothing left to find out about: the product was deleted
 * or none of its offers is of this model any more.
 *
 * Throws when neither search was answered. What an earlier request had found
 * is then still there.
 */
export async function fetchModelDetails(
  db: AppDatabase,
  productId: number,
  modelKey: string,
  { sources, summarize }: DetailsDeps,
): Promise<DetailsResult | null> {
  const standing = readStanding(db, productId);
  if (standing === null) return null;
  const { spec } = standing;

  const ofModel = selectOffers(db, productId).filter((row) =>
    modelKey === THE_PRODUCT
      ? row.verdict === "match"
      : row.modelKey === modelKey,
  );
  const [first] = ofModel;
  const name =
    modelKey === THE_PRODUCT
      ? spec.title
      : first && modelOf(spec, first.offer, validReading(spec, first))?.name;
  if (name === undefined) return null;

  // Most people have rated the page where Google files the shops.
  const token = ofModel
    .filter(({ isCurrent, offer }) => isCurrent && offer.pageToken !== null)
    .sort((a, b) => (b.offer.reviews ?? 0) - (a.offer.reviews ?? 0))[0]
    ?.offer.pageToken;

  const [page, reports] = await Promise.allSettled([
    token == null ? null : sources.productPage(token),
    sources.reports(name),
  ]);
  const problems = [page, reports].flatMap((result) =>
    result.status === "rejected" ? [wordsOf(result.reason)] : [],
  );
  if (reports.status === "rejected" && (page.status === "rejected" || !token)) {
    throw new Error(problems[0]);
  }

  const shown = page.status === "fulfilled" ? page.value : null;
  // What opens a page runs out after a while.
  if (token != null && page.status === "fulfilled" && shown === null) {
    problems.push(
      "Die Seite bei Google lässt sich nicht mehr öffnen. Nach der nächsten Suche geht es wieder.",
    );
  }
  const found: ModelDetails = {
    rating: shown?.rating ?? null,
    reviews: shown?.reviews ?? null,
    spread: shown?.spread ?? [],
    opinions: shown?.opinions ?? [],
    videos: shown?.videos ?? [],
    stores: shown?.stores ?? [],
    reports: reports.status === "fulfilled" ? reports.value : [],
    digest: null,
  };
  try {
    found.digest = await summarize(name, found);
  } catch (error) {
    problems.push(`Keine Zusammenfassung: ${wordsOf(error)}`);
  }

  // Not if the product was deleted in the meantime.
  if (readStanding(db, productId) !== null) {
    storeModelDetails(
      db,
      productId,
      { key: modelKey, name },
      found,
      new Date(),
    );
  }
  return { problems };
}
