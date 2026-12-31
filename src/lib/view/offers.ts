/**
 * The offers behind a product's figures.
 *
 * Two lists, because they answer two questions. What the latest measurement
 * found is what can be bought. Everything older is listed for what still
 * depends on it: a lowest price from last month stays the lowest price, and if
 * it was misread, this is where somebody can say so.
 */
import type { PricePointRow } from "@/db/schema";
import {
  describeUnknownReason,
  makeOfferPriceView,
  parseUnknownReason,
  REASON_NOT_RECORDED,
  type PriceView,
} from "@/lib/price/format";
import { asMinorUnits, fromMinorUnits } from "@/lib/price/money";
import {
  isPriced,
  observePrices,
  sameObservation,
  type PricedObservation,
  type PriceObservation,
} from "@/lib/price/observations";
import { comparisonValueOf } from "@/lib/price/stored";
import type { ProductSpec } from "@/lib/spec";

import { describeDisregardReason } from "./disregard";
import { formatMoment } from "./product";

export interface OfferView {
  /** The measurement this row shows, and the one a correction acts on. */
  pricePointId: number;
  merchant: string;
  publishedTitle: string;
  /** When this price was measured. */
  seen: string;
  url: string | null;
  /**
   * `needs-review` only where the measurement itself could not be read. The
   * absence of a recorded decision is not one: an offer without an address
   * never has one, and an edit to the specification clears them all.
   */
  matchState: "verified" | "needs-review" | "rejected" | "disregarded";
  /** Null for a measurement that is not part of what the product costs. */
  price: PriceView | null;
  /** Set when the offer could not be interpreted. */
  reviewReason: string | null;
  quantityMismatch: boolean;
  /** The figures that show this very measurement. */
  figures: string[];
  /** What withdrawing it would change, in words. Null once it is withdrawn. */
  consequence: string | null;
  /**
   * Set when the user judged this measurement wrong.
   *
   * The row stays listed — a correction that made the offer vanish would look
   * like a deletion, and would put the reversal out of reach of whoever
   * notices the chart changed long after any toast.
   */
  disregarded?: {
    /** German, already worded. */
    reason: string;
    at: string;
  };
}

export interface OfferLists {
  /** What the latest measurement found, the cheapest first. */
  current: OfferView[];
  /** Older measurements that something still depends on, newest first. */
  earlier: OfferView[];
}

const UNKNOWN = "—";

/** The best price of each run, as the chart draws them. */
function seriesOf(runs: readonly PriceObservation<PricePointRow>[]): number[] {
  return runs.filter(isPriced).map((run) => run.best.value);
}

/** The run at one end of the chart; of several alike, the latest. */
function runAt(
  end: "lowest" | "highest",
  runs: readonly PricedObservation<PricePointRow>[],
): PricedObservation<PricePointRow> | undefined {
  const sign = end === "lowest" ? 1 : -1;
  let held: PricedObservation<PricePointRow> | undefined;

  for (const run of runs) {
    if (held === undefined || sign * run.best.value <= sign * held.best.value) {
      held = run;
    }
  }
  return held;
}

