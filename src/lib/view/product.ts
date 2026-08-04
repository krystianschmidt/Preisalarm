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
import { and, eq } from "drizzle-orm";

import type { AppDatabase } from "@/db/index";
import { pricePoints, products, reviewItems } from "@/db/schema";
import { selectProductRunTallies } from "@/db/runs";
import { comparisonValueOf } from "@/lib/price/stored";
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
  /**
   * How the runs that reached this product went, or null when none did.
   *
   * The list is where products are compared, so it is the surface where "this
   * one has produced nothing across six runs while the others produce prices"
   * can be noticed without already suspecting it. On the detail screen the
   * distinction only reaches somebody who went looking.
   *
   * Null means no run holds a record for it — never "searched and found
   * nothing". The three ways that happens (the budget ran out, the run
   * predates the records, the product is newer than the last run) all mean
   * "not searched", and a zero here would state the opposite.
   */
  runRecord: {
    runsCovered: number;
    /** Of those, how many produced no price point. */
    runsWithoutResult: number;
  } | null;
  /**
   * What the "last checked" cell shows — a moment, or why there is none.
   *
   * Prepared here rather than in the row, which used to print `lastMeasured ??
   * "—"`. That dash was the list's half of the defect: a product created five
   * minutes ago and one searched six times that matched nothing both showed
   * it, and no amount of looking at the table told them apart.
   *
   * States *that* it happened and over how many runs, never why. The rules
   * that rejected the offers belong on the detail screen; here the two states
   * must simply not read alike.
   */
  lastCheckedLabel: string;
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
  /** Absent when no run holds a record for this product — never zeroed. */
  runRecord?: ProductSummary["runRecord"];
}

/** Builds a summary from already-loaded rows, so it is testable without a database. */
export function buildProductSummary({
  row,
  points,
  openReviewCount,
  runRecord = null,
}: ProductRowData): ProductSummary {
  const spec = parseSpec(row.specJson);
  const basis = spec.priceThreshold?.scope ?? "total";

  const comparable = points
    .map((point) => ({
      point,
      value: comparisonValueOf(point, spec),
    }))
    .filter(
      (entry): entry is { point: typeof entry.point; value: number } =>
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
    runRecord,
    lastCheckedLabel:
      newest !== undefined
        ? formatMoment(newest.point.timestamp)
        : describeNoResult(runRecord, hasOpenReview),
  };
}

/**
 * The cell's text when a product has produced no price.
 *
 * No record at all means no run has reached it — the budget ran out, the run
 * predates the records, or the product is newer than the last run. All three
 * mean "not searched", so the label says exactly that and nothing more.
 */
function describeNoResult(
  runRecord: ProductSummary["runRecord"],
  hasOpenReview: boolean,
): string {
  // Checked first: an open question can only exist because a run saw the
  // offer. "Noch nicht gesucht" beside a question waiting in the queue is the
  // same contradiction the detail screen refuses, and the outcome records may
  // simply be younger than the question.
  if (hasOpenReview) return "wartet auf Prüfung";

  if (runRecord === null || runRecord.runsCovered === 0) {
    return "noch nicht gesucht";
  }

  // The denominator is runs that reached *this* product, never the number of
  // recorded runs — a run that never got to it says nothing about it.
  return runRecord.runsWithoutResult === 1
    ? "nichts in 1 Lauf"
    : `nichts in ${runRecord.runsWithoutResult} Läufen`;
}

// ---------------------------------------------------------------------------
// Data access
// ---------------------------------------------------------------------------

export function loadProductSummaries(db: AppDatabase): ProductSummary[] {
  const rows = db.select().from(products).orderBy(products.id).all();

  // One grouped read for the whole table. A per-row query would turn a list
  // into N round trips for a fact that is a single scan — and the list renders
  // every tracked product.
  const tallies = selectProductRunTallies(db);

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
        and(eq(reviewItems.productId, row.id), eq(reviewItems.status, "open")),
      )
      .all().length;

    const tally = tallies.get(row.id);

    return buildProductSummary({
      row,
      points,
      openReviewCount,
      // Absent stays absent. A product no run has recorded gets null, not a
      // zero that would read as "searched, found nothing".
      runRecord:
        tally === undefined
          ? null
          : {
              runsCovered: tally.runsCovered,
              runsWithoutResult: tally.runsWithoutResult,
            },
    });
  });
}
