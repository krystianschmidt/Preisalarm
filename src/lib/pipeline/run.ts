/**
 * The search-to-alert pipeline.
 *
 * For every product: ask its sources, have the assistant read what is new, put
 * everything on record, and announce the best price if it is owed.
 *
 * Two constraints are inherited rather than chosen:
 *
 *  - Searches are metered — SerpApi's free plan allows 250 a month and 50 an
 *    hour — so the budget is enforced across the RUN, not per product. Twelve
 *    products at three queries each spend a month's allowance within a week
 *    while every individual product behaves correctly.
 *  - External services fail unpredictably, so a failure is contained to the
 *    smallest scope that failed. A run that stops at the first problem would
 *    silently skip everything after it while appearing to have completed.
 */
import type { AppDatabase, DbExecutor } from "@/db/index";
import {
  recordSightings,
  retireUnseen,
  selectOffers,
  type Sighting,
} from "@/db/offers";
import { selectActiveProducts } from "@/db/queries";
import type { ProductRow } from "@/db/schema";
import { noteNews, selectFitting } from "@/lib/alert/news";
import { runAlertForProduct } from "@/lib/alert/run";
import type { OfferReader } from "@/lib/assistant/read-offers";
import { decideOffer } from "@/lib/match/decide";
import { modelOf } from "@/lib/match/model";
import {
  RejectionTally,
  type RejectionCount,
} from "@/lib/match/rejectionTally";
import type { NtfyDeps } from "@/lib/notify/ntfy";
import {
  listingKey,
  OFFER_ORIGINS,
  type OfferOrigin,
  type RawOffer,
} from "@/lib/search/offer";
import type { ProductPage } from "@/lib/search/product-page";
import { obstacleOf } from "@/lib/search/serpapi";
import type { Sources } from "@/lib/search/sources";
import { usedQueryOf, type ProductSpec } from "@/lib/spec";
import { contenderOf, weigh, type Contender } from "@/lib/weigh";

import { Finds } from "./finds";
import { Readings } from "./read";
import { adoptQuestions, settle } from "./settle";
import {
  loadStanding,
  readStanding,
  situationOf,
  type Standing,
} from "./situation";

/**
 * A safety net against a loop bug, not a budget policy: how often a product is
 * checked is what the schedule decides.
 *
 * Fifty is what the free plan answers within an hour, so a longer run would
 * only collect refusals. Products beyond it come first in the next run.
 */
export const MAX_SEARCHES_PER_RUN = 50;

export interface PipelineDeps extends NtfyDeps {
  /** Injected so the pipeline's tests cannot spend quota. */
  sources: Sources;
  /** The assistant. Left out while it is switched off: the rules decide. */
  read?: OfferReader | undefined;
  maxSearches?: number;
  /** What to search, in this order. Every active product when left out. */
  products?: readonly ProductRow[];
  /** Told before each product, for whoever is watching. Counted from one. */
  onProduct?: (product: ProductRow, position: number, total: number) => void;
  /**
   * Asked before every product, never within one. Stopping in the middle would
   * throw away what its searches have cost.
   */
  shouldStop?: () => boolean;
}

export interface RunFailure {
  productId: number;
  productTitle: string;
  /** Absent when the failure was not tied to a single query. */
  query?: string;
  message: string;
}

/**
 * What one run did with one product.
 *
 * The pipeline has always computed this — `runForProduct` returns a full
 * summary and `merge` folds it into the total one line later, after which
 * which product did what exists nowhere. That aggregation is precisely what
 * makes a product matching nothing invisible: the run's totals are healthy
 * because eleven other products were productive, and the twelfth reads on
 * every screen exactly like one created five minutes ago.
 */
export interface ProductRunOutcome {
  productId: number;
  searchesUsed: number;
  offersSeen: number;
  /** Turned away by the filter. */
  offersRejected: number;
  /** Skipped because the user had already rejected them — a different fact. */
  offersDecided: number;
  duplicatesSkipped: number;
  pricePointsWritten: number;
  reviewItemsCreated: number;
  /** Most frequent first. Empty when nothing was rejected. */
  rejections: RejectionCount[];
}

