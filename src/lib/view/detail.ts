/**
 * Single-product view model.
 *
 * The chart is the place where getting the basis wrong is invisible and
 * expensive: plotting raw stored prices against a total-scope target line
 * silently compares per-item prices with per-set targets. Every value here
 * goes through `observePrices` first, so the line and the target line are
 * always on the same footing — and so a run that found five offers is one
 * point, not a zigzag between five merchants.
 */
import { and, eq } from "drizzle-orm";

import type { AppDatabase } from "@/db/index";
import { matches, products, reviewItems } from "@/db/schema";
import {
  currencySymbol,
  formatAmount,
  formatPriceWithUnit,
  makePriceView,
  type PriceView,
} from "@/lib/price/format";
import { isPriced, observePrices } from "@/lib/price/observations";
import type { SearchInterval } from "@/lib/schedule";
import { parseSpec, type ProductSpec } from "@/lib/spec";
import { describeCheckableAttributes } from "@/lib/spec-guard";
import { selectAllPricePoints, selectPriceHistory } from "@/db/queries";
import { selectProductRunRecord } from "@/db/runs";

import {
  absenceLabel,
  decideAbsence,
  type MeasurementAbsence,
} from "./absence";
import { buildOfferLists, type OfferLists } from "./offers";
import {
  buildProductSummary,
  formatMoment,
  type ProductSummary,
} from "./product";
import { loadProductSearch, type ProductSearchView } from "./search";
import { describeSpec, type SpecEntry } from "./spec-entries";

/**
 * A figure in the detail header, discriminated by whether it is money.
 *
 * It used to be `{ label, value: string }` for everything, so a price became a
 * bare string on the way in and its unit was gone before any component could
 * have rendered it. That put „Bester Preis 5,49 €" beside „Preisziel 4,50 €"
 * for a product wanting six — two amounts on different bases, neither saying
 * which.
 *
 * A merchant count and a percentage are genuinely text. A price is a
 * `PriceView`, and carrying it as one means the amount cannot arrive without
 * its label to begin with.
 */
export type KeyFigure =
  | {
      kind: "text";
      label: string;
      value: string | null;
      /** As for a price: why there is no value. */
      emptyLabel: string;
      tone: "neutral" | "good" | "bad";
    }
  | {
      kind: "price";
      label: string;
      view: PriceView | null;
      /**
       * What the absence means, in words. **Required**, because a dash does
       * not distinguish „no target was ever set" from „the target is unknown"
       — and only one of those is a state this system has.
       *
       * The view model is where this belongs: it knows *why* the value is
       * missing. A component sees a null and can only guess, which is how the
       * KPI row came to print the same „—" for a product deliberately tracked
       * without a target as for one that has simply never been measured.
       */
      emptyLabel: string;
      tone: "neutral" | "good" | "bad";
      /**
       * When it was measured. The best price is the last one a run found, and
       * runs that find nothing leave it standing.
       */
      note?: string;
    };

export interface ChartPoint {
  /** Pre-formatted axis label — Date objects do not cross to a client component. */
  label: string;
  timestamp: number;
  value: number;
  /** The value with its unit, for the tooltip. */
  price: string;
}

/**
 * What the alert card needs, and nothing else.
 *
 * It used to carry `threshold` (a formatted amount) and `basisLabel` (its unit)
 * as two separate strings. Nothing ever read either: the card is an editor, so
 * it works from `amountValue` and `scope`, which are the raw values a form can
 * edit. The pair was a flattened price nobody rendered — dead, and the shape
 * `price-presentation` now forbids. Removed rather than converted, because the
 * card has no place to show one.
 */
export interface AlertConfigView {
  channel: string;
  /** Whether reaching the target notifies. Independent of tracking status. */
  enabled: boolean;
  /** Raw values for the edit form — formatted strings cannot be edited. */
  amountValue: number | null;
  /** What the amount is typed in. Shown, not offered. */
  currencySymbol: string;
  scope: "per_unit" | "total";
  /** Needed to show what switching the basis would mean. */
  quantity: number;
  /** A paused product never alerts, whatever `enabled` says. */
  suppressedByPause: boolean;
}

/**
 * The stored specification as the editing form's fields.
 *
 * Raw values, not the formatted ones in `SpecEntry` — a formatted string
 * cannot be edited back into a specification. Maps and lists are flattened to
 * text because a form sends text; `app/produkte/actions.ts` parses them back
 * and rejects a line it cannot read rather than skipping it.
 */
