/**
 * The search-to-alert pipeline.
 *
 * This is the first place the components meet. Each was verified against
 * inputs its own tests constructed — whether the shape the filter accepts is
 * the shape the tables want has never been checked by anything until here.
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
import { and, eq } from "drizzle-orm";

import {
  findDecidedMatch,
  recordAcceptedOffer,
  selectActiveProducts,
} from "@/db/queries";
import { pricePoints, reviewItems, type ProductRow } from "@/db/schema";
import type { AppDatabase } from "@/db/index";
import { runAlertForProduct } from "@/lib/alert/run";
import {
  classifyOffer,
  describeUncertainty,
  type Classification,
  type RejectReason,
} from "@/lib/match/filter";
import { serializeUncertainReason } from "@/lib/match/reason";
import {
  RejectionTally,
  type RejectionCount,
} from "@/lib/match/rejectionTally";
import { parseCandidate, serializeCandidate } from "@/lib/review/candidate";
import type { NtfyDeps } from "@/lib/notify/ntfy";
import { offerKey } from "@/lib/offer-key";
import { toMinorUnits } from "@/lib/price/money";
import { resolveOfferForSpec, type UnitResolution } from "@/lib/price/unit";
import {
  SerpApiQuotaExhaustedError,
  type RawOffer,
} from "@/lib/search/serpapi";
import { parseSpec, type ProductSpec } from "@/lib/spec";

/**
 * A safety net against a loop bug, not a budget policy: how often a product is
 * checked is what the schedule decides.
 *
 * Fifty is what the free plan answers within an hour, so a longer run would
 * only collect refusals. Products beyond it come first in the next run.
 */
export const MAX_SEARCHES_PER_RUN = 50;

export type SearchFn = (query: string) => Promise<RawOffer[]>;

