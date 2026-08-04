/**
 * The search-to-alert pipeline.
 *
 * This is the first place the components meet. Each was verified against
 * inputs its own tests constructed — whether the shape the filter accepts is
 * the shape the tables want has never been checked by anything until here.
 *
 * Two constraints are inherited rather than chosen:
 *
 *  - Searches cost real money against a ~100/month free tier, so the budget is
 *    enforced across the RUN, not per product. Twelve products at three
 *    queries each is over a third of the monthly allowance while every
 *    individual product behaves correctly.
 *  - External services fail unpredictably, so a failure is contained to the
 *    smallest scope that failed. A run that stops at the first problem would
 *    silently skip everything after it while appearing to have completed.
 */
import { and, eq } from "drizzle-orm";

import { findDecidedMatch, upsertMatch } from "@/db/queries";
import { pricePoints, reviewItems, type ProductRow } from "@/db/schema";
import type { AppDatabase } from "@/db/index";
import { runAlertForProduct } from "@/lib/alert/run";
import {
  classifyOffer,
  describeClassification,
  type Classification,
  type RejectReason,
} from "@/lib/match/filter";
import { serializeUncertainReason } from "@/lib/match/reason";
import {
  RejectionTally,
  type RejectionCount,
} from "@/lib/match/rejectionTally";
import { serializeCandidate } from "@/lib/review/candidate";
import type { NtfyDeps } from "@/lib/notify/ntfy";
import { toMinorUnits } from "@/lib/price/money";
import { resolveOfferForSpec } from "@/lib/price/unit";
import type { RawOffer } from "@/lib/search/serpapi";
import { parseSpec, type ProductSpec } from "@/lib/spec";
import { selectActiveProducts } from "@/db/queries";

/**
 * A safety net against a loop bug, not a budget policy.
 *
 * The monthly free tier is about 100 searches; a single fuzzy specification
 * generates three queries per run. The real question — how often each product
 * should be checked — is the frequency decision the concept left open and this
 * module does not answer.
 */
export const MAX_SEARCHES_PER_RUN = 20;

export type SearchFn = (query: string) => Promise<RawOffer[]>;

