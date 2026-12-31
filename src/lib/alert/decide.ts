/**
 * Deciding whether what a run measured warrants notifying the user.
 *
 * Pure: product, specification, history in — verdict out. No database, no
 * clock, no network. The caller supplies the history, which is what makes the
 * deduplication rule testable without either.
 *
 * The interesting part is not the threshold comparison. It is that a run
 * repeated daily must not re-announce the same standing offer. The detail
 * screen promises „nur einmal, bis der Preis wieder über das Ziel steigt“;
 * what that means is defined here.
 *
 * Everything here reasons about **runs**, never about single price points. One
 * run records many offers under one timestamp; what counts is the cheapest one
 * the target can be compared with, see `src/lib/price/observations.ts`.
 */
import {
  observePrices,
  sameObservation,
  type MeasuredPoint,
  type PriceObservation,
} from "@/lib/price/observations";
import type { PriceThreshold, ProductSpec } from "@/lib/spec";

export type NotOwedReason =
  | "paused"
  | "alerts-disabled"
  | "no-threshold"
  | "not-measured"
  | "unresolved-unit"
  | "above-target"
  | "already-announced";

export interface HistoryPoint extends MeasuredPoint {
  id: number;
}

export type AlertDecision<P extends HistoryPoint = HistoryPoint> =
  | {
      owed: true;
      /** The offer to announce: the cheapest one this run found. */
      point: P;
      comparisonValue: number;
      /** What it was compared with, so the caller cannot re-read another one. */
      threshold: PriceThreshold;
    }
  | { owed: false; reason: NotOwedReason };

export interface AlertDecisionInput<P extends HistoryPoint = HistoryPoint> {
  product: { status: "active" | "paused"; alertsEnabled: boolean };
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
}

/**
 * Whether the announcement for the current below-target stretch is spent.
 *
 * Walks back from this run to the last one whose best price was ABOVE the
 * threshold. If any offer in between was already alerted, the good news has
 * been delivered and nothing new has happened — even when a different merchant
 * is the cheapest today.
 *
 * Derived rather than stored as a flag on purpose: a flag needs something to
 * reset it, and whatever resets it becomes a second place the rule lives. This
 * way "survives a restart" is true by construction.
 */
function announcementAlreadySpent<P extends HistoryPoint>(
  upToNow: readonly PriceObservation<P>[],
  threshold: number,
  alertedPricePointIds: ReadonlySet<number>,
): boolean {
  for (let i = upToNow.length - 1; i >= 0; i -= 1) {
    const past = upToNow[i];
    // A run that recorded nothing comparable says nothing either way: it
    // neither ends the stretch nor counts as an announcement.
    if (past === undefined || past.best === null) continue;

    // The price rose above the target — everything before this belongs to an
    // earlier stretch, and the previous announcement is spent.
    if (past.best.value > threshold) return false;

    if (past.points.some((point) => alertedPricePointIds.has(point.id))) {
      return true;
    }
  }

  return false;
}

export function decideAlert<P extends HistoryPoint>(
  input: AlertDecisionInput<P>,
): AlertDecision<P> {
  const { product, spec, history, measuredAt, alertedPricePointIds } = input;

  // Pausing is the only complete brake the system has. It wins over the
  // alerting flag, not the other way round.
  if (product.status === "paused") return { owed: false, reason: "paused" };
  if (!product.alertsEnabled) return { owed: false, reason: "alerts-disabled" };

  const threshold = spec.priceThreshold;
  if (threshold === undefined) return { owed: false, reason: "no-threshold" };

  const observations = observePrices(history, spec);
  const index = observations.findIndex((observation) =>
    sameObservation(observation.at, measuredAt),
  );
  const current = observations[index];
  if (current === undefined) return { owed: false, reason: "not-measured" };

  const { best } = current;
  if (best === null) return { owed: false, reason: "unresolved-unit" };

  if (best.value > threshold.amount) {
    return { owed: false, reason: "above-target" };
  }

  const spent = announcementAlreadySpent(
    observations.slice(0, index + 1),
    threshold.amount,
    alertedPricePointIds,
  );
  if (spent) return { owed: false, reason: "already-announced" };

  return {
    owed: true,
    point: best.point,
    comparisonValue: best.value,
    threshold,
  };
}