export interface RunSummary {
  searchesUsed: number;
  /** Asked and not answered. Nobody charges for them. */
  searchesFailed: number;
  /** What every further search would fail of as well. */
  obstacle: ReturnType<typeof obstacleOf>;
  offersSeen: number;
  pricePointsCreated: number;
  matchesRecorded: number;
  reviewItemsCreated: number;
  /**
   * Offers skipped because this run had already recorded them.
   *
   * Reported rather than silent: the behaviour introduced here is *not
   * writing something*, which is invisible by construction. A consistently
   * high number also says the product's queries overlap so much that the
   * extra ones buy little — a quota observation the summary is the right
   * place for.
   */
  duplicatesSkipped: number;
  alertsSent: number;
  /** No more searches: this run's ceiling, or the provider's allowance. */
  budgetExhausted: boolean;
  /** Ended early because the worker is shutting down. */
  stopped: boolean;
  /** Products the run did not reach, for either of these two reasons. */
  unprocessedProductIds: number[];
  failures: RunFailure[];
  /**
   * One entry per product the run **reached**, including the ones that
   * produced nothing.
   *
   * Deliberately disjoint from `unprocessedProductIds`: a product the budget
   * never got to has no entry rather than an entry of zeros, because zeros
   * would state that it was searched and found nothing — the one conclusion
   * this whole record exists to make reliable.
   */
  perProduct: ProductRunOutcome[];
}

export function emptySummary(): RunSummary {
  return {
    searchesUsed: 0,
    searchesFailed: 0,
    obstacle: null,
    offersSeen: 0,
    pricePointsCreated: 0,
    matchesRecorded: 0,
    reviewItemsCreated: 0,
    duplicatesSkipped: 0,
    alertsSent: 0,
    budgetExhausted: false,
    stopped: false,
    unprocessedProductIds: [],
    failures: [],
    perProduct: [],
  };
}

/** Mutable across the whole run — a per-product limit would not bound a run. */
interface Budget {
  used: number;
  readonly max: number;
}

// ---------------------------------------------------------------------------
// Looking
// ---------------------------------------------------------------------------

/** Asks one source, within the budget. Undefined when it gave no answer. */
type Ask = <T>(
  query: string,
  search: () => Promise<T>,
) => Promise<T | undefined>;

interface Question {
  origin: OfferOrigin;
  /** As it stands in the record of a failure. */
  query: string;
  search: () => Promise<RawOffer[]>;
}

/** What a product wants asked. Its page at Google comes after these. */
function questionsFor(spec: ProductSpec, sources: Sources): Question[] {
  const used = usedQueryOf(spec);
  const questions = spec.searchQueries.map((query): Question => ({
    origin: "shopping",
    query,
    search: () => sources.shopping(query),
  }));
  if (spec.sources.ebay) {
    questions.push({
      origin: "ebay",
      query: `eBay: ${used}`,
      search: () => sources.ebay({ query: used, condition: spec.condition }),
    });
  }
  if (spec.sources.classifieds) {
    questions.push({
      origin: "classifieds",
      query: `Kleinanzeigen: ${used}`,
      search: () => sources.classifieds(used),
    });
  }
  return questions;
}

/**
 * The offer whose page is opened for shops and shipping. Of one model it is the
 * one most people have rated, because that is where Google files the shops. Of
 * a kind of product it is the recommendation.
 */
function offerToOpen(
  standing: Standing,
  offers: readonly RawOffer[],
  readings: Readings,
): Contender | undefined {
  const { spec } = standing;
  const fitting = offers.flatMap((offer) => {
    if (offer.pageToken === null) return [];
    const reading = readings.of(offer);
    const decision = decideOffer(situationOf(standing, offer, reading, null));
    return decision.verdict === "match"
      ? (contenderOf(spec, offer, reading, decision.bundleCount) ?? [])
      : [];
  });

  return spec.type === "concrete"
    ? fitting.sort(
        (a, b) =>
          (b.offer.reviews ?? 0) - (a.offer.reviews ?? 0) || a.value - b.value,
      )[0]
    : weigh(spec, fitting)[0]?.contender;
}

/**
 * What the product of a page is called: by its model where the offer that led
 * there names one, or its shops name the same. Otherwise as Google calls it.
 */
function nameOnPage(
  { spec }: Standing,
  opened: Contender,
  page: ProductPage,
  listed: readonly RawOffer[],
  readings: Readings,
): string {
  if (opened.model !== null) return opened.model.name;
  const names = new Map(
    listed.flatMap((offer) => {
      const model = modelOf(spec, offer, readings.of(offer));
      return model === null ? [] : [[model.key, model.name] as const];
    }),
  );
  const [only] = names.values();
  return only !== undefined && names.size === 1 ? only : page.title;
}

interface Found {
  sightings: Sighting[];
  seen: number;
  repeats: number;
  /** Whose earlier offers are gone if they were not among these. */
  complete: ReadonlySet<OfferOrigin>;
}

