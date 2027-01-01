/**
 * The search-to-alert pipeline.
 *
 * For every product: ask its sources, have the assistant read what is new, look
 * up what is unclear and what is cheapest, put everything on record, and
 * announce the best price if it is owed.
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
  answerKey,
  recordSightings,
  retireUnseen,
  selectOffers,
  type Sighting,
} from "@/db/offers";
import { selectActiveProducts } from "@/db/queries";
import type { ProductRow } from "@/db/schema";
import { noteNews, selectWanted } from "@/lib/alert/news";
import { runAlertForProduct } from "@/lib/alert/run";
import type { OfferReader } from "@/lib/assistant/read-offers";
import { decideOffer } from "@/lib/match/decide";
import { modelOf } from "@/lib/match/model";
import {
  RejectionTally,
  type RejectionCount,
} from "@/lib/match/rejectionTally";
import type { NtfyDeps } from "@/lib/notify/ntfy";
import type { UsualPrice } from "@/lib/price/usual";
import {
  listingKey,
  NOTHING_THERE,
  OFFER_ORIGINS,
  type OfferOrigin,
  type OfferPage,
  type RawOffer,
} from "@/lib/search/offer";
import { pageOf, type ProductPage } from "@/lib/search/product-page";
import { obstacleOf } from "@/lib/search/serpapi";
import type { Sources } from "@/lib/search/sources";
import { usedQueryOf, type ProductSpec } from "@/lib/spec";
import { contenderOf, weigh, type Contender } from "@/lib/weigh";

import { MAX_SEARCHES_PER_RUN } from "./allowance";
import { Finds } from "./finds";
import { isUnclear, lookAtPages, pageOfOffer, type OpenPage } from "./look";
import { Readings } from "./read";
import { adoptQuestions, settle } from "./settle";
import {
  loadStanding,
  readStanding,
  situationOf,
  usualPriceFor,
  type Standing,
} from "./situation";

export interface PipelineDeps extends NtfyDeps {
  /** Injected so the pipeline's tests cannot spend quota. */
  sources: Sources;
  /** The assistant. Left out while it is switched off: the rules decide. */
  read?: OfferReader | undefined;
  maxSearches?: number;
  /** Pages it may open to look something up. None when left out. */
  maxPages?: number;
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
  /** The pages it has opened included. */
  searchesUsed: number;
  /** Opened to look up what a title leaves open. */
  pagesOpened: number;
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
    pagesOpened: 0,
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

/** Mutable across the whole run: a per-product limit would not bound a run. */
interface Budget {
  used: number;
  readonly max: number;
  /** Pages that may still be opened. */
  pages: number;
}

const budgetOf = ({ maxSearches, maxPages }: PipelineDeps): Budget => ({
  used: 0,
  max: maxSearches ?? MAX_SEARCHES_PER_RUN,
  pages: maxPages ?? 0,
});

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

/** The offers that fit, going by what is known so far. */
function fittingAmong(
  standing: Standing,
  offers: readonly RawOffer[],
  readings: Readings,
  usual: UsualPrice,
): Contender[] {
  return offers.flatMap((offer) => {
    const reading = readings.of(offer);
    const decision = decideOffer(situationOf(standing, offer, reading, usual));
    return decision.verdict === "match"
      ? (contenderOf(standing.spec, offer, reading, decision.bundleCount) ?? [])
      : [];
  });
}

/**
 * The offer whose page is opened for shops and shipping. Of one model it is the
 * one most people have rated, because that is where Google files the shops. Of
 * a kind of product it is the recommendation.
 */
function offerToOpen(
  spec: ProductSpec,
  fitting: readonly Contender[],
): Contender | undefined {
  const known = fitting.filter(({ offer }) => offer.pageToken !== null);
  return spec.type === "concrete"
    ? known.sort(
        (a, b) =>
          (b.offer.reviews ?? 0) - (a.offer.reviews ?? 0) || a.value - b.value,
      )[0]
    : weigh(spec, known)[0]?.contender;
}

/**
 * The cheapest offer, while it is only the assistant's reading of its title
 * that speaks for it. Null where its page has been looked at, where the user
 * has said that it fits, and where the rules alone have judged it: they found
 * what they ask for.
 */
function cheapestUnchecked(
  { answers }: Standing,
  fitting: readonly Contender[],
): RawOffer | null {
  const [cheapest] = [...fitting].sort((a, b) => a.value - b.value);
  return cheapest === undefined ||
    cheapest.reading === null ||
    cheapest.offer.page !== null ||
    answers.has(answerKey(cheapest.offer))
    ? null
    : cheapest.offer;
}

