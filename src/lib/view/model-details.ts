/**
 * What was found out about a model, prepared for its place on the product page:
 * the verdict first, then what it rests on, each with its link.
 */
import type { AppDatabase } from "@/db/index";
import { selectModels } from "@/db/models";
import type { ReportVerdict } from "@/lib/assistant/verdict";
import type { ModelDetails } from "@/lib/model-details";
import type { Standing } from "@/lib/pipeline/situation";
import { makePaidPriceView, type PriceView } from "@/lib/price/format";
import { resolveOfferForSpec } from "@/lib/price/unit";
import { totalPriceOf } from "@/lib/search/offer";
import { countOf, formatRating } from "@/lib/ui/text";
import type { Note } from "@/lib/weigh";

import { describeShipping } from "./market";
import { loadRequest, type RequestView } from "./search";
import { formatWhen } from "./when";

export interface FoundDetails {
  /** „heute 14:20“ */
  asOf: string;
  /** „4,6 Sterne aus 1.234 Bewertungen“ */
  stars: string | null;
  /** Five stars first, in percent of everybody who rated. */
  spread: { stars: number; share: number }[];
  digest: {
    verdict: Note | null;
    summary: string;
    pros: string[];
    cons: string[];
  } | null;
  opinions: { title: string | null; text: string; by: string }[];
  reports: { title: string; url: string; source: string; excerpt: string }[];
  videos: { title: string; url: string; by: string }[];
  /** The cheapest first. */
  stores: {
    merchant: string;
    /** Null where it is not clear what the price covers. */
    price: PriceView | null;
    shipping: string;
    url: string | null;
  }[];
}

export interface ModelDetailsView {
  request: RequestView;
  /** Null until somebody has asked. */
  found: FoundDetails | null;
}

const VERDICTS: Record<ReportVerdict, Note> = {
  good: { text: "Überwiegend gut", tone: "good" },
  mixed: { text: "Gemischt", tone: "neutral" },
  bad: { text: "Überwiegend schlecht", tone: "bad" },
};

/** Four opinions give an impression, forty are for the shop's own page. */
const OPINIONS_SHOWN = 4;
const VIDEOS_SHOWN = 4;
/** Google lists whatever shows the product, from anywhere in the world. */
const SAYS_HOW_GOOD = /test|check|erfahrung|review|vergleich|fazit/i;
const OPINION_LENGTH = 400;

const cut = (text: string) =>
  text.length <= OPINION_LENGTH
    ? text
    : `${text.slice(0, OPINION_LENGTH).trimEnd()} …`;

const starsOf = (stars: number) =>
  `${formatRating(stars)} ${stars === 1 ? "Stern" : "Sterne"}`;

export function presentDetails(
  { product, spec }: Pick<Standing, "product" | "spec">,
  details: ModelDetails,
  fetchedAt: Date,
  now = new Date(),
): FoundDetails {
  const { rating, reviews, spread, digest } = details;
  const everybody = spread.reduce((sum, { count }) => sum + count, 0);

  return {
    asOf: formatWhen(fetchedAt, now),
    stars:
      rating === null
        ? null
        : reviews === null
          ? starsOf(rating)
          : `${starsOf(rating)} aus ${countOf(reviews, "Bewertung", "Bewertungen")}`,
    spread:
      everybody === 0
        ? []
        : [...spread]
            .sort((a, b) => b.stars - a.stars)
            .map(({ stars, count }) => ({
              stars,
              share: Math.round((count / everybody) * 100),
            })),
    digest: digest && {
      ...digest,
      verdict: digest.verdict && VERDICTS[digest.verdict],
    },
    opinions: details.opinions
      .slice(0, OPINIONS_SHOWN)
      .map(({ title, text, stars, source }) => ({
        title,
        text: cut(text),
        by: [stars === null ? null : starsOf(stars), source]
          .filter(Boolean)
          .join(" · "),
      })),
    reports: details.reports.map(({ title, url, source, excerpt }) => ({
      title,
      url,
      source: source ?? "",
      excerpt: excerpt ?? "",
    })),
    videos: details.videos
      .filter(({ title }) => SAYS_HOW_GOOD.test(title))
      .slice(0, VIDEOS_SHOWN)
      .map(({ title, url, by }) => ({ title, url, by: by ?? "" })),
    stores: [...details.stores]
      .sort(
        (a, b) => (totalPriceOf(a) ?? Infinity) - (totalPriceOf(b) ?? Infinity),
      )
      .map((offer) => {
        const paid = totalPriceOf(offer);
        const resolved = resolveOfferForSpec(spec, {
          price: paid,
          rawTitle: offer.rawTitle,
        });
        const currency = offer.currency ?? product.currency;
        return {
          merchant: offer.merchant ?? "Unbekannter Händler",
          price:
            paid === null || resolved.verdict === "unknown"
              ? null
              : makePaidPriceView(
                  paid,
                  resolved.bundleCount,
                  spec.quantity,
                  currency,
                ),
          shipping: describeShipping(offer, currency),
          url: offer.url,
        };
      }),
  };
}

/** By the key of the model, for every one on the page. */
export function loadModelDetails(
  db: AppDatabase,
  standing: Pick<Standing, "product" | "spec">,
  keys: readonly string[],
  now = new Date(),
): Map<string, ModelDetailsView> {
  const { id: productId } = standing.product;
  const known = selectModels(db, productId);
  return new Map(
    keys.map((modelKey) => {
      const { details, fetchedAt } = known.get(modelKey) ?? {};
      return [
        modelKey,
        {
          request: loadRequest(
            db,
            { kind: "details", productId, modelKey },
            now,
          ),
          found:
            details && fetchedAt
              ? presentDetails(standing, details, fetchedAt, now)
              : null,
        },
      ];
    }),
  );
}
