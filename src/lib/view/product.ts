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
import {
  products,
  reviewItems,
  type PricePointRow,
  type ProductRow,
  type ProductStatus,
} from "@/db/schema";
import { selectAdCounts } from "@/db/offers";
import { selectPriceHistory, selectWithdrawnCounts } from "@/db/queries";
import { selectProductRunTallies } from "@/db/runs";
import { readSchedule } from "@/db/settings";
import { isPriced, observePrices } from "@/lib/price/observations";
import {
  makeDeltaView,
  makePriceView,
  type DeltaView,
  type PriceView,
} from "@/lib/price/format";
import { asMinorUnits, fromMinorUnits } from "@/lib/price/money";
import { resolveSchedule, type Schedule } from "@/lib/schedule";
import { parseSpec, type ProductSpec } from "@/lib/spec";
import { shortRhythm } from "@/lib/ui/search-interval";
import { sparklinePath } from "@/lib/ui/sparkline";
import type { ProductStatusToken } from "@/lib/ui/status";

import { absenceLabel } from "./absence";

export interface PurchaseView {
  /** „01.01.2027“ */
  on: string;
  /** For the whole quantity. Null where the user did not say. */
  price: PriceView | null;
  /** Against the target. */
  delta: DeltaView | null;
  from: string | null;
}