export function buildOfferLists({
  points,
  allPoints,
  rejectedUrls,
  spec,
}: {
  /** The history every figure is computed from. */
  points: readonly PricePointRow[];
  /** The same history with the withdrawn measurements in it. */
  allPoints: readonly PricePointRow[];
  /** Offers the user has said are not this product. */
  rejectedUrls: ReadonlySet<string>;
  spec: ProductSpec;
}): OfferLists {
  const runs = observePrices(points, spec);
  const before = seriesOf(runs);
  const priced = runs.filter(isPriced);
  const latest = priced.at(-1);
  const highest = runAt("highest", priced);

  const figures = new Map<number, string[]>();
  const name = (
    run: PricedObservation<PricePointRow> | undefined,
    as: string,
  ) => {
    if (run === undefined) return;
    const { id } = run.best.point;
    figures.set(id, [...(figures.get(id) ?? []), as]);
  };
  name(latest, "Bester Preis");
  name(runAt("lowest", priced), "Tiefstpreis");
  // Only worth pointing out where it needs explaining why an old measurement
  // is listed at all.
  if (highest !== latest) name(highest, "Höchster Punkt im Verlauf");

  const measurementsOf = new Map<string | null, number>();
  const newestOf = new Map<string, number>();
  for (const { id, source, rawTitle } of points) {
    measurementsOf.set(source, (measurementsOf.get(source) ?? 0) + 1);
    // By what a reader sees. Oldest first, so the newest is what stays.
    newestOf.set(`${source}|${rawTitle}`, id);
  }
  const newest = new Set(newestOf.values());

  /**
   * Found by leaving the measurement out and looking, not by reasoning about
   * which figure rests on what: with a second offer at the same price, the
   * cheapest one can go and nothing moves.
   */
  function consequenceOf(point: PricePointRow): string {
    const after = seriesOf(
      runs.flatMap((run) =>
        sameObservation(run.at, point.timestamp)
          ? observePrices(
              run.points.filter(({ id }) => id !== point.id),
              spec,
            )
          : [run],
      ),
    );

    const moved: string[] = [];
    if (after.at(-1) !== before.at(-1)) {
      moved.push("Bester Preis");
      if (spec.priceThreshold !== undefined) moved.push("Delta zum Ziel");
    }
    if (Math.min(...after) !== Math.min(...before)) moved.push("Tiefstpreis");
    if (
      after.length !== before.length ||
      after.some((value, index) => value !== before[index])
    ) {
      moved.push("Preisverlauf");
    }
    if (point.source !== null && measurementsOf.get(point.source) === 1) {
      moved.push("Händler");
    }

    return moved.length === 0
      ? "Verwerfen ändert weder Kennzahlen noch Preisverlauf."
      : `Verwerfen ändert: ${moved.join(", ")}.`;
  }

  function present(point: PricePointRow): OfferView {
    const offer: OfferView = {
      pricePointId: point.id,
      merchant: point.source ?? UNKNOWN,
      publishedTitle: point.rawTitle ?? UNKNOWN,
      seen: formatMoment(point.timestamp),
      url: point.url,
      matchState: "needs-review",
      price: null,
      reviewReason: null,
      quantityMismatch: false,
      figures: figures.get(point.id) ?? [],
      consequence: null,
    };

    // Checked before anything else, because it outranks everything else this
    // row could say. A withdrawn measurement carries **no price** — for the
    // same reason an unresolved one does not: it is not part of what the
    // product costs.
    if (point.disregardedAt !== null) {
      return {
        ...offer,
        matchState: "disregarded",
        disregarded: {
          reason: describeDisregardReason(point.disregardedReason),
          at: formatMoment(point.disregardedAt),
        },
      };
    }

    offer.consequence = consequenceOf(point);

    if (point.bundleCount === null || point.bundleCount < 1) {
      // The stored cause, never a fixed one: a wrong question wastes the
      // user's answer.
      const reason = parseUnknownReason(point.unresolvedReason);
      return {
        ...offer,
        reviewReason:
          reason === null ? REASON_NOT_RECORDED : describeUnknownReason(reason),
      };
    }

    return {
      ...offer,
      matchState:
        point.url !== null && rejectedUrls.has(point.url)
          ? "rejected"
          : "verified",
      price: makeOfferPriceView(
        fromMinorUnits(asMinorUnits(point.price)),
        point.bundleCount,
        point.currency,
      ),
      quantityMismatch: point.bundleCount !== spec.quantity,
    };
  }

  // Not simply the newest moment on record: that run may have found only what
  // the user has withdrawn since. What it recorded stays in this list, so a
  // correction does not carry the row away from under the pointer.
  const since = latest?.at ?? allPoints.at(-1)?.timestamp;
  const isCurrent = (point: PricePointRow) =>
    since !== undefined && point.timestamp >= since;

  /** Withdrawn and unreadable measurements go behind everything with a price. */
  const rank = (point: PricePointRow): number =>
    point.disregardedAt !== null
      ? Infinity
      : (comparisonValueOf(point, spec) ?? Number.MAX_VALUE);

  const byRank = (a: PricePointRow, b: PricePointRow) => {
    const [left, right] = [rank(a), rank(b)];
    return left === right ? a.id - b.id : left - right;
  };

  return {
    current: allPoints.filter(isCurrent).sort(byRank).map(present),
    earlier: allPoints
      .filter(
        (point) =>
          !isCurrent(point) &&
          (point.disregardedAt !== null ||
            newest.has(point.id) ||
            figures.has(point.id)),
      )
      .reverse()
      .map(present),
  };
}
