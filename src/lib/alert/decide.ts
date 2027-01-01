/**
 * Deciding whether what a run found warrants a message, and about what.
 *
 * Pure: product, specification, history in — verdict out. No database, no
 * clock, no network. The caller supplies the history, which is what makes the
 * deduplication rule testable without either.
 *
 * The interesting part is not the comparison with the target. It is that a run
 * repeated daily must not re-announce the same standing offer. The detail
 * screen promises „nur einmal, bis der Preis wieder über das Ziel steigt“;
 * what that means is defined here.
 *
 * Everything here reasons about **runs**, never about single price points. One
 * run records many offers under one timestamp; what counts is the cheapest one
 * the target can be compared with, see `src/lib/price/observations.ts`.
 */
import {
  isPriced,
  observePrices,
  sameObservation,
  type BestOffer,
  type MeasuredPoint,
  type PricedObservation,
} from "@/lib/price/observations";
import { medianOf } from "@/lib/price/usual";
import type { PriceThreshold, ProductSpec } from "@/lib/spec";

import type { AlertKind, AlertMode } from "./kinds";

export type NotOwedReason =
  | "inactive"
  | "alerts-disabled"
  | "no-threshold"
  | "not-measured"
  | "unresolved-unit"
  | "above-target"
  | "already-announced";

export interface HistoryPoint extends MeasuredPoint {
  id: number;
}

/** What earlier runs say about a price. Null while there are too few. */
export interface PriceContext {
  /** What it usually cost lately. */
  usual: number | null;
  /** The lowest price before, where this one is clearly below it. */
  lowestBefore: number | null;
}

export interface OwedAlert<
  P extends HistoryPoint = HistoryPoint,
> extends PriceContext {
  owed: true;
  kind: AlertKind;
  /**
   * The cheapest offer this run measured. Null only where there is nothing to
   * tell but advertisements, which are never measured.
   */
  best: BestOffer<P> | null;
  /** What it was compared with, so the caller cannot re-read another one. */
  threshold: PriceThreshold | null;
}

export type AlertDecision<P extends HistoryPoint = HistoryPoint> =
  OwedAlert<P> | { owed: false; reason: NotOwedReason };

export interface AlertDecisionInput<P extends HistoryPoint = HistoryPoint> {
  product: {
    status: "active" | "paused" | "done";
    alertsEnabled: boolean;
    alertMode: AlertMode;
    alertOnLow: boolean;
    alertOnFall: number | null;
  };
  spec: ProductSpec;
  /** Price history oldest first, including what the run just recorded. */
  history: readonly P[];
  /**
   * When the run being evaluated took its measurements.
   *
   * Named rather than inferred from the newest point, because a run may record
   * nothing at all. The newest point then belongs to an earlier run, and
   * announcing it would present a price nobody checked today as today's.
   */
  measuredAt: Date;
  /** Price-point ids that already produced an alert. */
  alertedPricePointIds: ReadonlySet<number>;
  /**
   * How many offers newly fit and are still to be told about. For a product
   * that reports its target alone these are advertisements within it.
   */
  untold: number;
}

type Priced = PricedObservation<HistoryPoint>;

const wasAnnounced = ({ points }: Priced, announced: ReadonlySet<number>) =>
  points.some(({ id }) => announced.has(id));

/**
 * Whether the announcement for the current stretch at or below a limit is
 * spent.
 *
 * Walks back from this run to the last one whose best price was ABOVE it. If
 * any offer in between was already alerted, the good news has been delivered
 * and nothing new has happened — even when a different merchant is the
 * cheapest today.
 *
 * Derived rather than stored as a flag on purpose: a flag needs something to
 * reset it, and whatever resets it becomes a second place the rule lives. This
 * way "survives a restart" is true by construction.
 */
