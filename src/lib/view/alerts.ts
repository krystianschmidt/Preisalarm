/**
 * The record of what was announced, prepared for rendering.
 *
 * Every value on an entry comes from the alert row or from the price point it
 * points at — both immutable. **Nothing is read from the product's current
 * specification**, because the whole point of this screen is to be true about
 * the past, and the target is editable at any time. The one thing taken from
 * the product is its title, so the entry can be labelled and linked.
 *
 * Two things are deliberately absent:
 *
 * - **No delivery claim.** The row exists because the notification service
 *   accepted the request. Whether a device was reached has never been
 *   verified from this project — see docs/findings/ntfy-zustellung.md.
 * - **No statement about the offer now.** That would need a fresh request,
 *   spending metered quota from a screen opened to read.
 */
import { desc, eq } from "drizzle-orm";

import type { AppDatabase } from "@/db/index";
import { alerts, pricePoints, products } from "@/db/schema";
import type { AlertKind } from "@/lib/alert/kinds";
import {
  formatAmount,
  formatStored,
  makeOfferPriceView,
  makeUnitLabel,
  type PriceView,
} from "@/lib/price/format";
import { asMinorUnits, fromMinorUnits } from "@/lib/price/money";
import type { ThresholdScope } from "@/lib/price/unit";

import { describeDisregardReason } from "./disregard";
import { formatMoment } from "./product";

export interface AlertEntry {
  id: number;
  productId: number;
  productTitle: string;
  /** What it was about, in two words. */
  subject: string;
  /**
   * What the decision compared, with what it covered. Null on records written
   * before the reason was stored — an amount whose basis is unknown is not a
   * price this screen is willing to state.
   */
  triggeringPrice: PriceView | null;
  /**
   * The price the merchant listed, labelled with the offer's OWN bundle count.
   * Both values come from the price point, which is a measurement and never
   * changes. Null for a message about advertisements, which name no price.
   */
  listedPrice: PriceView | null;
  /**
   * The offers, as the message named them. Empty for a message about a single
   * price, which the rest of the entry says already.
   */
  named: string[];
  /** The target in force when it fired. Null without one, or unrecorded. */
  threshold: PriceView | null;
  /** Signed difference, only when both sides come from the record. */
  delta: string | null;
  /** True when the reason cannot be shown, so the screen can say so. */
  reasonUnknown: boolean;
  /**
   * Set when the user withdrew the measurement afterwards. Read from the
   * measurement's own mark, so it is true whenever it appears and gone when
   * the measurement counts again.
   */
  withdrawn: { reason: string; at: string } | null;
  merchant: string | null;
  offerUrl: string | null;
  sentAt: string;
  /** „nach der Ruhezeit, 07:00“ where it was held back. */
  heldUntil: string | null;
  channel: string;
}

const SUBJECTS: Record<AlertKind, string> = {
  target: "Preisziel erreicht",
  fall: "Preissturz",
  low: "Neuer Tiefstpreis",
  "new-offers": "Neu gefunden",
};

const timeFormatter = new Intl.DateTimeFormat("de-DE", {
  hour: "2-digit",
  minute: "2-digit",
});

export type AlertGroupKey = "heute" | "woche" | "aelter";

export interface AlertGroup {
  key: AlertGroupKey;
  label: string;
  entries: AlertEntry[];
}

const GROUP_LABELS: Record<AlertGroupKey, string> = {
  heute: "Heute",
  woche: "Diese Woche",
  aelter: "Älter",
};

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Which bucket a moment falls into.
 *
 * Takes `now` rather than reading the clock: this runs on the server for a
 * request, and a clock read during render is the impurity the chart's range
 * buttons already had once.
 */
export function groupFor(sentAt: Date, now: Date): AlertGroupKey {
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);

  if (sentAt.getTime() >= startOfToday.getTime()) return "heute";
  if (sentAt.getTime() >= startOfToday.getTime() - 6 * DAY_MS) return "woche";
  return "aelter";
}

/**
 * A recorded amount together with what it covered.
 *
 * Both the basis and the quantity come from the alert row, never from the
 * product — the label is half the claim, and a label borrowed from today's
 * specification would misdescribe a past amount by a factor of four the first
 * time someone changes a set size.
 */
function recordedPrice(
  minor: number,
  scope: ThresholdScope,
  quantity: number,
  currency: string,
): PriceView {
  return {
    formatted: formatStored(asMinorUnits(minor), currency),
    unitLabel: makeUnitLabel(quantity, scope),
    basis: scope,
  };
}

