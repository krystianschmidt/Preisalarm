/**
 * Single-product view model.
 *
 * The chart is the place where getting the basis wrong is invisible and
 * expensive: plotting raw stored prices against a total-scope target line
 * silently compares per-item prices with per-set targets. Every value here
 * goes through `comparisonValueOf` first, so the line and the target line are
 * always on the same footing.
 */
import { eq } from "drizzle-orm";

import type { AppDatabase } from "@/db/index";
import { matches, products, reviewItems } from "@/db/schema";
import { MATCHED_ATTRIBUTE_KEYS } from "@/lib/match/attributes";
import {
  describeUnknownReason,
  parseUnknownReason,
  REASON_NOT_RECORDED,
  formatAmount,
  formatPriceWithUnit,
  makeOfferPriceView,
  makePriceView,
  type PriceView,
} from "@/lib/price/format";
import { asMinorUnits, fromMinorUnits } from "@/lib/price/money";
import { comparisonValueOf } from "@/lib/price/stored";
import { parseSpec, type ProductSpec } from "@/lib/spec";
import { selectAllPricePoints, selectPriceHistory } from "@/db/queries";
import { describeDisregardReason } from "./disregard";
import { selectProductRunRecord } from "@/db/runs";

import {
  absenceLabel,
  decideAbsence,
  type MeasurementAbsence,
} from "./absence";
import {
  buildProductSummary,
  formatMoment,
  type ProductSummary,
} from "./product";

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
      value: string;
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
    };

export interface ChartPoint {
  /** Pre-formatted axis label — Date objects do not cross to a client component. */
  label: string;
  timestamp: number;
  value: number;
}

export interface OfferView {
  merchant: string;
  publishedTitle: string;
  seen: string;
  url: string | null;
  matchState: "verified" | "needs-review";
  price: PriceView | null;
  /** Set when the offer could not be interpreted. */
  reviewReason: string | null;
  quantityMismatch: boolean;
  /**
   * Set when the user judged this measurement wrong.
   *
   * The row stays listed — a correction that made the offer vanish would look
   * like a deletion, and would put the reversal out of reach of whoever
   * notices the chart changed long after any toast. Carries the measurement's
   * own id, because that is what the reversal acts on.
   */
  disregarded?: {
    pricePointId: number;
    /** German, already worded. */
    reason: string;
    at: string;
  };
}