export interface SpecEditView {
  /** Fixed. Shown, never offered as editable — see the type's own comment. */
  typeLabel: string;
  title: string;
  category: string;
  /** One `merkmal=wert` per line. */
  requiredAttributes: string;
  optionalAttributes: string;
  brandAllowlist: string;
  quantity: string;
  condition: ProductSpec["condition"];
  /** One per line, both: a comma can be part of either. */
  searchQueries: string;
  mustInclude: string;
  mustMatchBrand: boolean;
  /**
   * What an attribute matcher can check, one `merkmal: werte` per entry.
   *
   * Derived from the matcher table, so a matcher added later reaches the form
   * without a second edit — and so the form never offers a key or a value the
   * guard would refuse.
   */
  checkableAttributes: readonly string[];
  /**
   * The basis of the current target, or null when there is none.
   *
   * The form needs it to say what changing the quantity would do to a
   * total-scope target: the number stays and its meaning moves.
   */
  thresholdScope: "per_unit" | "total" | null;
  thresholdFormatted: string | null;
}

export interface ProductDetailView {
  summary: ProductSummary;
  search: ProductSearchView;
  searchInterval: SearchInterval;
  keyFigures: KeyFigure[];
  chart: {
    points: ChartPoint[];
    targetValue: number | null;
    targetLabel: string | null;
    currencySymbol: string;
    /** True when there is too little history to draw a line. */
    tooFewPoints: boolean;
    /**
     * The moment the chart's range buttons measure back from.
     *
     * Read here rather than in the component: a clock read during render is
     * impure, and the previous version captured it inside a `useMemo`, so a
     * page left open across midnight kept filtering against yesterday.
     */
    now: number;
  };
  offers: OfferLists;
  spec: SpecEntry[];
  specEdit: SpecEditView;
  alert: AlertConfigView;
  /**
   * Why this product has no price, or null when it has one.
   *
   * Decided here rather than in the component. What is available at the point
   * of rendering is an absent value; *why* it is absent is known only where it
   * was computed — and a component reassembling it from `price === null` plus
   * a few extra props is exactly the shape that produced the target-without-
   * unit defect.
   */
  absence: MeasurementAbsence | null;
}

const UNKNOWN = "—";

function attributeLines(map: Record<string, string>): string {
  return Object.entries(map)
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
}

function buildSpecEdit(spec: ProductSpec): SpecEditView {
  return {
    typeLabel: spec.type === "category" ? "Kategorie" : "Konkret",
    title: spec.title,
    category: spec.category,
    requiredAttributes: attributeLines(spec.requiredAttributes),
    optionalAttributes: attributeLines(spec.optionalAttributes),
    brandAllowlist: spec.brandAllowlist.join(", "),
    quantity: String(spec.quantity),
    condition: spec.condition,
    searchQueries: spec.searchQueries.join("\n"),
    mustInclude: spec.matchRules.mustInclude.join("\n"),
    mustMatchBrand: spec.matchRules.mustMatchBrand,
    checkableAttributes: describeCheckableAttributes(),
    thresholdScope: spec.priceThreshold?.scope ?? null,
    thresholdFormatted: spec.priceThreshold
      ? formatAmount(spec.priceThreshold.amount, spec.priceThreshold.currency)
      : null,
  };
}

