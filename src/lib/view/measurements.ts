/**
 * The measurements behind a product's figures.
 *
 * What can be bought today stands in `market.ts`. This is about the past: a
 * lowest price from last month stays the lowest price, and if it was misread,
 * this is where somebody can say so.
 */
import { answerKey } from "@/db/offers";
import { RULED_OUT, type PricePointRow } from "@/db/schema";
import {
  describeUnknownReason,
  makePaidPriceView,
  parseUnknownReason,
  REASON_NOT_RECORDED,
  type PriceView,
} from "@/lib/price/format";
import { asMinorUnits, fromMinorUnits } from "@/lib/price/money";
import {
  isPriced,
  observePrices,
  type PricedObservation,
  type PriceObservation,
} from "@/lib/price/observations";
import { comparisonValueOf } from "@/lib/price/stored";
import type { ProductSpec } from "@/lib/spec";

import { describeDisregardReason } from "./disregard";
import { formatMoment } from "./product";

export interface MeasurementView {
  /** The measurement this row shows, and the one a correction acts on. */
  pricePointId: number;
  merchant: string;
  publishedTitle: string;
  /** When this price was measured. */
  seen: string;
  url: string | null;
  /** `unreadable` is what an earlier version recorded without a unit. */
  state: "counts" | "unreadable" | "withdrawn";
  /** Null for a measurement that is not part of what the product costs. */
  price: PriceView | null;
  /** Why it could not be read, where it could not. */
  unreadable: string | null;
  quantityMismatch: boolean;
  /** The figures that show this very measurement. */
  figures: string[];
  /** What withdrawing it would change, in words. Null once it is withdrawn. */
  consequence: string | null;
  /** The same for excluding the whole offer. */
  exclusion: string | null;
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
    /** The whole offer, not this measurement alone. */
    excluded: boolean;
  };
}

export interface MeasurementLists {
  /** Of the latest run that found something, the cheapest first. */
  latest: MeasurementView[];
  /** Older ones that something still depends on, newest first. */
  earlier: MeasurementView[];
}

const UNKNOWN = "—";

const keyOf = ({ url, source, rawTitle }: PricePointRow): string =>
  answerKey({ url, merchant: source, rawTitle: rawTitle ?? "" });

const bestValueOf = (
  run: PriceObservation<PricePointRow> | undefined,
): number | null => run?.best?.value ?? null;

/** The best price of each run that has one, as the chart draws them. */
const seriesOf = (values: readonly (number | null)[]): number[] =>
  values.filter((value) => value !== null);

