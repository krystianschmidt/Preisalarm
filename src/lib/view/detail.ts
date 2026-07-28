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
import { matches, pricePoints, products, reviewItems } from "@/db/schema";
import {
  describeUnknownReason,
  parseUnknownReason,
  REASON_NOT_RECORDED,
  formatAmount,
  makeOfferPriceView,
  type PriceView,
} from "@/lib/price/format";
import { asMinorUnits, fromMinorUnits } from "@/lib/price/money";
import { comparisonValueOf } from "@/lib/price/stored";
import { parseSpec, type ProductSpec } from "@/lib/spec";

import {
  buildProductSummary,
  formatMoment,
  type ProductSummary,
} from "./product";

export interface KeyFigure {
  label: string;
  value: string;
  tone: "neutral" | "good" | "bad";
}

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
}

export interface SpecEntry {
  label: string;
  value: string;
}

export interface AlertConfigView {
  threshold: string | null;
  basisLabel: string;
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
  alert: AlertConfigView;
}

const UNKNOWN = "—";

function basisLabelOf(spec: ProductSpec): string {
  const basis = spec.priceThreshold?.scope ?? "total";
  if (spec.quantity <= 1) return "Gesamtpreis";
  return basis === "per_unit" ? "pro Stück" : `für ${spec.quantity} Stück`;
}

function buildSpecEntries(spec: ProductSpec): SpecEntry[] {
  const entries: SpecEntry[] = [
    { label: "Typ", value: spec.type === "category" ? "Kategorie" : "Konkret" },
  ];

  for (const [key, value] of Object.entries(spec.requiredAttributes)) {
    entries.push({ label: attributeLabel(key), value });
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

  return entries;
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
  const points = db
    .select()
    .from(pricePoints)
    .where(eq(pricePoints.productId, productId))
    .orderBy(pricePoints.timestamp)
    .all();

  const openReviews = db
    .select()
    .from(reviewItems)
    .where(eq(reviewItems.productId, productId))
    .all()
    .filter((item) => item.status === "open");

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

  const newestByUrl = new Map<string, (typeof points)[number]>();
  for (const point of points) {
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

  const keyFigures: KeyFigure[] = [
    {
      label: "Bester Preis",
      value: current !== null ? formatAmount(current, row.currency) : UNKNOWN,
      tone: summary.delta?.targetReached ? "good" : "neutral",
    },
    {
      label: "Preisziel",
      value: summary.target?.formatted ?? UNKNOWN,
      tone: "neutral",
    },
    {
      label: "Delta zum Ziel",
      value: summary.delta?.formatted ?? UNKNOWN,
      tone: summary.delta
        ? summary.delta.targetReached
          ? "good"
          : "bad"
        : "neutral",
    },
    {
      label: "Tiefstpreis",
      value: best !== null ? formatAmount(best, row.currency) : UNKNOWN,
      tone: "neutral",
    },
    {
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
      targetLabel: spec.priceThreshold
        ? `Ziel ${formatAmount(spec.priceThreshold.amount, spec.priceThreshold.currency)}`
        : null,
      tooFewPoints: chartPoints.length < 2,
      now: Date.now(),
    },
    offers,
    spec: buildSpecEntries(spec),
    alert: {
      threshold: spec.priceThreshold
        ? formatAmount(spec.priceThreshold.amount, spec.priceThreshold.currency)
        : null,
      basisLabel: basisLabelOf(spec),
      channel: "ntfy",
      enabled: row.alertsEnabled,
      amountValue: spec.priceThreshold?.amount ?? null,
      scope: spec.priceThreshold?.scope ?? "total",
      quantity: spec.quantity,
      suppressedByPause: row.status === "paused",
    },
  };
}