export interface ProductSummary {
  id: number;
  title: string;
  type: "concrete" | "category";
  status: ProductStatus;
  statusToken: ProductStatusToken;
  /**
   * How often it is searched: „täglich“, „nur auf Wunsch“. Said beside the
   * state, because „Aktiv“ alone has somebody wait for a message that comes
   * once a week or never.
   *
   * Null while nothing searches it at all. Its state says so.
   */
  rhythm: string | null;
  /** What the user noted about the purchase. Null while it is watched. */
  purchase: PurchaseView | null;
  /** Compact spec line, e.g. "205/55 R16 · 4 Stk". */
  shortSpec: string;
  quantity: number;
  currency: string;
  price: PriceView | null;
  target: PriceView | null;
  delta: DeltaView | null;
  /** The raw value behind `price`, on the target's basis. */
  currentComparisonValue: number | null;
  /**
   * What the purchase costs above its target, or null when there is nothing to
   * compare. Zero or less once the target is reached.
   *
   * For the whole quantity, also when the target is per item: this value gets
   * added up, and 0,99 € per bulb is 5,94 € for the six the user wants.
   */
  gapToTarget: number | null;
  /** Since when the price has been at or below the target without a break. */
  atTargetSince: Date | null;
  /** SVG path string, or null when there is nothing to draw. */
  sparkline: string | null;
  /** From the first measurement to the last. */
  sparklineTrend: "up" | "down" | null;
  /** The moment of the current price — not of the last run, which may have found none. */
  lastMeasuredAt: Date | null;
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
   * What the „Gemessen“ cell shows — a moment, or why there is none.
   *
   * Prepared here rather than in the row, which used to print a dash. That
   * dash was the list's half of the defect: a product created five minutes ago
   * and one searched six times that matched nothing both showed it, and no
   * amount of looking at the table told them apart.
   *
   * States *that* it happened and over how many runs, never why. The rules
   * that rejected the offers belong on the detail screen; here the two states
   * must simply not read alike.
   */
  measuredLabel: string;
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

const dayFormatter = new Intl.DateTimeFormat("de-DE", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

function readPurchase(
  { status, boughtAt, boughtPrice, boughtFrom, currency }: ProductRow,
  { quantity, priceThreshold }: ProductSpec,
): PurchaseView | null {
  if (status !== "done" || boughtAt === null) return null;
  const paid =
    boughtPrice === null ? null : fromMinorUnits(asMinorUnits(boughtPrice));
  return {
    on: dayFormatter.format(boughtAt),
    price:
      paid === null
        ? null
        : makePriceView({ amount: paid, quantity, basis: "total", currency }),
    delta:
      paid === null || priceThreshold === undefined
        ? null
        : makeDeltaView(
            paid,
            priceThreshold.amount *
              (priceThreshold.scope === "per_unit" ? quantity : 1),
          ),
    from: boughtFrom,
  };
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

function statusTokenFor(
  status: ProductStatus,
  targetReached: boolean,
  hasOpenReview: boolean,
): ProductStatusToken {
  if (status === "done") return "gekauft";
  if (status === "paused") return "pausiert";
  if (hasOpenReview) return "review";
  if (targetReached) return "ziel";
  return "aktiv";
}

export interface ProductRowData {
  row: ProductRow;
  points: PricePointRow[];
  openReviewCount: number;
  /** Absent when no run holds a record for this product — never zeroed. */
  runRecord?: ProductSummary["runRecord"];
  /** Measurements the user withdrew. They are not among `points`. */
  withdrawnCount?: number;
  /** Advertisements that fit. Their prices are not measured. */
  adCount?: number;
  /** The times of the planned searches. */
  schedule?: Schedule;
}

/** Builds a summary from already-loaded rows, so it is testable without a database. */
export function buildProductSummary({
  row,
  points,
  openReviewCount,
  runRecord = null,
  withdrawnCount = 0,
  adCount = 0,
  schedule = resolveSchedule(null, {}),
}: ProductRowData): ProductSummary {
  const spec = parseSpec(row.specJson);
  const basis = spec.priceThreshold?.scope ?? "total";

  // One entry per run, each at its cheapest comparable offer. The current
  // price, the trend and the moment it was checked all come from here, so they
  // cannot describe different offers.
  const measured = observePrices(points, spec).filter(isPriced);
  const newest = measured.at(-1);
  // A question about something that is bought is none any more.
  const hasOpenReview = openReviewCount > 0 && row.status !== "done";
  const purchase = readPurchase(row, spec);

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
      ? makeDeltaView(newest.best.value, spec.priceThreshold.amount)
      : null;

  const series = measured.map((observation) => observation.best.value);
  const first = series[0];
  const last = series.at(-1);

  // Per item or for all of them, but added up it is one purchase.
  const itemsPerValue = basis === "per_unit" ? spec.quantity : 1;

  // Seen from today's target, whatever it was when the price was measured.
  let atTargetSince: Date | null = null;
  if (spec.priceThreshold !== undefined) {
    for (const { at, best } of measured) {
      if (best.value > spec.priceThreshold.amount) atTargetSince = null;
      else atTargetSince ??= at;
    }
  }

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
    rhythm:
      row.status === "active"
        ? shortRhythm(row.searchInterval, schedule)
        : null,
    purchase,
    shortSpec: shortSpecLine(spec),
    quantity: spec.quantity,
    currency: row.currency,
    price:
      newest !== undefined
        ? makePriceView({
            amount: newest.best.value,
            quantity: spec.quantity,
            basis,
            currency: row.currency,
          })
        : null,
    target,
    delta,
    currentComparisonValue: newest?.best.value ?? null,
    gapToTarget:
      newest !== undefined && spec.priceThreshold !== undefined
        ? (newest.best.value - spec.priceThreshold.amount) * itemsPerValue
        : null,
    atTargetSince,
    sparkline: sparklinePath(series),
    sparklineTrend:
      first === undefined || last === undefined || first === last
        ? null
        : last > first
          ? "up"
          : "down",
    lastMeasuredAt: newest?.at ?? null,
    hasOpenReview,
    awaitingClarification: points.length > 0 && measured.length === 0,
    runRecord,
    measuredLabel:
      purchase !== null
        ? `gekauft am ${purchase.on}`
        : newest !== undefined
          ? formatMoment(newest.at)
          : describeNoResult(
              runRecord,
              openReviewCount,
              withdrawnCount,
              adCount,
            ),
  };
}

/**
 * The cell's text when a product has produced no price.
 *
 * The same order as `decideAbsence`, and its words wherever the list has no
 * number of its own to add: opening the product must not tell another story.
 */
function describeNoResult(
  runRecord: ProductSummary["runRecord"],
  openQuestions: number,
  withdrawn: number,
  ads: number,
): string {
  // These first: each of them can only exist because a run saw the offer, and
  // the outcome records may simply be younger.
  if (openQuestions > 0) {
    return absenceLabel({ kind: "awaiting-review", openQuestions });
  }
  if (withdrawn > 0) {
    return absenceLabel({ kind: "all-disregarded", withdrawn });
  }
  if (ads > 0) return absenceLabel({ kind: "only-ads", ads });

  // No record at all means no run has reached it — the budget ran out, the run
  // predates the records, or the product is newer than the last run.
  if (runRecord === null || runRecord.runsCovered === 0) {
    return absenceLabel({ kind: "never-searched" });
  }

  // The denominator is runs that reached *this* product, never the number of
  // recorded runs — a run that never got to it says nothing about it.
  return runRecord.runsWithoutResult === 1
    ? "nichts in 1 Suchlauf"
    : `nichts in ${runRecord.runsWithoutResult} Suchläufen`;
}

// ---------------------------------------------------------------------------
// Data access
// ---------------------------------------------------------------------------

export function loadProductSummaries(
  db: AppDatabase,
  env: Record<string, string | undefined> = process.env,
): ProductSummary[] {
  const rows = db.select().from(products).orderBy(products.id).all();
  const schedule = readSchedule(db, env);

  // One grouped read for the whole table. A per-row query would turn a list
  // into N round trips for a fact that is a single scan — and the list renders
  // every tracked product.
  const tallies = selectProductRunTallies(db);
  const withdrawnCounts = selectWithdrawnCounts(db);
  const adCounts = selectAdCounts(db);

  return rows.map((row) => {
    const points = selectPriceHistory(db, row.id);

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
      withdrawnCount: withdrawnCounts.get(row.id) ?? 0,
      adCount: adCounts.get(row.id) ?? 0,
      schedule,
    });
  });
}
