/**
 * How many searches a run takes, and how many pages it may open besides.
 *
 * Shared by the worker, which spends them, and the app, which says beforehand
 * what a click costs.
 */
import type { AppDatabase } from "@/db/index";
import { selectActiveProducts } from "@/db/queries";
import { readQuota } from "@/db/quota";
import type { ProductRow, RunRow } from "@/db/schema";
import { readSchedule, readSetting } from "@/db/settings";
import {
  MAX_TIMES_PER_DAY,
  searchesPerDay,
  type Schedule,
} from "@/lib/schedule";
import { parseSpec, searchesPerRun } from "@/lib/spec";

/**
 * A safety net against a loop bug, not a budget policy: how often a product is
 * checked is what the schedule decides.
 *
 * Fifty is what the free plan answers within an hour, so a longer run would
 * only collect refusals. Products beyond it come first in the next run.
 */
export const MAX_SEARCHES_PER_RUN = 50;

/**
 * Pages one run opens for one product. Chosen: with more that is unclear the
 * product is described too loosely, and no page helps against that.
 */
export const MAX_PAGES = 10;

/** How many searches a specification takes, or none if it cannot be read. */
export function searchesFor(product: ProductRow): number {
  try {
    return searchesPerRun(parseSpec(product.specJson));
  } catch {
    // Its own screen reports it. One broken product must not take the rest.
    return 0;
  }
}

export const searchesForAll = (products: readonly ProductRow[]): number =>
  products.reduce((sum, product) => sum + searchesFor(product), 0);

/** On until somebody switches it off. */
export const opensPages = (db: AppDatabase): boolean =>
  readSetting(db, "pages")?.open ?? true;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Where the provider names no day. */
const A_MONTH = 30;

const runsPerDay = (schedule: Schedule): number =>
  schedule.kind === "times" ? schedule.times.length : MAX_TIMES_PER_DAY;

/**
 * How many pages a run may open to look up what is unclear.
 *
 * Each is a search nobody has asked for, out of the same allowance. So whatever
 * is planned until that is filled up again goes first, and one planned run
 * leaves the later ones their share of the rest.
 */
export function pagesAllowed(
  db: AppDatabase,
  products: readonly ProductRow[],
  trigger: RunRow["trigger"],
  env: Record<string, string | undefined>,
  now = new Date(),
): number {
  if (!opensPages(db)) return 0;
  const own = searchesForAll(products);
  const most = Math.max(
    0,
    Math.min(products.length * MAX_PAGES, MAX_SEARCHES_PER_RUN - own),
  );

  const quota = readQuota(db);
  if (quota === null) return most;

  const days =
    quota.renewsOn === null
      ? A_MONTH
      : Math.max(0, (Date.parse(quota.renewsOn) - now.getTime()) / DAY_MS);
  const runs = runsPerDay(readSchedule(db, env));
  const planned = selectActiveProducts(db).reduce(
    (sum, product) =>
      sum +
      days *
        searchesPerDay(
          {
            interval: product.searchInterval,
            searchesPerRun: searchesFor(product),
          },
          runs,
        ),
    0,
  );

  const spare = quota.searchesLeft - planned;
  const share =
    trigger === "manual" ? spare - own : spare / Math.max(1, days * runs);
  return Math.max(0, Math.min(most, Math.floor(share)));
}