/** Everything one run finds out about a product. Writes nothing. */
async function lookFor(
  db: AppDatabase,
  standing: Standing,
  { sources, read }: PipelineDeps,
  ask: Ask,
  fail: (message: string) => void,
): Promise<Found> {
  const { product, spec } = standing;
  const finds = new Finds();
  const unanswered = new Set<OfferOrigin>();

  for (const { origin, query, search } of questionsFor(spec, sources)) {
    const found = await ask(query, search);
    if (found === undefined) unanswered.add(origin);
    else if (origin === "ebay") finds.addFromEbay(found);
    else finds.add(found);
  }

  const earlier = selectOffers(db, product.id);
  finds.recall(earlier.map(({ offer }) => offer));

  const readings = new Readings(standing, earlier);
  const readAll = async () => {
    if (read === undefined) return;
    const problem = await readings.complete(finds.offers, read);
    if (problem !== null) {
      fail(`Die KI-Hilfe hat nicht alles gelesen: ${problem}`);
    }
  };
  await readAll();

  if (spec.sources.stores) {
    const opened = offerToOpen(standing, finds.offers, readings);
    const token = opened?.offer.pageToken;
    // Nothing that fits is nothing to open. After a failed search it is not
    // known whether something does.
    if (opened === undefined || token == null) {
      if (unanswered.has("shopping")) unanswered.add("stores");
    } else {
      const page = await ask("Händlerseite", () => sources.productPage(token));
      if (page === undefined) unanswered.add("stores");
      const stores = finds.addStores(
        page?.stores ?? [],
        (offer) =>
          spec.type === "concrete" ||
          offer === opened.offer ||
          (opened.model !== null &&
            opened.model.key === modelOf(spec, offer, readings.of(offer))?.key),
      );
      await readAll();

      // Of a kind of product the page also says which offers are of one model.
      if (page != null && spec.type === "category") {
        const keys = [listingKey(opened.offer), ...stores];
        const listed = finds.offers.filter((offer) =>
          keys.includes(listingKey(offer)),
        );
        finds.fileUnder(
          nameOnPage(standing, opened, page, listed, readings),
          keys,
        );
      }
    }
  }

  return {
    sightings: finds.offers.map((offer) => readings.sighting(offer)),
    seen: finds.seen,
    repeats: finds.repeats,
    complete: new Set(
      OFFER_ORIGINS.filter((origin) => !unanswered.has(origin)),
    ),
  };
}

// ---------------------------------------------------------------------------
// Recording
// ---------------------------------------------------------------------------

/**
 * Puts what was found on record and settles it.
 *
 * In one transaction, and by the product as it is now: it may have been edited
 * or answered about while the searches ran. Null when it was deleted.
 */
function record(
  tx: DbExecutor,
  productId: number,
  found: Found,
  seenAt: Date,
  summary: RunSummary,
): ProductRow | null {
  const standing = readStanding(tx, productId);
  if (standing === null) return null;
  const { product, spec } = standing;

  adoptQuestions(tx, productId);
  const fittedBefore = selectFitting(tx, product, spec);
  recordSightings(tx, productId, found.sightings, seenAt);
  retireUnseen(tx, productId, found.complete, seenAt);
  const { offers, pricePoints, questions } = settle(tx, standing, seenAt);

  const outcome: ProductRunOutcome = {
    productId,
    searchesUsed: summary.searchesUsed,
    offersSeen: found.seen,
    offersRejected: 0,
    offersDecided: 0,
    duplicatesSkipped: found.repeats,
    pricePointsWritten: pricePoints,
    reviewItemsCreated: questions,
    rejections: [],
  };
  const tally = new RejectionTally();
  const seen = new Set(found.sightings.map(({ offer }) => listingKey(offer)));
  noteNews(tx, product, spec, fittedBefore, seen);
  for (const { row, decision } of offers) {
    if (!seen.has(row.key)) continue;
    if (decision.verdict === "match") summary.matchesRecorded += 1;
    if (decision.verdict === "excluded") outcome.offersDecided += 1;
    if (decision.verdict === "rejected") {
      outcome.offersRejected += 1;
      tally.add(decision.reason);
    }
  }
  outcome.rejections = tally.entries();

  summary.offersSeen = found.seen;
  summary.duplicatesSkipped = found.repeats;
  summary.pricePointsCreated = pricePoints;
  summary.reviewItemsCreated = questions;
  summary.perProduct.push(outcome);
  return product;
}

