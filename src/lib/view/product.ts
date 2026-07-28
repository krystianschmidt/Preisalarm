/**
 * Product view models.
 *
 * Everything a screen needs is computed here, server-side, and handed down as
 * plain data. The rules that decide what a price *means* — which basis the
 * threshold uses, whether the unit resolved, whether a delta may be shown —
 * are the same rules the matching layer applies. Duplicating them per
 * component would guarantee that two surfaces eventually disagree about what a
 * product costs.
 */
import { and, desc, eq } from "drizzle-orm";

import type { AppDatabase } from "@/db/index";
import { pricePoints, products, reviewItems } from "@/db/schema";
import { asMinorUnits, fromMinorUnits } from "@/lib/price/money";
import {
  makeDeltaView,
  makePriceView,
  type DeltaView,
  type PriceView,
} from "@/lib/price/format";
import { parseSpec, type ProductSpec } from "@/lib/spec";
import type { ProductStatusToken } from "@/lib/ui/status";

export interface ProductSummary {
  id: number;
  title: string;
  type: "concrete" | "category";
  status: "active" | "paused";
  statusToken: ProductStatusToken;
  /** Compact spec line, e.g. "205/55 R16 · 4 Stk". */
  shortSpec: string;
  quantity: number;
  price: PriceView | null;
  target: PriceView | null;
  delta: DeltaView | null;
  /** Raw values behind the formatted views, for aggregation. */
  currentComparisonValue: number | null;
  targetAmount: number | null;
  /** SVG path string, or null when there is nothing to draw. */
  sparkline: string | null;
  sparklineTrend: "up" | "down" | "flat" | null;
  lastMeasured: string | null;
  hasOpenReview: boolean;
  /**
   * True when the product has price points but none could be interpreted.
   * Distinct from "no offers at all" — the user must be able to tell those
   * apart, because one needs a decision and the other needs patience.
   */
  awaitingClarification: boolean;
}

const dateFormatter = new Intl.DateTimeFormat("de-DE", {
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

export function formatMoment(date: Date): string {
  return dateFormatter.format(date);
}

/**
 * Reduces a stored price point to the basis the product's threshold uses.
 *
 * Returns `null` when the point's bundle count is unknown: such a measurement
 * is not comparable, and inventing a value for it would undo the whole point
 * of the unknown verdict.
 */
export function comparisonValueOf(
  point: { price: number; bundleCount: number | null },
  spec: ProductSpec,
): number | null {
  if (point.bundleCount === null || point.bundleCount < 1) return null;

  const amount = fromMinorUnits(asMinorUnits(point.price));
  const perUnit = amount / point.bundleCount;

  const basis = spec.priceThreshold?.scope ?? "total";
  return basis === "per_unit" ? perUnit : perUnit * spec.quantity;
}

/** Compact one-line description of a spec, for list rows. */
export function shortSpecLine(spec: ProductSpec): string {
  const parts: string[] = [];

  const size = spec.requiredAttributes["size"];
  if (size) parts.push(size);

  if (spec.brandAllowlist.length > 0) {
    parts.push(spec.brandAllowlist.slice(0, 3).join(", "));
  }
  if (spec.quantity > 1) parts.push(`${spec.quantity} Stk`);
  if (parts.length === 0) parts.push(spec.category);

  return parts.join(" · ");
}

/** SVG path over a 74x24 box. Server-rendered — a sparkline has no interaction. */
export function sparklinePath(
  values: number[],
  width = 74,
  height = 24,
): string | null {
  if (values.length < 2) return null;

  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const step = width / (values.length - 1);

  return values
    .map((value, index) => {
      const x = (index * step).toFixed(2);
      // Invert: a lower price should sit higher on screen.
      const y = (height - ((value - min) / span) * height).toFixed(2);
      return `${index === 0 ? "M" : "L"}${x},${y}`;
    })
    .join(" ");
}

function statusTokenFor(
  status: "active" | "paused",
  targetReached: boolean,
  hasOpenReview: boolean,
): ProductStatusToken {
  if (status === "paused") return "pausiert";
  if (hasOpenReview) return "review";
  if (targetReached) return "ziel";
  return "aktiv";
}

export interface ProductRowData {
  row: typeof products.$inferSelect;
  points: Array<typeof pricePoints.$inferSelect>;
  openReviewCount: number;
}

/** Builds a summary from already-loaded rows, so it is testable without a database. */
export function buildProductSummary({
  row,
  points,
  openReviewCount,
}: ProductRowData): ProductSummary {
  const spec = parseSpec(row.specJson);
  const basis = spec.priceThreshold?.scope ?? "total";

  const comparable = points
    .map((point) => ({
      point,
      value: comparisonValueOf(point, spec),
    }))
    .filter((entry): entry is { point: typeof entry.point; value: number } =>
      entry.value !== null,
    );

  const newest = comparable.at(-1);
  const hasOpenReview = openReviewCount > 0;

  const target =
    spec.priceThreshold !== undefined
      ? makePriceView({
          amount: spec.priceThreshold.amount,
          quantity: spec.quantity,
          basis,
          currency: spec.priceThreshold.currency,
        })
      : null;

  const delta =
    newest !== undefined && spec.priceThreshold !== undefined
      ? makeDeltaView(newest.value, spec.priceThreshold.amount)
      : null;

  const series = comparable.map((entry) => entry.value);
  const first = series[0];
  const last = series.at(-1);

  return {
    id: row.id,
    title: row.title,
    type: row.type,
    status: row.status,
    statusToken: statusTokenFor(
      row.status,
      delta?.targetReached ?? false,
      hasOpenReview,
    ),
    shortSpec: shortSpecLine(spec),
    quantity: spec.quantity,
    price:
      newest !== undefined
        ? makePriceView({
            amount: newest.value,
            quantity: spec.quantity,
            basis,
            currency: row.currency,
          })
        : null,
    target,
    delta,
    currentComparisonValue: newest?.value ?? null,
    targetAmount: spec.priceThreshold?.amount ?? null,
    sparkline: sparklinePath(series),
    sparklineTrend:
      first === undefined || last === undefined || first === last
        ? null
        : last > first
          ? "up"
          : "down",
    lastMeasured:
      newest !== undefined ? formatMoment(newest.point.timestamp) : null,
    hasOpenReview,
    awaitingClarification: points.length > 0 && comparable.length === 0,
  };
}

// ---------------------------------------------------------------------------
// Data access
// ---------------------------------------------------------------------------

export function loadProductSummaries(db: AppDatabase): ProductSummary[] {
  const rows = db.select().from(products).orderBy(products.id).all();

  return rows.map((row) => {
    const points = db
      .select()
      .from(pricePoints)
      .where(eq(pricePoints.productId, row.id))
      .orderBy(pricePoints.timestamp)
      .all();

    const openReviewCount = db
      .select({ id: reviewItems.id })
      .from(reviewItems)
      .where(
        and(
          eq(reviewItems.productId, row.id),
          eq(reviewItems.status, "open"),
        ),
      )
      .all().length;

    return buildProductSummary({ row, points, openReviewCount });
  });
}

export function loadNewestPoint(db: AppDatabase, productId: number) {
  return db
    .select()
    .from(pricePoints)
    .where(eq(pricePoints.productId, productId))
    .orderBy(desc(pricePoints.timestamp))
    .get();
}
