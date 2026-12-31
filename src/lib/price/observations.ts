/**
 * What a product cost, run by run.
 *
 * A run records one price point per accepted offer, and every one of them
 * carries the run's own timestamp. „The newest price point" is therefore not
 * the current price: it is whichever offer the provider listed last. Four
 * readers used to take it for the current price, so a run that found 459 €
 * followed by 512 € showed 512 € and stayed silent against a 480 € target.
 *
 * The unit that answers "what does this cost right now" is the run, and its
 * answer is the cheapest offer the target can be compared with. That rule
 * lives here once, because the alert, the key figures, the list and the chart
 * all have to give the same answer.
 */
import type { ProductSpec } from "../spec";
import { comparisonValueOf, type StoredPricePoint } from "./stored";

export interface MeasuredPoint extends StoredPricePoint {
  timestamp: Date;
}

export interface BestOffer<P> {
  point: P;
  /** On the target's basis, like everything that is compared. */
  value: number;
}

export interface PriceObservation<P> {
  at: Date;
  /** Everything the run recorded, comparable or not, in recorded order. */
  points: P[];
  /** Null when the run recorded something but none of it is comparable. */
  best: BestOffer<P> | null;
}

/** An observation that can say what the product cost. */
export type PricedObservation<P> = PriceObservation<P> & { best: BestOffer<P> };

export function isPriced<P>(
  observation: PriceObservation<P>,
): observation is PricedObservation<P> {
  return observation.best !== null;
}

/**
 * Whether two moments belong to the same run.
 *
 * Compared in whole seconds, because that is what storage keeps: a run's own
 * clock carries milliseconds that its stored price points have lost.
 *
 * Two runs that begin within the same second therefore pass for one. That takes
 * a run without a single real request in it, so nothing guards against it.
 */
export function sameObservation(a: Date, b: Date): boolean {
  return Math.floor(a.getTime() / 1000) === Math.floor(b.getTime() / 1000);
}

/** Groups a history, oldest first, into the runs that recorded it. */
export function observePrices<P extends MeasuredPoint>(
  history: readonly P[],
  spec: Pick<ProductSpec, "priceThreshold" | "quantity">,
): PriceObservation<P>[] {
  const observations: PriceObservation<P>[] = [];

  for (const point of history) {
    let current = observations.at(-1);
    if (
      current === undefined ||
      !sameObservation(current.at, point.timestamp)
    ) {
      current = { at: point.timestamp, points: [], best: null };
      observations.push(current);
    }

    current.points.push(point);

    const value = comparisonValueOf(point, spec);
    // Strictly cheaper, so of two equal offers the first recorded one stays
    // and re-reading the same history names the same merchant.
    if (
      value !== null &&
      (current.best === null || value < current.best.value)
    ) {
      current.best = { point, value };
    }
  }

  return observations;
}