// ---------------------------------------------------------------------------
// One product
// ---------------------------------------------------------------------------

export async function runPipelineForProduct(
  db: AppDatabase,
  product: ProductRow,
  deps: PipelineDeps,
  budget: Budget = { used: 0, max: deps.maxSearches ?? MAX_SEARCHES_PER_RUN },
): Promise<RunSummary> {
  const summary = emptySummary();
  const now = new Date();

  const fail = (error: unknown, query?: string) => {
    summary.failures.push({
      productId: product.id,
      productTitle: product.title,
      ...(query === undefined ? {} : { query }),
      message: error instanceof Error ? error.message : String(error),
    });
  };

  const ask: Ask = async (query, search) => {
    if (budget.used >= budget.max) {
      summary.budgetExhausted = true;
      return undefined;
    }
    try {
      // Every attempt counts against the ceiling, but only an answered search
      // is reported as spent: the provider charges for no failed one, and a
      // missing key never sends any.
      budget.used += 1;
      const answer = await search();
      summary.searchesUsed += 1;
      return answer;
    } catch (error) {
      // One failing query leaves the product's remaining queries running.
      fail(error, query);
      summary.searchesFailed += 1;
      summary.obstacle ??= obstacleOf(error);
      // Every further search of this run would be refused the same way.
      if (summary.obstacle === "quota") budget.used = budget.max;
      return undefined;
    }
  };

  let current: ProductRow | null;
  try {
    // Fails for a stored specification that no longer validates. That is this
    // product's failure and nobody else's.
    const standing = loadStanding(db, product);
    const found = await lookFor(db, standing, deps, ask, fail);
    current = db.transaction((tx) =>
      record(tx, product.id, found, now, summary),
    );
  } catch (error) {
    fail(error);
    return summary;
  }
  if (current === null) return summary;

  // Once per product, after its writes: the alerting layer deduplicates per
  // product and reads history from the database, so a per-offer call would
  // evaluate an incomplete picture several times.
  try {
    const alert = await runAlertForProduct(db, current, now, deps);
    if (alert.sent) {
      summary.alertsSent += 1;
    } else if ("failed" in alert) {
      // A notification that did not get out is the one failure the user cannot
      // notice by themselves: its only symptom is silence, which is also what
      // a price above the target sounds like.
      fail(`Alarm nicht zugestellt: ${alert.failed}`);
    }
  } catch (error) {
    fail(
      `Alarm fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  return summary;
}

// ---------------------------------------------------------------------------
// The run
// ---------------------------------------------------------------------------

function merge(into: RunSummary, from: RunSummary): void {
  into.searchesUsed += from.searchesUsed;
  into.searchesFailed += from.searchesFailed;
  into.obstacle ??= from.obstacle;
  into.offersSeen += from.offersSeen;
  into.pricePointsCreated += from.pricePointsCreated;
  into.matchesRecorded += from.matchesRecorded;
  into.reviewItemsCreated += from.reviewItemsCreated;
  into.duplicatesSkipped += from.duplicatesSkipped;
  into.alertsSent += from.alertsSent;
  into.budgetExhausted ||= from.budgetExhausted;
  into.failures.push(...from.failures);
  // Appended, not folded. Folding these away is the defect this change exists
  // to undo; the totals above are still derived from the same values, so the
  // report and the record cannot disagree about one run.
  into.perProduct.push(...from.perProduct);
}

/** Processes the given products, or every active one. */
export async function runPipeline(
  db: AppDatabase,
  deps: PipelineDeps,
): Promise<RunSummary> {
  const summary = emptySummary();
  const budget: Budget = {
    used: 0,
    max: deps.maxSearches ?? MAX_SEARCHES_PER_RUN,
  };

  const products = deps.products ?? selectActiveProducts(db);

  for (const [index, product] of products.entries()) {
    const stopped = deps.shouldStop?.() ?? false;

    if (stopped || budget.used >= budget.max) {
      // A truncated run must never look like a complete one.
      if (stopped) summary.stopped = true;
      else summary.budgetExhausted = true;
      summary.unprocessedProductIds.push(
        ...products.slice(index).map((p) => p.id),
      );
      break;
    }

    deps.onProduct?.(product, index + 1, products.length);

    try {
      merge(summary, await runPipelineForProduct(db, product, deps, budget));
    } catch (error) {
      // One failing product leaves the run's remaining products running.
      summary.failures.push({
        productId: product.id,
        productTitle: product.title,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return summary;
}