export interface PipelineDeps extends NtfyDeps {
  /** Injected so the pipeline's tests cannot spend quota. */
  search: SearchFn;
  maxSearches?: number;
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
  budgetExhausted: boolean;
  /** Products skipped because the budget ran out before reaching them. */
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
 * Identity is the offer URL, inheriting the same stability question already
 * recorded for `matches`: if URLs carry per-request tokens, both degrade to no
 * deduplication at all. Resolvable only against a real captured response.
 *
 * The URL is read back out of the stored candidate rather than living in its
 * own column — that would be a schema change, and at this volume parsing a
 * handful of rows is cheaper than a migration.
 */
function hasOpenReviewFor(
  db: AppDatabase,
  productId: number,
  offerUrl: string | null,
): boolean {
  if (offerUrl === null) return false;

  const open = db
    .select({ candidateJson: reviewItems.candidateJson })
    .from(reviewItems)
    .where(
      and(eq(reviewItems.productId, productId), eq(reviewItems.status, "open")),
    )
    .all();

  return open.some((row) => {
    try {
      const candidate = JSON.parse(row.candidateJson) as { url?: unknown };
      return candidate.url === offerUrl;
    } catch {
      return false;
    }
  });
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

/**
 * Identifies an offer *within one run*, so the same listing returned by several
 * of a product's queries is measured once.
 *
 * The URL is the identity when there is one. Without it, merchant and title
 * together are enough **for this purpose only**: the question is whether two
 * results from the same provider seconds apart are the same listing, not
 * whether an offer seen today is the one seen yesterday. `matches` needs the
 * second guarantee and rightly refuses URL-less offers; this key must never be
 * reused there.
 *
 * Null when there is nothing to key on at all, in which case the offer is
 * recorded — a missed deduplication is better than merging two unknowns.
 */
function runScopedKey(offer: RawOffer): string | null {
  if (offer.url !== null) return offer.url;
  if (offer.merchant === null && offer.rawTitle === null) return null;
  return `${offer.merchant ?? ""}|${offer.rawTitle ?? ""}`;
}

/**
 * An offer the user confirmed, seen again.
 *
 * It keeps producing price points. Suppressing the question but dropping the
 * measurement would answer the queue's problem by opening a hole in the price
 * history — the confirmation would silence the system rather than teach it,
 * and the chart would show a gap starting the day the user was helpful.
 *
 * A count the user supplied wins over re-resolving: the unit was unresolvable
 * once and will be unresolvable again, so without it the offer could never be
 * recorded at all.
 */
function recordConfirmedOffer(
  db: AppDatabase,
  product: ProductRow,
  spec: ProductSpec,
  offer: RawOffer,
  decided: { bundleCount: number | null },
  now: Date,
  outcome: OfferOutcome,
): OfferOutcome {
  if (offer.price === null) return outcome;

  let bundleCount = decided.bundleCount;
  if (bundleCount === null) {
    const resolution = resolveOfferForSpec(spec, offer);
    if (resolution.verdict !== "resolved") return outcome;
    bundleCount = resolution.bundleCount;
  }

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

  if (offer.url !== null) {
    upsertMatch(db, {
      productId: product.id,
      url: offer.url,
      source: offer.merchant,
      lastSeen: now,
      decision: "accepted",
    });
    outcome.match = true;
  }

  return outcome;
}

function handleOffer(
  db: AppDatabase,
  product: ProductRow,
  spec: ProductSpec,
  offer: RawOffer,
  now: Date,
  /** Offers this product-run has already recorded. Mutated on write. */
  recorded: Set<string>,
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
  if (key !== null && recorded.has(key)) {
    outcome.duplicate = true;
    return outcome;
  }

  // A decision the user already made outranks anything the filter would
  // conclude now. Checked before classifying, not after: re-deciding an
  // answered offer and then discarding the verdict would still let a changed
  // rule turn an accepted offer into a rejected one behind the user's back.
  const decided =
    offer.url === null ? null : findDecidedMatch(db, product.id, offer.url);

  if (decided !== null) {
    if (decided.decision === "rejected") {
      outcome.decided = true;
      return outcome;
    }

    const confirmed = recordConfirmedOffer(
      db,
      product,
      spec,
      offer,
      decided,
      now,
      outcome,
    );
    if (confirmed.pricePoint && key !== null) recorded.add(key);
    return confirmed;
  }

  // Resolved ONCE. Resolving again for the insert would let the judged value
  // and the stored value diverge after any change to the resolution rules,
  // producing a price point whose bundle count contradicts the decision that
  // admitted it.
  const resolution = resolveOfferForSpec(spec, offer);
  const verdict: Classification = classifyOffer(spec, offer, resolution);

  if (verdict.verdict === "reject") {
    // Nothing is written for the offer — the destination stays "nowhere".
    // Only the reason travels out, to be counted.
    outcome.rejection = verdict.reason;
    return outcome;
  }

  if (verdict.verdict === "uncertain") {
    // No price point: an uncertain price is not comparable, and storing it
    // would put an uninterpretable number where the chart, the KPI row and
    // the alert all read.
    if (hasOpenReviewFor(db, product.id, offer.url)) return outcome;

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
          // The count this offer was judged against, so answering later uses
          // the same one. Null when the unit is what is in doubt.
          bundleCount:
            resolution.verdict === "resolved" ? resolution.bundleCount : null,
        }),
        // Both, deliberately. `question` is the wording the user was actually
        // shown and must survive later changes to the phrasing; the structured
        // reason is the part code can compare.
        question: describeClassification(verdict),
        reasonRule: reason.rule,
        reasonDetail: reason.detail,
        status: "open",
        createdAt: now,
      })
      .run();

    outcome.reviewItem = true;
    return outcome;
  }

  // Accepted. The filter escalates an unresolved unit, so a resolution here is
  // always resolved — which is why no price point this pipeline writes ever
  // carries an unresolved reason.
  if (resolution.verdict !== "resolved" || offer.price === null) return outcome;

  db.insert(pricePoints)
    .values({
      productId: product.id,
      timestamp: now,
      source: offer.merchant,
      url: offer.url,
      price: toMinorUnits(offer.price),
      currency: offer.currency ?? product.currency,
      rawTitle: offer.rawTitle,
      bundleCount: resolution.bundleCount,
      unresolvedReason: null,
    })
    .run();
  outcome.pricePoint = true;
  if (key !== null) recorded.add(key);

  // An offer with no URL has no stable identity, so the match table cannot
  // hold it.
  if (offer.url !== null) {
    upsertMatch(db, {
      productId: product.id,
      url: offer.url,
      source: offer.merchant,
      lastSeen: now,
      decision: "accepted",
    });
    outcome.match = true;
  }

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
  const recorded = new Set<string>();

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
      budget.used += 1;
      summary.searchesUsed += 1;
      outcome.searchesUsed += 1;
      offers = await deps.search(query);
    } catch (error) {
      // One failing query leaves the product's remaining queries running.
      summary.failures.push({
        productId: product.id,
        productTitle: product.title,
        query,
        message: error instanceof Error ? error.message : String(error),
      });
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
    const alert = await runAlertForProduct(db, product, deps);
    if (alert.sent) summary.alertsSent += 1;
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

/**
 * Processes every active product.
 *
 * Paused products are excluded before anything is spent — a search is a
 * metered resource and a paused product is one the user asked the system to
 * stop working on.
 */
export async function runPipeline(
  db: AppDatabase,
  deps: PipelineDeps,
): Promise<RunSummary> {
  const summary = emptySummary();
  const budget: Budget = {
    used: 0,
    max: deps.maxSearches ?? MAX_SEARCHES_PER_RUN,
  };

  const products = selectActiveProducts(db);

  for (const [index, product] of products.entries()) {
    if (budget.used >= budget.max) {
      // A truncated run must never look like a complete one.
      summary.budgetExhausted = true;
      summary.unprocessedProductIds.push(
        ...products.slice(index).map((p) => p.id),
      );
      break;
    }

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