/**
 * How many of the cheapest offers are checked in one run. Chosen: where three
 * in a row turn out to be something else, the next run goes on with the fourth.
 */
const MAX_CHECKS = 3;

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

/** What a product's run may use, within the budget. */
interface Means {
  ask: Ask;
  open: OpenPage;
  fail: (message: string) => void;
}

/** Everything one run finds out about a product. Writes nothing. */
async function lookFor(
  db: AppDatabase,
  standing: Standing,
  { sources, read }: PipelineDeps,
  { ask, open, fail }: Means,
  now: Date,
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
  /** The assistant, until it fails. What is left is read by the next run. */
  let reader = read;
  const readAll = async () => {
    if (reader === undefined) return;
    const problem = await readings.complete(finds.offers, reader);
    if (problem !== null) {
      reader = undefined;
      fail(`Die KI-Hilfe hat nicht alles gelesen: ${problem}`);
    }
  };
  await readAll();

  // What a title leaves open mostly stands on the page. Somebody is asked only
  // about what is still unclear then.
  const usual = usualPriceFor(standing, earlier, now);
  const unclear = () =>
    finds.offers.filter(
      (offer) =>
        offer.page === null &&
        isUnclear(standing, offer, readings.of(offer), usual),
    );
  /** Google's pages, as far as this run has opened them. */
  const pages = new Map<string, ProductPage>();
  const lookAt = async (offers: readonly RawOffer[]) => {
    const found = await lookAtPages(offers, open, sources, pages);
    for (const [key, page] of found) finds.note(key, page ?? NOTHING_THERE);
    return found.size > 0;
  };
  await lookAt(unclear());
  await readAll();

  const fitting = () => fittingAmong(standing, finds.offers, readings, usual);
  /** What the page with the shops says, by the key of the offer. */
  const listed = new Map<string, OfferPage>();

  if (spec.sources.stores) {
    const opened = offerToOpen(spec, fitting());
    const token = opened?.offer.pageToken;
    // Nothing that fits is nothing to open. After a failed search it is not
    // known whether something does.
    if (opened === undefined || token == null) {
      if (unanswered.has("shopping")) unanswered.add("stores");
    } else {
      const page =
        pages.get(pageOfOffer(opened.offer)) ??
        (await ask("Händlerseite", () => sources.productPage(token)));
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

      if (page != null) {
        pages.set(pageOfOffer(opened.offer), page);
        const keys = new Set([listingKey(opened.offer), ...stores]);
        const shown = finds.offers.filter((offer) =>
          keys.has(listingKey(offer)),
        );
        for (const offer of shown) {
          listed.set(listingKey(offer), pageOf(offer, page));
        }
        // It is open, so what it says about unclear ones costs nothing.
        for (const offer of unclear()) {
          const said = listed.get(listingKey(offer));
          if (said !== undefined) finds.note(listingKey(offer), said);
        }
        await readAll();

        // Of a kind of product it also says which offers are of one model.
        if (spec.type === "category") {
          finds.fileUnder(nameOnPage(standing, opened, page, shown, readings), [
            ...keys,
          ]);
        }
      }
    }
  }

  // The cheapest price is the one somebody goes by. A title that fits may stand
  // above a description that does not, so that one is read before it counts.
  for (let checks = 0; checks < MAX_CHECKS; checks += 1) {
    const offer = cheapestUnchecked(standing, fitting());
    if (offer === null) break;
    const said = listed.get(listingKey(offer));
    if (said !== undefined) finds.note(listingKey(offer), said);
    else if (!(await lookAt([offer]))) break;
    await readAll();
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
  const wantedBefore = selectWanted(tx, product, spec);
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
  noteNews(tx, product, spec, wantedBefore, seen);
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
  budget: Budget = budgetOf(deps),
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

  const open: OpenPage = async (search) => {
    if (budget.pages <= 0 || budget.used >= budget.max) return undefined;
    budget.pages -= 1;
    const page = await ask("Angebotsseite", search);
    if (page !== undefined) summary.pagesOpened += 1;
    return page;
  };

  let current: ProductRow | null;
  try {
    // Fails for a stored specification that no longer validates. That is this
    // product's failure and nobody else's.
    const standing = loadStanding(db, product);
    const found = await lookFor(db, standing, deps, { ask, open, fail }, now);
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
  into.pagesOpened += from.pagesOpened;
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
  const budget = budgetOf(deps);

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