function groupBy<K>(
  points: readonly PricePointRow[],
  by: (point: PricePointRow) => K,
): Map<K, PricePointRow[]> {
  const groups = new Map<K, PricePointRow[]>();
  for (const point of points) {
    const group = groups.get(by(point));
    if (group === undefined) groups.set(by(point), [point]);
    else group.push(point);
  }
  return groups;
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

export function buildMeasurementLists({
  points,
  allPoints,
  excluded,
  spec,
}: {
  /** The history every figure is computed from. */
  points: readonly PricePointRow[];
  /** The same history with the withdrawn measurements in it. */
  allPoints: readonly PricePointRow[];
  /** What the user has said is not this product, as `answerKey` names it. */
  excluded: ReadonlySet<string>;
  spec: ProductSpec;
}): MeasurementLists {
  const runs = observePrices(points, spec);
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

  // By what a reader sees. Oldest first, so the newest is what stays.
  const newestOf = new Map<string, number>();
  for (const { id, source, rawTitle } of points) {
    newestOf.set(`${source}|${rawTitle}`, id);
  }
  const newest = new Set(newestOf.values());

  // One entry for an excluded offer, however often it was measured.
  const excludedOf = new Map<string, number>();
  for (const point of allPoints) {
    if (point.disregardedReason === RULED_OUT) {
      excludedOf.set(keyOf(point), point.id);
    }
  }

  const bestValues = runs.map(bestValueOf);
  const runOf = new Map(
    runs.flatMap((run, index) => run.points.map(({ id }) => [id, index])),
  );
  const measurementsOf = groupBy(points, keyOf);
  const measurementsBy = groupBy(points, ({ source }) => source);

  /**
   * Found by leaving measurements out and looking, not by reasoning about
   * which figure rests on what: with a second offer at the same price, the
   * cheapest one can go and nothing moves.
   *
   * Only the runs that lose one are looked at again. This is asked for every
   * row, and going through the whole history each time took six seconds with
   * two years on record.
   */
  function consequenceOf(
    verb: "Verwerfen" | "Ausschließen",
    withdrawn: readonly PricePointRow[],
  ): string {
    const gone = new Set(withdrawn.map(({ id }) => id));
    const without = [...bestValues];
    for (const id of gone) {
      const index = runOf.get(id);
      if (index === undefined) continue;
      const kept = runs[index]?.points.filter((point) => !gone.has(point.id));
      without[index] = bestValueOf(observePrices(kept ?? [], spec)[0]);
    }

    const before = seriesOf(bestValues);
    const after = seriesOf(without);

    const moved: string[] = [];
    if (after.at(-1) !== before.at(-1)) {
      moved.push("Bester Preis");
      if (spec.priceThreshold !== undefined) moved.push("Abstand zum Ziel");
    }
    if (Math.min(...after) !== Math.min(...before)) moved.push("Tiefstpreis");
    if (without.some((value, index) => value !== bestValues[index])) {
      moved.push("Preisverlauf");
    }
    const merchants = new Set(withdrawn.map(({ source }) => source));
    merchants.delete(null);
    if (
      [...merchants].some((merchant) =>
        measurementsBy.get(merchant)?.every(({ id }) => gone.has(id)),
      )
    ) {
      moved.push("Händler");
    }

    return moved.length === 0
      ? `${verb} ändert weder Kennzahlen noch Preisverlauf.`
      : `${verb} ändert: ${moved.join(", ")}.`;
  }

  function present(point: PricePointRow): MeasurementView {
    const view: MeasurementView = {
      pricePointId: point.id,
      merchant: point.source ?? UNKNOWN,
      publishedTitle: point.rawTitle ?? UNKNOWN,
      seen: formatMoment(point.timestamp),
      url: point.url,
      state: "unreadable",
      price: null,
      unreadable: null,
      quantityMismatch: false,
      figures: figures.get(point.id) ?? [],
      consequence: null,
      exclusion: null,
    };

    // Checked before anything else, because it outranks everything else this
    // row could say. A withdrawn measurement carries **no price** — for the
    // same reason an unresolved one does not: it is not part of what the
    // product costs.
    if (point.disregardedAt !== null) {
      return {
        ...view,
        state: "withdrawn",
        disregarded: {
          reason: describeDisregardReason(point.disregardedReason),
          at: formatMoment(point.disregardedAt),
          excluded: point.disregardedReason === RULED_OUT,
        },
      };
    }

    view.consequence = consequenceOf("Verwerfen", [point]);
    view.exclusion = consequenceOf(
      "Ausschließen",
      measurementsOf.get(keyOf(point)) ?? [],
    );

    if (point.bundleCount === null || point.bundleCount < 1) {
      // The stored cause, never a fixed one: a wrong question wastes the
      // user's answer.
      const reason = parseUnknownReason(point.unresolvedReason);
      return {
        ...view,
        unreadable:
          reason === null ? REASON_NOT_RECORDED : describeUnknownReason(reason),
      };
    }

    return {
      ...view,
      state: "counts",
      price: makePaidPriceView(
        fromMinorUnits(asMinorUnits(point.price)),
        point.bundleCount,
        spec.quantity,
        point.currency,
      ),
      quantityMismatch: point.bundleCount !== spec.quantity,
    };
  }

  // Not simply the newest moment on record: that run may have found only what
  // the user has withdrawn since. What it recorded stays in this list, so a
  // correction does not carry the row away from under the pointer.
  const since = latest?.at ?? allPoints.at(-1)?.timestamp;
  const isLatest = (point: PricePointRow) =>
    since !== undefined && point.timestamp >= since;

  // What a rule turned away is listed with its reason among the offers, and
  // comes back when the rule goes. What the user excluded has to stay where
  // they can take it back.
  const isRuledOut = (point: PricePointRow) =>
    point.disregardedReason === RULED_OUT && !excluded.has(keyOf(point));

  const isWorthListing = (point: PricePointRow) =>
    point.disregardedReason === RULED_OUT
      ? excludedOf.get(keyOf(point)) === point.id
      : point.disregardedAt !== null ||
        newest.has(point.id) ||
        figures.has(point.id);

  /** Withdrawn and unreadable measurements go behind everything with a price. */
  const rank = (point: PricePointRow): number =>
    point.disregardedAt !== null
      ? Infinity
      : (comparisonValueOf(point, spec) ?? Number.MAX_VALUE);

  const byRank = (a: PricePointRow, b: PricePointRow) => {
    const [left, right] = [rank(a), rank(b)];
    return left === right ? a.id - b.id : left - right;
  };

  const listed = allPoints.filter((point) => !isRuledOut(point));
  return {
    latest: listed.filter(isLatest).sort(byRank).map(present),
    earlier: listed
      .filter((point) => !isLatest(point) && isWorthListing(point))
      .reverse()
      .map(present),
  };
}