export interface PipelineDeps extends NtfyDeps {
  /** Injected so the pipeline's tests cannot spend quota. */
  search: SearchFn;
  maxSearches?: number;
  /** What to search, in this order. Every active product when left out. */
  products?: readonly ProductRow[];
  /** Told before each product, for whoever is watching. Counted from one. */
  onProduct?: (product: ProductRow, position: number, total: number) => void;
  /**
   * Asked before every product, never within one. Stopping in the middle would
   * leave prices written that nobody compared with the target.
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

function emptySummary(): RunSummary {
  return {
    searchesUsed: 0,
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
// Review items
// ---------------------------------------------------------------------------

/**
 * Whether this offer already has an unresolved question.
 *
 * Recognised by `offerKey`, as for `matches`. An offer without an address is
 * compared by merchant and title: good enough here, where the worst outcome is
 * one question standing for two listings that read the same.
 *
 * The candidate is read back out of its stored form rather than having columns
 * of its own — at this volume parsing a handful of rows is cheaper than a
 * migration.
 */
function hasOpenReviewFor(
  db: AppDatabase,
  productId: number,
  offer: RawOffer,
): boolean {
  const open = db
    .select({ candidateJson: reviewItems.candidateJson })
    .from(reviewItems)
    .where(
      and(eq(reviewItems.productId, productId), eq(reviewItems.status, "open")),
    )
    .all();

  return open.some((row) => {
    const asked = parseCandidate(row.candidateJson);
    if (asked === null) return false;
    return asked.url !== null && offer.url !== null
      ? offerKey(asked.url) === offerKey(offer.url)
      : asked.url === offer.url &&
          asked.merchant === offer.merchant &&
          asked.title === offer.rawTitle;
  });
}

/**
 * Puts an offer the filter could not decide in front of the user, once.
 *
 * No price point is written for it: an uncertain price is not comparable, and
 * storing it would put an uninterpretable number where the chart, the KPI row
 * and the alert all read.
 *
 * Returns whether a question was added.
 */
function askAbout(
  db: AppDatabase,
  product: ProductRow,
  offer: RawOffer,
  verdict: Classification,
  resolution: UnitResolution,
  now: Date,
): boolean {
  if (verdict.verdict !== "uncertain") return false;
  if (hasOpenReviewFor(db, product.id, offer)) return false;

  const reason = serializeUncertainReason(verdict.reason);

  db.insert(reviewItems)
    .values({
      productId: product.id,
      candidateJson: serializeCandidate({
        title: offer.rawTitle,
        price: offer.price,
        currency: offer.currency,
        merchant: offer.merchant,
        url: offer.url,
        secondHand: offer.secondHand,
        // The count this offer was judged against, so answering later uses
        // the same one. Null when the unit is what is in doubt.
        bundleCount:
          resolution.verdict === "resolved" ? resolution.bundleCount : null,
      }),
      // Both, deliberately. `question` is the wording the user was actually
      // shown and must survive later changes to the phrasing; the structured
      // reason is the part code can compare.
      question: describeUncertainty(verdict.reason),
      reasonRule: reason.rule,
      reasonDetail: reason.detail,
      status: "open",
      createdAt: now,
    })
    .run();
  return true;
}

// ---------------------------------------------------------------------------
// One offer
// ---------------------------------------------------------------------------

interface OfferOutcome {
  pricePoint: boolean;
  match: boolean;
  reviewItem: boolean;
  /** A repeat of an offer this run already recorded — seen, but not measured. */
  duplicate: boolean;
  /**
   * Why the filter turned this offer away, or null if it did not.
   *
   * A rejected offer is written nowhere, and that stays true — only the tally
   * changes. But the reason must not die in the branch that dropped the offer:
   * it is the only evidence distinguishing a product whose every offer is
   * being turned away from one nobody is selling. Without it, a specification
   * that matches nothing looks exactly like a product created five minutes
   * ago, on every screen, forever.
   */
  rejection: RejectReason | null;
  /**
   * Skipped because the user had already rejected it.
   *
   * Not a `rejection`: the two mean opposite things. A filter rejection may
   * indicate a specification that matches nothing; this is the system working
   * exactly as designed on a decision the user made deliberately.
   */
  decided: boolean;
}

/** What this run has already written for one product. Mutated on write. */
interface Recorded {
  offers: Set<string>;
  matches: Set<string>;
}

/**
 * Identifies an offer *within one run*, so the same listing returned by several
 * of a product's queries is measured once.
 *
 * The merchant is always part of it. The URL alone names a product page, and
 * two merchants selling the same thing share one: keyed by URL, the second —
 * possibly cheaper — price would be dropped as a repeat of the first.
 *
 * Without a URL the title stands in, **for this purpose only**: the question is
 * whether two results from the same provider seconds apart are the same
 * listing, not whether an offer seen today is the one seen yesterday. `matches`
 * needs the second guarantee and rightly refuses URL-less offers; this key must
 * never be reused there.
 */
function runScopedKey(offer: RawOffer): string {
  const listing = offer.url === null ? offer.rawTitle : offerKey(offer.url);
  return `${offer.merchant ?? ""}|${listing}`;
}

/**
 * Keeps the page an accepted offer was found on, once per run.
 *
 * Returns whether a row was written: several merchants can share the page, and
 * the summary counts rows, not offers.
 */
function recordMatch(
  db: AppDatabase,
  product: ProductRow,
  offer: RawOffer,
  now: Date,
  recorded: Recorded,
): boolean {
  // An offer with no URL has no stable identity, so the match table cannot
  // hold it.
  if (offer.url === null) return false;
  const key = offerKey(offer.url);
  if (recorded.matches.has(key)) return false;

  recordAcceptedOffer(db, {
    productId: product.id,
    url: offer.url,
    source: offer.merchant,
    lastSeen: now,
  });
  recorded.matches.add(key);
  return true;
}

function handleOffer(
  db: AppDatabase,
  product: ProductRow,
  spec: ProductSpec,
  offer: RawOffer,
  now: Date,
  recorded: Recorded,
): OfferOutcome {
  const outcome: OfferOutcome = {
    pricePoint: false,
    match: false,
    reviewItem: false,
    duplicate: false,
    rejection: null,
    decided: false,
  };

  // One measurement per offer per run, however many queries returned it.
  // Checked before the write paths and after nothing else: the offer was
  // still seen and is still counted as such — what it is not is a second
  // observation.
  const key = runScopedKey(offer);
  if (recorded.offers.has(key)) {
    outcome.duplicate = true;
    return outcome;
  }

  const known =
    offer.url === null ? null : findDecidedMatch(db, product.id, offer.url);

  // The user said no. Nothing the filter could conclude now changes that.
  if (known?.decision === "rejected") {
    outcome.decided = true;
    return outcome;
  }

  // Resolved ONCE. Resolving again for the insert would let the judged value
  // and the stored value diverge after any change to the resolution rules,
  // producing a price point whose bundle count contradicts the decision that
  // admitted it.
  const resolution = resolveOfferForSpec(spec, offer);
  const verdict: Classification = classifyOffer(
    spec,
    offer,
    resolution,
    product.currency,
  );

  // Applies to a known offer too. What stands behind an address changes: the
  // price drops to a deposit, the last new item is sold and a used one takes
  // its place. An acceptance that skipped the rules would record all of it.
  if (verdict.verdict === "reject") {
    // Nothing is written for the offer — the destination stays "nowhere".
    // Only the reason travels out, to be counted.
    outcome.rejection = verdict.reason;
    return outcome;
  }

  // The title is the better witness while it says something: it describes this
  // price, while a stored count answered an earlier one.
  const bundleCount =
    resolution.verdict === "resolved"
      ? resolution.bundleCount
      : (known?.bundleCount ?? null);

  // An acceptance on record settles what the filter leaves open, so an
  // answered question is not asked again and the offer keeps being measured.
  // Dropping it instead would open a gap in the price history starting the day
  // the user was helpful.
  if (
    offer.price !== null &&
    bundleCount !== null &&
    (verdict.verdict === "accept" || known !== null)
  ) {
    db.insert(pricePoints)
      .values({
        productId: product.id,
        timestamp: now,
        source: offer.merchant,
        url: offer.url,
        price: toMinorUnits(offer.price),
        currency: offer.currency ?? product.currency,
        rawTitle: offer.rawTitle,
        bundleCount,
        unresolvedReason: null,
      })
      .run();
    outcome.pricePoint = true;
    outcome.match = recordMatch(db, product, offer, now, recorded);
    recorded.offers.add(key);
    return outcome;
  }

  // A known offer without a price today: nothing to measure, nothing to ask.
  if (offer.price === null && known !== null) return outcome;

  outcome.reviewItem = askAbout(db, product, offer, verdict, resolution, now);
  return outcome;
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

  let spec: ProductSpec;
  try {
    spec = parseSpec(product.specJson);
  } catch (error) {
    // A stored specification that no longer validates is a product-level
    // failure, not a crash.
    summary.failures.push({
      productId: product.id,
      productTitle: product.title,
      message: error instanceof Error ? error.message : String(error),
    });
    return summary;
  }

  // Scoped to this product's run, on purpose. The rule is "one measurement
  // per observation", and an observation is bounded by the run — across runs,
  // appending is exactly what price history is for.
  const recorded: Recorded = { offers: new Set(), matches: new Set() };

  const outcome: ProductRunOutcome = {
    productId: product.id,
    searchesUsed: 0,
    offersSeen: 0,
    offersRejected: 0,
    offersDecided: 0,
    duplicatesSkipped: 0,
    pricePointsWritten: 0,
    reviewItemsCreated: 0,
    rejections: [],
  };
  const tally = new RejectionTally();
  summary.perProduct.push(outcome);

  for (const query of spec.searchQueries) {
    if (budget.used >= budget.max) {
      summary.budgetExhausted = true;
      break;
    }

    let offers: RawOffer[];
    try {
      // Every attempt counts against the ceiling, but only an answered search
      // is reported as spent: the provider charges for no failed one, and a
      // missing key never sends any.
      budget.used += 1;
      offers = await deps.search(query);
      summary.searchesUsed += 1;
      outcome.searchesUsed += 1;
    } catch (error) {
      summary.failures.push({
        productId: product.id,
        productTitle: product.title,
        query,
        message: error instanceof Error ? error.message : String(error),
      });
      // Every further search of this run would be refused the same way.
      if (error instanceof SerpApiQuotaExhaustedError) {
        budget.used = budget.max;
      }
      // One failing query leaves the product's remaining queries running.
      continue;
    }

    for (const offer of offers) {
      summary.offersSeen += 1;
      outcome.offersSeen += 1;
      const offerOutcome = handleOffer(db, product, spec, offer, now, recorded);

      if (offerOutcome.pricePoint) {
        summary.pricePointsCreated += 1;
        outcome.pricePointsWritten += 1;
      }
      if (offerOutcome.match) summary.matchesRecorded += 1;
      if (offerOutcome.reviewItem) {
        summary.reviewItemsCreated += 1;
        outcome.reviewItemsCreated += 1;
      }
      if (offerOutcome.duplicate) {
        summary.duplicatesSkipped += 1;
        outcome.duplicatesSkipped += 1;
      }
      if (offerOutcome.decided) outcome.offersDecided += 1;
      if (offerOutcome.rejection !== null) {
        outcome.offersRejected += 1;
        tally.add(offerOutcome.rejection);
      }
    }
  }

  outcome.rejections = tally.entries();

  // Once per product, after its writes: the alerting layer deduplicates per
  // product and reads history from the database, so a per-offer call would
  // evaluate an incomplete picture several times.
  try {
    const alert = await runAlertForProduct(db, product, now, deps);
    if (alert.sent) {
      summary.alertsSent += 1;
    } else if ("failed" in alert) {
      // A notification that did not get out is the one failure the user cannot
      // notice by themselves: its only symptom is silence, which is also what
      // a price above the target sounds like.
      summary.failures.push({
        productId: product.id,
        productTitle: product.title,
        message: `Alarm nicht zugestellt: ${alert.failed}`,
      });
    }
  } catch (error) {
    summary.failures.push({
      productId: product.id,
      productTitle: product.title,
      message: `Alarm fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}`,
    });
  }

  return summary;
}

// ---------------------------------------------------------------------------
// The run
// ---------------------------------------------------------------------------

function merge(into: RunSummary, from: RunSummary): void {
  into.searchesUsed += from.searchesUsed;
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