function announcementAlreadySpent(
  upToNow: readonly Priced[],
  limit: number,
  announced: ReadonlySet<number>,
): boolean {
  for (const past of [...upToNow].reverse()) {
    // The price rose above it — everything before this belongs to an earlier
    // stretch, and the previous announcement is spent.
    if (past.best.value > limit) return false;
    if (wasAnnounced(past, announced)) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// What a price is compared with besides the target. Chosen, not measured.
// ---------------------------------------------------------------------------

const DAY_MS = 86_400_000;

/** Before that, every second price is the lowest ever. */
const ENOUGH_RUNS = 5;
const ENOUGH_MS = 5 * DAY_MS;

/** Over how long the usual price is taken. */
const LATELY_MS = 30 * DAY_MS;

/** A new low has to be this much lower. A cent less is no news. */
const CLEARLY_LOWER = 0.98;

/** Whether the first `count` of these runs say anything about one at `at`. */
function sayEnough(runs: readonly Priced[], count: number, at: Date): boolean {
  const first = runs[0];
  return (
    first !== undefined &&
    count >= ENOUGH_RUNS &&
    at.getTime() - first.at.getTime() >= ENOUGH_MS
  );
}

/** What the runs before the last one of these usually found. */
function usualPrice(upToNow: readonly Priced[]): number | null {
  const now = upToNow.at(-1)?.at;
  if (now === undefined) return null;
  const earlier = upToNow
    .slice(0, -1)
    .filter(({ at }) => now.getTime() - at.getTime() <= LATELY_MS);
  return sayEnough(earlier, earlier.length, now)
    ? medianOf(earlier.map(({ best }) => best.value))
    : null;
}

/**
 * The low the price is at, if it is one: the lowest price before it, and the
 * runs since it was set.
 *
 * Compared with the low before that one, not with the day before: a price that
 * falls by one percent a day gets clearly lower, and never does from one day to
 * the next.
 */
function standingLow(
  upToNow: readonly Priced[],
): { before: number; since: readonly Priced[] } | null {
  let low: { index: number; value: number; before: number } | null = null;
  let reference = Number.POSITIVE_INFINITY;
  let lowest = Number.POSITIVE_INFINITY;

  for (const [index, { at, best }] of upToNow.entries()) {
    const { value } = best;
    if (!sayEnough(upToNow, index, at)) {
      reference = Math.min(reference, value);
    } else if (value <= reference * CLEARLY_LOWER) {
      low = { index, value, before: lowest };
      reference = value;
    } else if (low !== null && value > low.value) {
      // Dearer again, so that low is over.
      low = null;
    }
    lowest = Math.min(lowest, value);
  }

  return low === null
    ? null
    : { before: low.before, since: upToNow.slice(low.index) };
}

// ---------------------------------------------------------------------------
// The decision
// ---------------------------------------------------------------------------

/**
 * One run sends at most one message. Where there are several reasons for it,
 * the order of `ALERT_KINDS` says which one it is about.
 */
export function decideAlert<P extends HistoryPoint>({
  product,
  spec,
  history,
  measuredAt,
  alertedPricePointIds: announced,
  untold,
}: AlertDecisionInput<P>): AlertDecision<P> {
  // Pausing is the only complete brake the system has. It wins over the
  // alerting flag, not the other way round.
  if (product.status !== "active") return { owed: false, reason: "inactive" };
  if (!product.alertsEnabled) return { owed: false, reason: "alerts-disabled" };

  const threshold = spec.priceThreshold ?? null;
  const observations = observePrices(history, spec);
  const index = observations.findIndex(({ at }) =>
    sameObservation(at, measuredAt),
  );
  const current = observations[index];
  const best = current?.best ?? null;
  // A run that recorded nothing comparable says nothing either way: it neither
  // ends a stretch nor counts as an announcement.
  const upToNow = observations.slice(0, index + 1).filter(isPriced);

  const usual = best === null ? null : usualPrice(upToNow);
  const low = best === null ? null : standingLow(upToNow);
  const owed = (kind: AlertKind): AlertDecision<P> => ({
    owed: true,
    kind,
    best,
    threshold,
    usual,
    lowestBefore: low?.before ?? null,
  });

  if (best !== null) {
    const isNews = (limit: number) =>
      best.value <= limit &&
      !announcementAlreadySpent(upToNow, limit, announced);

    if (threshold !== null && isNews(threshold.amount)) return owed("target");

    if (
      product.alertOnFall !== null &&
      usual !== null &&
      isNews(usual * (1 - product.alertOnFall / 100))
    ) {
      return owed("fall");
    }

    // The low may be an earlier run's whose message did not get out.
    if (
      product.alertOnLow &&
      low !== null &&
      !low.since.some((run) => wasAnnounced(run, announced))
    ) {
      return owed("low");
    }
  }

  // While a shop sells it for the target, another advertisement at that price is
  // no news to somebody who wants to be told once.
  const isReached =
    best !== null && threshold !== null && best.value <= threshold.amount;
  if (untold > 0 && (product.alertMode === "every-new" || !isReached)) {
    return owed("new-offers");
  }

  if (threshold === null) return { owed: false, reason: "no-threshold" };
  if (current === undefined) return { owed: false, reason: "not-measured" };
  if (best === null) return { owed: false, reason: "unresolved-unit" };
  return {
    owed: false,
    reason:
      best.value > threshold.amount ? "above-target" : "already-announced",
  };
}