export interface SpecEntry {
  label: string;
  value: string;
  /** Meaning prepared by the server where showing a value could over-promise. */
  note?: string;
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
  quantity: number;
  condition: ProductSpec["condition"];
  /** One per line. */
  searchQueries: string;
  mustInclude: string;
  mustMatchBrand: boolean;
  /**
   * The keys an attribute matcher can check.
   *
   * Derived from the matcher table, so a matcher added later reaches the form
   * without a second edit — and so the form never offers a key the guard would
   * refuse.
   */
  checkableKeys: readonly string[];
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
  keyFigures: KeyFigure[];
  chart: {
    points: ChartPoint[];
    targetValue: number | null;
    targetLabel: string | null;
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
  offers: OfferView[];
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

function basisLabelOf(spec: ProductSpec): string {
  const basis = spec.priceThreshold?.scope ?? "total";
  if (spec.quantity <= 1) return "Gesamtpreis";
  return basis === "per_unit" ? "pro Stück" : `für ${spec.quantity} Stück`;
}

function buildSpecEntries(
  spec: ProductSpec,
  /**
   * Tokens this product's specification carries because a review answer put
   * them there, read from `review_items.learned_token`.
   *
   * Real provenance rather than an inference: the alternative — guessing from
   * shape which token "looks learned" — would put a label on the screen that
   * the data does not support, which is the same defect as fabricating system
   * state. Empty when nothing was learned, and the distinction then simply
   * is not drawn.
   */
  learnedTokens: readonly string[] = [],
): SpecEntry[] {
  const entries: SpecEntry[] = [
    { label: "Typ", value: spec.type === "category" ? "Kategorie" : "Konkret" },
  ];

  for (const [key, value] of Object.entries(spec.requiredAttributes)) {
    entries.push({ label: attributeLabel(key), value });
  }

  const optionalAttributes = Object.entries(spec.optionalAttributes).map(
    ([key, value]) => `${attributeLabel(key)}: ${value}`,
  );
  if (optionalAttributes.length > 0) {
    entries.push({
      label: "Weitere Merkmale",
      value: optionalAttributes.join(" · "),
      note: "Beschreibend, nicht geprüft",
    });
  }

  if (spec.brandAllowlist.length > 0) {
    entries.push({ label: "Marken", value: spec.brandAllowlist.join(", ") });
  }
  if (spec.quantity > 1) {
    entries.push({ label: "Menge", value: `${spec.quantity} Stück` });
  }

  entries.push({ label: "Zustand", value: conditionLabel(spec.condition) });

  if (spec.priceThreshold) {
    entries.push({
      label: "Preisziel",
      value: formatAmount(
        spec.priceThreshold.amount,
        spec.priceThreshold.currency,
      ),
    });
    entries.push({ label: "Preis gilt", value: basisLabelOf(spec) });
  }

  // Both of these used to be omitted, which was defensible while nothing could
  // be edited: they read as internal detail. They are not, once this screen is
  // where a specification gets corrected. The queries decide what is searched
  // for at all, and `mustInclude` is where a review answer's learning lands —
  // a learned rule that appears on no screen is a constraint the user has no
  // way to notice, review or withdraw, because it shows up only as offers that
  // quietly stop appearing.
  if (spec.matchRules.mustInclude.length > 0) {
    entries.push({
      label: "Pflichtbegriffe",
      value: spec.matchRules.mustInclude.join(", "),
    });

    const learned = spec.matchRules.mustInclude.filter((token) =>
      learnedTokens.includes(token),
    );
    if (learned.length > 0) {
      entries.push({ label: "Davon aus Reviews", value: learned.join(", ") });
    }
  }
  if (spec.matchRules.mustMatchBrand && spec.brandAllowlist.length > 0) {
    entries.push({ label: "Marke muss passen", value: "ja" });
  }

  entries.push({
    label: spec.searchQueries.length === 1 ? "Suchanfrage" : "Suchanfragen",
    value: spec.searchQueries.join(" · "),
  });

  return entries;
}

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
    quantity: spec.quantity,
    condition: spec.condition,
    searchQueries: spec.searchQueries.join("\n"),
    mustInclude: spec.matchRules.mustInclude.join(", "),
    mustMatchBrand: spec.matchRules.mustMatchBrand,
    checkableKeys: MATCHED_ATTRIBUTE_KEYS,
    thresholdScope: spec.priceThreshold?.scope ?? null,
    thresholdFormatted: spec.priceThreshold
      ? formatAmount(spec.priceThreshold.amount, spec.priceThreshold.currency)
      : null,
  };
}

function attributeLabel(key: string): string {
  const labels: Record<string, string> = {
    size: "Größe",
    season: "Saison",
    load_index: "Lastindex",
    speed_rating: "Geschwindigkeitsindex",
  };
  return labels[key] ?? key;
}

