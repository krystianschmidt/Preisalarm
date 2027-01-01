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
import { eq } from "drizzle-orm";

import { readAssistant } from "@/db/assistant-usage";
import type { AppDatabase } from "@/db/index";
import type { AlertWishes } from "@/db/mutations";
import { selectAllPricePoints, selectPriceHistory } from "@/db/queries";
import { selectProductRunRecord } from "@/db/runs";
import { reviewItems, RULED_OUT } from "@/db/schema";
import { readSetting } from "@/db/settings";
import { isConfigured, type ConfigEnv } from "@/lib/config";
import { describeQuietHours } from "@/lib/notify/quiet";
import { readStanding } from "@/lib/pipeline/situation";
import {
  currencySymbol,
  formatPriceWithUnit,
  makePriceView,
  type PriceView,
} from "@/lib/price/format";
import { isPriced, observePrices } from "@/lib/price/observations";
import type { SearchInterval } from "@/lib/schedule";
import { amountAsTyped } from "@/lib/spec-form";
import { findSelfContradiction } from "@/lib/spec-guard";
import type { OfferFilter } from "@/lib/ui/offer-filter";

import {
  absenceLabel,
  decideAbsence,
  type MeasurementAbsence,
} from "./absence";
import { linksElsewhere, type Elsewhere } from "./elsewhere";
import { loadMarket, type MarketView } from "./market";
import { buildMeasurementLists, type MeasurementLists } from "./measurements";
import { loadModelDetails, type ModelDetailsView } from "./model-details";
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