/**
 * What the merchant published, labelled with the offer's own bundle count.
 *
 * Both halves come from the price point, so this is available even when the
 * decision's reason is not. A null count says the coverage was never recorded —
 * a bare amount would read as "one item", which is the guess the whole
 * per-unit-versus-per-set machinery exists to refuse.
 */
function listedPrice(
  minor: number,
  bundleCount: number | null,
  currency: string,
): PriceView {
  const amount = fromMinorUnits(asMinorUnits(minor));
  if (bundleCount === null) {
    return {
      formatted: formatAmount(amount, currency),
      unitLabel: "Stückzahl nicht aufgezeichnet",
      basis: "total",
    };
  }
  return makeOfferPriceView(amount, bundleCount, currency);
}

/** Signed, so a reader sees at a glance how far under the target it landed. */
function formatDelta(
  comparison: number,
  threshold: number,
  currency: string,
): string {
  const difference = fromMinorUnits(asMinorUnits(comparison - threshold));
  const sign = difference > 0 ? "+" : "";
  return `${sign}${formatAmount(difference, currency)}`;
}

export function loadAlertHistory(db: AppDatabase, now: Date): AlertGroup[] {
  const rows = db
    .select({
      alert: alerts,
      point: pricePoints,
      productTitle: products.title,
      productCurrency: products.currency,
    })
    .from(alerts)
    .leftJoin(pricePoints, eq(alerts.pricePointId, pricePoints.id))
    .innerJoin(products, eq(alerts.productId, products.id))
    .orderBy(desc(alerts.sentAt))
    .all();

  const buckets = new Map<AlertGroupKey, AlertEntry[]>();

  for (const { alert, point, productTitle, productCurrency } of rows) {
    const currency = point?.currency ?? productCurrency;

    // All of it or none. Two amounts, the basis they share and the quantity
    // that basis refers to are one claim, not four independent fields —
    // completing a partial record from the product's present specification is
    // exactly the falsehood this screen exists to avoid. Only a message about
    // the target cannot do without one.
    const recorded =
      alert.comparisonValue !== null &&
      (alert.thresholdAmount !== null || alert.kind !== "target") &&
      alert.thresholdScope !== null &&
      alert.quantity !== null
        ? {
            comparison: alert.comparisonValue,
            threshold: alert.thresholdAmount,
            scope: alert.thresholdScope,
            quantity: alert.quantity,
          }
        : null;
    const { kind, message, heldUntil } = alert;

    const entry: AlertEntry = {
      id: alert.id,
      productId: alert.productId,
      productTitle,
      subject: SUBJECTS[kind],
      named:
        kind === "new-offers" && message !== null ? message.split("\n") : [],
      triggeringPrice:
        recorded === null
          ? null
          : recordedPrice(
              recorded.comparison,
              recorded.scope,
              recorded.quantity,
              currency,
            ),
      listedPrice:
        point === null
          ? null
          : listedPrice(point.price, point.bundleCount, currency),
      threshold:
        recorded === null || recorded.threshold === null
          ? null
          : recordedPrice(
              recorded.threshold,
              recorded.scope,
              recorded.quantity,
              currency,
            ),
      delta:
        recorded === null || recorded.threshold === null
          ? null
          : formatDelta(recorded.comparison, recorded.threshold, currency),
      reasonUnknown: recorded === null && kind === "target",
      withdrawn:
        point === null || point.disregardedAt === null
          ? null
          : {
              reason: describeDisregardReason(point.disregardedReason),
              at: formatMoment(point.disregardedAt),
            },
      merchant: point?.source ?? null,
      offerUrl: point?.url ?? null,
      sentAt: formatMoment(alert.sentAt),
      heldUntil:
        heldUntil === null
          ? null
          : `${heldUntil > now ? "kommt nach" : "nach"} der Ruhezeit, ${timeFormatter.format(heldUntil)}`,
      channel: alert.channel,
    };

    const key = groupFor(alert.sentAt, now);
    buckets.set(key, [...(buckets.get(key) ?? []), entry]);
  }

  // Fixed order, and only groups that have something in them.
  return (["heute", "woche", "aelter"] as const)
    .filter((key) => (buckets.get(key)?.length ?? 0) > 0)
    .map((key) => ({
      key,
      label: GROUP_LABELS[key],
      entries: buckets.get(key)!,
    }));
}
