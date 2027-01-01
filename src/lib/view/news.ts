/**
 * What the last searches have changed, for the start page.
 *
 * Measured against how things stood a day ago, or after the search before the
 * last one where that is longer ago: a product searched once a week has news
 * once a week. Where nothing older is known there is nothing to compare with,
 * and so no news.
 */
import { and, desc, eq, gt } from "drizzle-orm";

import type { AppDatabase } from "@/db/index";
import { selectOffers } from "@/db/offers";
import { selectPriceHistory } from "@/db/queries";
import { products, runProductOutcomes, type ProductRow } from "@/db/schema";
import { fits, valueOf, type Judged } from "@/lib/alert/news";
import { makePriceView, type PriceView } from "@/lib/price/format";
import {
  isPriced,
  observePrices,
  type MeasuredPoint,
} from "@/lib/price/observations";
import { parseSpec, type ProductSpec } from "@/lib/spec";

import { formatWhen } from "./when";

export interface ProductNews {
  /** What the cheapest offer costs now. Null where none has a price. */
  price: PriceView | null;
  /** Where that has moved by a percent or more. */
  moved: {
    fell: boolean;
    before: PriceView;
    /** Lower than anything measured before. */
    isLowest: boolean;
  } | null;
  /** Fitting offers that were not there before, within the target if any. */
  newOffers: number;
  newAds: number;
  /** What the cheapest of these asks. Null where none of them says. */
  adsFrom: PriceView | null;
  hasTarget: boolean;
}

export interface NewsEntry extends ProductNews {
  productId: number;
  title: string;
  /** When the last search was: „heute 06:00“. */
  found: string;
}

const DAY_MS = 86_400_000;

/** Older than that it is no news, however long the next search takes. */
const NEWS_MS = 8 * DAY_MS;

/** A cent more or less is none either. */
const WORTH_TELLING = 0.01;

/** Pure. Null where nothing has changed since then. */
export function newsSince(
  since: Date,
  spec: ProductSpec,
  currency: string,
  history: readonly MeasuredPoint[],
  offers: readonly (Judged & { firstSeen: Date; isCurrent: boolean })[],
): ProductNews | null {
  const view = (amount: number) =>
    makePriceView({
      amount,
      quantity: spec.quantity,
      basis: spec.priceThreshold?.scope ?? "total",
      currency,
    });

  const measured = observePrices(history, spec).filter(isPriced);
  const earlier = measured.filter(({ at }) => at <= since);
  const now = measured.at(-1)?.best.value;
  const then = earlier.at(-1)?.best.value;

  const moved =
    now === undefined ||
    then === undefined ||
    Math.abs(now - then) < then * WORTH_TELLING
      ? null
      : {
          fell: now < then,
          before: view(then),
          isLowest: earlier.every(({ best }) => now < best.value),
        };

  const hasBefore = offers.some(({ firstSeen }) => firstSeen <= since);
  const fresh = hasBefore
    ? offers.filter(
        (row) => row.isCurrent && row.firstSeen > since && fits(row, spec),
      )
    : [];
  const ads = fresh.filter(({ verdict }) => verdict === "listed");
  const asked = ads.flatMap((row) => valueOf(row, spec) ?? []);

  return moved === null && fresh.length === 0
    ? null
    : {
        price: now === undefined ? null : view(now),
        moved,
        newOffers: fresh.length - ads.length,
        newAds: ads.length,
        adsFrom: asked.length === 0 ? null : view(Math.min(...asked)),
        hasTarget: spec.priceThreshold !== undefined,
      };
}

/** When this product was last searched, and when before that. */
function selectLastTwoSearches(db: AppDatabase, productId: number): Date[] {
  return db
    .select({ at: runProductOutcomes.finishedAt })
    .from(runProductOutcomes)
    .where(
      and(
        eq(runProductOutcomes.productId, productId),
        gt(runProductOutcomes.searchesUsed, 0),
      ),
    )
    .orderBy(desc(runProductOutcomes.finishedAt))
    .limit(2)
    .all()
    .map(({ at }) => at);
}

function readNews(
  db: AppDatabase,
  { id, title, specJson, currency }: ProductRow,
  now: Date,
): NewsEntry | null {
  const [last, before] = selectLastTwoSearches(db, id);
  if (last === undefined || before === undefined) return null;
  if (now.getTime() - last.getTime() > NEWS_MS) return null;

  const news = newsSince(
    new Date(Math.min(before.getTime(), now.getTime() - DAY_MS)),
    parseSpec(specJson),
    currency,
    selectPriceHistory(db, id),
    selectOffers(db, id),
  );
  return news === null
    ? null
    : { ...news, productId: id, title, found: formatWhen(last, now) };
}

/** Good news first, and a price that has risen last. */
function rank({ moved, newOffers }: NewsEntry): number {
  if (moved?.fell === true) return 0;
  return newOffers > 0 ? 1 : moved === null ? 2 : 3;
}

export function loadNews(db: AppDatabase, now = new Date()): NewsEntry[] {
  return db
    .select()
    .from(products)
    .where(eq(products.status, "active"))
    .all()
    .flatMap((product) => readNews(db, product, now) ?? [])
    .sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title, "de"));
}