function conditionLabel(condition: ProductSpec["condition"]): string {
  return { new: "Neu", used: "Gebraucht", any: "Egal" }[condition];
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

  // Chart ------------------------------------------------------------------
  const chartPoints: ChartPoint[] = points
    .map((point) => {
      const value = comparisonValueOf(point, spec);
      return value === null
        ? null
        : {
            label: formatMoment(point.timestamp),
            timestamp: point.timestamp.getTime(),
            value,
          };
    })
    .filter((entry): entry is ChartPoint => entry !== null);

  // Offers -----------------------------------------------------------------
  const matchRows = db
    .select()
    .from(matches)
    .where(eq(matches.productId, productId))
    .all();

  const newestByUrl = new Map<string, (typeof allPoints)[number]>();
  for (const point of allPoints) {
    const key = point.url ?? point.rawTitle ?? String(point.id);
    const existing = newestByUrl.get(key);
    if (!existing || point.timestamp > existing.timestamp) {
      newestByUrl.set(key, point);
    }
  }

  const offers: OfferView[] = [...newestByUrl.values()].map((point) => {
    const match = matchRows.find((m) => m.url === point.url);
    const resolved = point.bundleCount !== null && point.bundleCount >= 1;
    const listedAmount = fromMinorUnits(asMinorUnits(point.price));

    // Checked before anything else, because it outranks everything else this
    // row could say. A withdrawn measurement carries **no price** — for the
    // same reason an unresolved one does not: it is not part of what the
    // product costs, and showing it as a price beside figures computed without
    // it would be the disagreement this whole change exists to prevent.
    if (point.disregardedAt !== null) {
      return {
        merchant: point.source ?? UNKNOWN,
        publishedTitle: point.rawTitle ?? UNKNOWN,
        seen: formatMoment(point.timestamp),
        url: point.url,
        matchState: "needs-review",
        price: null,
        reviewReason: null,
        quantityMismatch: false,
        disregarded: {
          pricePointId: point.id,
          reason: describeDisregardReason(point.disregardedReason),
          at: formatMoment(point.disregardedAt),
        },
      };
    }

    if (!resolved) {
      // Report what actually happened. This previously passed a fixed
      // "absent-marker" for every unresolved offer, so an offer that failed on
      // contradictory markers — or had no price at all — was shown the wrong
      // question. The review queue exists so the user can answer a specific
      // question; a wrong one wastes the answer.
      const storedReason = parseUnknownReason(point.unresolvedReason);

      return {
        merchant: point.source ?? UNKNOWN,
        publishedTitle: point.rawTitle ?? UNKNOWN,
        seen: formatMoment(point.timestamp),
        url: point.url,
        matchState: "needs-review",
        price: null,
        reviewReason:
          storedReason === null
            ? REASON_NOT_RECORDED
            : describeUnknownReason(storedReason),
        quantityMismatch: false,
      };
    }

    return {
      merchant: point.source ?? UNKNOWN,
      publishedTitle: point.rawTitle ?? UNKNOWN,
      seen: formatMoment(point.timestamp),
      url: point.url,
      matchState: match?.decision === "accepted" ? "verified" : "needs-review",
      price: makeOfferPriceView(
        listedAmount,
        point.bundleCount ?? 1,
        row.currency,
      ),
      reviewReason: null,
      quantityMismatch: (point.bundleCount ?? 1) !== spec.quantity,
    };
  });

  // Key figures ------------------------------------------------------------
  const values = chartPoints.map((p) => p.value);
  const best = values.length > 0 ? Math.min(...values) : null;
  const current = summary.currentComparisonValue;
  const merchantCount = new Set(
    points.map((p) => p.source).filter((s): s is string => s !== null),
  ).size;

  /** Both figures are comparison values, so they share the target's basis. */
  const asComparablePrice = (amount: number | null): PriceView | null =>
    amount === null
      ? null
      : makePriceView({
          amount,
          quantity: spec.quantity,
          basis: spec.priceThreshold?.scope ?? "total",
          currency: row.currency,
        });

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
      view: asComparablePrice(current),
      emptyLabel: NOT_MEASURED,
      tone: summary.delta?.targetReached ? "good" : "neutral",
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
      label: "Delta zum Ziel",
      // A percentage, not money: it has no unit to carry. But its absence has
      // two causes, and they are worth telling apart for the same reason.
      value:
        summary.delta?.formatted ?? (hasTarget ? NOT_MEASURED : "kein Ziel"),
      tone: summary.delta
        ? summary.delta.targetReached
          ? "good"
          : "bad"
        : "neutral",
    },
    {
      kind: "price",
      label: "Tiefstpreis",
      view: asComparablePrice(best),
      emptyLabel: NOT_MEASURED,
      tone: "neutral",
    },
    {
      kind: "text",
      label: "Händler",
      value: merchantCount > 0 ? String(merchantCount) : UNKNOWN,
      tone: "neutral",
    },
  ];

  return {
    summary,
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
      tooFewPoints: chartPoints.length < 2,
      now: Date.now(),
    },
    offers,
    spec: buildSpecEntries(spec, learnedTokens),
    specEdit: buildSpecEdit(spec),
    alert: {
      channel: "ntfy",
      enabled: row.alertsEnabled,
      amountValue: spec.priceThreshold?.amount ?? null,
      scope: spec.priceThreshold?.scope ?? "total",
      quantity: spec.quantity,
      suppressedByPause: row.status === "paused",
    },
    absence,
  };
}