export function loadProductDetail(
  db: AppDatabase,
  productId: number,
): ProductDetailView | null {
  const row = db
    .select()
    .from(products)
    .where(eq(products.id, productId))
    .get();

  if (row === undefined) return null;

  const spec = parseSpec(row.specJson);
  // Every figure on this screen descends from here, so the filter belongs
  // here and nowhere downstream.
  const points = selectPriceHistory(db, productId);
  // Every figure comes from `points` above; the offer list alone comes from
  // here, so a withdrawn measurement stays visible with its reversal on it
  // instead of vanishing as though the correction had deleted something.
  const allPoints = selectAllPricePoints(db, productId);

  const allReviews = db
    .select()
    .from(reviewItems)
    .where(eq(reviewItems.productId, productId))
    .all();

  const openReviews = allReviews.filter((item) => item.status === "open");

  // Answered items are the ones that could have taught a rule, so the whole
  // set is read rather than only the open ones.
  const learnedTokens = allReviews
    .map((item) => item.learnedToken)
    .filter((token): token is string => token !== null);

  const summary = buildProductSummary({
    row,
    points,
    openReviewCount: openReviews.length,
  });

  /** For amounts on the target's basis, so all of them share one label. */
  const comparablePrice = (amount: number): PriceView =>
    makePriceView({
      amount,
      quantity: spec.quantity,
      basis: spec.priceThreshold?.scope ?? "total",
      currency: row.currency,
    });

  // Chart ------------------------------------------------------------------
  const chartPoints: ChartPoint[] = observePrices(points, spec)
    .filter(isPriced)
    .map(({ at, best }) => ({
      label: formatMoment(at),
      timestamp: at.getTime(),
      value: best.value,
      price: formatPriceWithUnit(comparablePrice(best.value)),
    }));

  // Offers -----------------------------------------------------------------
  const rejected = db
    .select({ offerKey: matches.offerKey })
    .from(matches)
    .where(
      and(eq(matches.productId, productId), eq(matches.decision, "rejected")),
    )
    .all();

  const offers = buildOfferLists({
    points,
    allPoints,
    rejectedOffers: new Set(rejected.map(({ offerKey }) => offerKey)),
    spec,
  });

  // Key figures ------------------------------------------------------------
  const values = chartPoints.map((p) => p.value);
  const best = values.length > 0 ? Math.min(...values) : null;
  const merchantCount = new Set(
    points.map((p) => p.source).filter((s): s is string => s !== null),
  ).size;

  // A product tracked without a target is a documented, legitimate state, and
  // it is the reason these three figures can be absent for different reasons.
  const hasTarget = spec.priceThreshold !== undefined;

  // "Noch nicht gemessen" used to be one string for four situations. A product
  // created five minutes ago and one searched forty times whose every offer
  // was turned away both read it, and they call for opposite responses: wait,
  // or change the specification. The decision is made once, here, so the key
  // figures and the panel below them cannot word it differently.
  const absence = decideAbsence(selectProductRunRecord(db, productId), {
    hasPrice: summary.price !== null,
    openQuestions: openReviews.length,
    // From `allPoints`, not `points`: the filtered read has already excluded
    // exactly the rows this counts.
    withdrawn: allPoints.filter((point) => point.disregardedAt !== null).length,
  });
  const NOT_MEASURED = absence === null ? UNKNOWN : absenceLabel(absence);

  const keyFigures: KeyFigure[] = [
    {
      kind: "price",
      label: "Bester Preis",
      view: summary.price,
      emptyLabel: NOT_MEASURED,
      tone: summary.delta?.targetReached ? "good" : "neutral",
      ...(summary.lastMeasuredAt === null
        ? {}
        : { note: `Stand ${formatMoment(summary.lastMeasuredAt)}` }),
    },
    {
      kind: "price",
      label: "Preisziel",
      view: summary.target,
      // Null here means exactly one thing — no threshold on the product — so
      // the screen can say it instead of shrugging.
      emptyLabel: "kein Ziel",
      tone: "neutral",
    },
    {
      kind: "text",
      label: "Abstand zum Ziel",
      // A percentage, not money: it has no unit to carry. But its absence has
      // two causes, and they are worth telling apart for the same reason.
      value: summary.delta?.formatted ?? null,
      emptyLabel: hasTarget ? NOT_MEASURED : "kein Ziel",
      tone: summary.delta
        ? summary.delta.targetReached
          ? "good"
          : "bad"
        : "neutral",
    },
    {
      kind: "price",
      label: "Tiefstpreis",
      view: best === null ? null : comparablePrice(best),
      emptyLabel: NOT_MEASURED,
      tone: "neutral",
    },
    {
      kind: "text",
      label: "Händler",
      value: merchantCount > 0 ? String(merchantCount) : null,
      emptyLabel: UNKNOWN,
      tone: "neutral",
    },
  ];

  return {
    summary,
    search: loadProductSearch(db, row),
    searchInterval: row.searchInterval,
    keyFigures,
    chart: {
      points: chartPoints,
      targetValue: spec.priceThreshold?.amount ?? null,
      // Drawn into the chart's SVG, so it can only be a string — but it is
      // built from the paired value rather than concatenated by hand, which
      // is where the label would eventually get left off.
      targetLabel:
        summary.target === null
          ? null
          : `Ziel ${formatPriceWithUnit(summary.target)}`,
      currencySymbol: currencySymbol(row.currency),
      tooFewPoints: chartPoints.length < 2,
      now: Date.now(),
    },
    offers,
    spec: describeSpec(spec, learnedTokens),
    specEdit: buildSpecEdit(spec),
    alert: {
      channel: "ntfy",
      enabled: row.alertsEnabled,
      amountValue: spec.priceThreshold?.amount ?? null,
      currencySymbol: currencySymbol(row.currency),
      scope: spec.priceThreshold?.scope ?? "total",
      quantity: spec.quantity,
      suppressedByPause: row.status === "paused",
    },
    absence,
  };
}