/** What the alert card starts from. It is an editor, so nothing is formatted. */
export interface AlertConfigView {
  /** The target as somebody would type it, or empty where there is none. */
  amount: string;
  /** What the amount is typed in. Shown, not offered. */
  currencySymbol: string;
  scope: "per_unit" | "total";
  /** Needed to show what switching the basis would mean. */
  quantity: number;
  wishes: AlertWishes;
  /** One that reaches the target is reported as well. */
  searchesAds: boolean;
  /** A paused product reports nothing, whatever else is set. */
  suppressedByPause: boolean;
  /** Without a search nothing is found out, and so nothing is reported. */
  onRequestOnly: boolean;
  /** „22:00 bis 07:00“, or null when a message may arrive at any time. */
  quietHours: string | null;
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
  market: MarketView;
  /** What was found out about each model on the page, by its key. */
  details: ReadonlyMap<string, ModelDetailsView>;
  elsewhere: Elsewhere[];
  measurements: MeasurementLists;
  openQuestions: number;
  /** Why the rules turn away what the product itself searches for, or null. */
  contradiction: string | null;
  /** Whether switching the assistant on would do something here. */
  suggestAssistant: boolean;
  spec: SpecEntry[];
  alert: AlertConfigView;
  /** What to start from when it is marked as bought: the best offer. */
  purchase: { price: string; from: string };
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

export function loadProductDetail(
  db: AppDatabase,
  productId: number,
  {
    filter,
    env = process.env,
    now = new Date(),
  }: { filter?: OfferFilter; env?: ConfigEnv; now?: Date } = {},
): ProductDetailView | null {
  const standing = readStanding(db, productId);
  if (standing === null) return null;
  const { product: row, spec, answers } = standing;

  // Every figure on this screen descends from here, so the filter belongs
  // here and nowhere downstream.
  const points = selectPriceHistory(db, productId);
  // Every figure comes from `points` above; the list of measurements alone
  // comes from here, so a withdrawn one stays visible with its reversal on it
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

  const scope = spec.priceThreshold?.scope ?? "total";
  /** For amounts on the target's basis, so all of them share one label. */
  const comparablePrice = (amount: number): PriceView =>
    makePriceView({
      amount,
      quantity: spec.quantity,
      basis: scope,
      currency: row.currency,
    });

  const measured = observePrices(points, spec).filter(isPriced);
  const newest = measured.at(-1)?.best;

  // Chart ------------------------------------------------------------------
  const chartPoints: ChartPoint[] = measured.map(({ at, best }) => ({
    label: formatMoment(at),
    timestamp: at.getTime(),
    value: best.value,
    price: formatPriceWithUnit(comparablePrice(best.value)),
  }));

  // Offers -----------------------------------------------------------------
  const excluded = new Set(
    [...answers].flatMap(([key, { decision }]) =>
      decision === "rejected" ? [key] : [],
    ),
  );
  const market = loadMarket(db, standing, filter, now);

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
    // exactly the rows this counts. What a rule ruled out is not the user's
    // doing, and the tally of rules explains it.
    withdrawn: allPoints.filter(
      ({ disregardedAt, disregardedReason }) =>
        disregardedAt !== null && disregardedReason !== RULED_OUT,
    ).length,
    ads: market.ads.length,
  });
  const NOT_MEASURED = absence === null ? UNKNOWN : absenceLabel(absence);

  // What counts once it is bought is what was paid.
  const { delta } = summary.purchase ?? summary;

  const keyFigures: KeyFigure[] = [
    summary.purchase === null
      ? {
          kind: "price",
          label: "Bester Preis",
          view: summary.price,
          emptyLabel: NOT_MEASURED,
          tone: summary.delta?.targetReached ? "good" : "neutral",
          ...(summary.lastMeasuredAt === null
            ? {}
            : { note: `Stand ${formatMoment(summary.lastMeasuredAt)}` }),
        }
      : {
          kind: "price",
          label: "Bezahlt",
          view: summary.purchase.price,
          emptyLabel: "nicht angegeben",
          tone: "neutral",
        },
    {
      kind: "price",
      label: "Preisziel",
      view: summary.target,
      // Null here means exactly one thing — no threshold on the product — so
      // the screen can say it instead of shrugging.
      emptyLabel: "kein Ziel",
      tone: "neutral",
      // What is wished for, beside what has to be reckoned with.
      ...(market.usual === null || summary.purchase !== null
        ? {}
        : {
            note: `Üblich sind etwa ${formatPriceWithUnit(market.usual)}`,
          }),
    },
    {
      kind: "text",
      label: "Abstand zum Ziel",
      // A percentage, not money: it has no unit to carry. But its absence has
      // two causes, and they are worth telling apart for the same reason.
      value: delta?.formatted ?? null,
      emptyLabel: !hasTarget
        ? "kein Ziel"
        : summary.purchase !== null
          ? "nicht angegeben"
          : NOT_MEASURED,
      tone: delta ? (delta.targetReached ? "good" : "bad") : "neutral",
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
    search: loadProductSearch(db, row, now),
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
      now: now.getTime(),
    },
    market,
    details: loadModelDetails(
      db,
      standing,
      market.models.flatMap(({ key }) => (key === null ? [] : [key])),
      now,
    ),
    elsewhere: linksElsewhere(spec),
    measurements: buildMeasurementLists({ points, allPoints, excluded, spec }),
    openQuestions: openReviews.length,
    contradiction: findSelfContradiction(spec)?.message ?? null,
    suggestAssistant:
      market.searched &&
      isConfigured(env, "ANTHROPIC_API_KEY") &&
      readAssistant(db, env, now).state === "off",
    spec: describeSpec(spec, learnedTokens),
    alert: {
      amount: amountAsTyped(spec.priceThreshold?.amount),
      currencySymbol: currencySymbol(row.currency),
      scope,
      quantity: spec.quantity,
      wishes: {
        alertsEnabled: row.alertsEnabled,
        alertMode: row.alertMode,
        alertOnLow: row.alertOnLow,
        alertOnFall: row.alertOnFall,
      },
      searchesAds: spec.sources.classifieds,
      suppressedByPause: row.status === "paused",
      onRequestOnly: row.status === "active" && row.searchInterval === "manual",
      quietHours: describeQuietHours(readSetting(db, "quietHours")),
    },
    purchase: {
      // For all of them, which is what somebody pays.
      price: amountAsTyped(
        newest === undefined
          ? undefined
          : newest.value * (scope === "per_unit" ? spec.quantity : 1),
      ),
      from: newest?.point.source ?? "",
    },
    absence,
  };
}
