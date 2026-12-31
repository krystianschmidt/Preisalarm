/**
 * Deciding and delivering for what one run recorded about one product.
 *
 * The ordering here is the load-bearing part: the alert record is written only
 * after delivery succeeds. Writing it first and then failing to deliver would
 * leave a product believing it announced something the user never saw — and
 * because the price is still below target, it would stay silent until the
 * price rises and falls again. Silence caused by a failed send is the worst
 * outcome available.
 *
 * The opposite risk is real but smaller: a crash between sending and recording
 * produces one duplicate announcement on the next run. A duplicate is
 * recoverable; permanent silence is not.
 */
import { eq } from "drizzle-orm";

import type { AppDatabase } from "@/db/index";
import { selectPriceHistory } from "@/db/queries";
import { alerts, type ProductRow } from "@/db/schema";
import { formatAmount, formatStored, makeUnitLabel } from "@/lib/price/format";
import { asMinorUnits, toMinorUnits } from "@/lib/price/money";
import { parseSpec } from "@/lib/spec";
import { sendAlert, type NtfyDeps } from "@/lib/notify/ntfy";

import { decideAlert, type NotOwedReason } from "./decide";

export type AlertOutcome =
  | { sent: true; comparisonValue: number }
  | { sent: false; declined: NotOwedReason }
  | { sent: false; failed: string; status?: number };

/**
 * Evaluates what a run measured for a product and notifies if owed.
 *
 * `measuredAt` is the moment the run stamped on its price points. Reads the
 * history rather than taking it, because the deduplication rule needs the full
 * below-target stretch and the caller has no reason to know that.
 */
export async function runAlertForProduct(
  db: AppDatabase,
  product: ProductRow,
  measuredAt: Date,
  deps: NtfyDeps = {},
): Promise<AlertOutcome> {
  const spec = parseSpec(product.specJson);

  // Withdrawn measurements are excluded here, not filtered afterwards. The
  // dedup rule is derived rather than stored so that it always reflects the
  // recorded history; a measurement the user disowned is no longer part of
  // that history, and leaving it in the walk would keep a product silent for
  // a reason no screen shows.
  const history = selectPriceHistory(db, product.id);

  // By product, not by a list of the history's ids: that list grows with every
  // run, and SQLite refuses a statement with too many bound values.
  const alerted = new Set(
    db
      .select({ pricePointId: alerts.pricePointId })
      .from(alerts)
      .where(eq(alerts.productId, product.id))
      .all()
      .map((row) => row.pricePointId),
  );

  const decision = decideAlert({
    product: { status: product.status, alertsEnabled: product.alertsEnabled },
    spec,
    history,
    measuredAt,
    alertedPricePointIds: alerted,
  });

  if (!decision.owed) return { sent: false, declined: decision.reason };

  // Everything below comes from the decision, never re-read from the product:
  // these are the values that caused the alert, and the product's target is
  // editable at any time.
  const { point, comparisonValue, threshold } = decision;

  const result = await sendAlert(
    {
      productTitle: product.title,
      price: formatAmount(comparisonValue, product.currency),
      unitLabel: makeUnitLabel(spec.quantity, threshold.scope),
      offered:
        point.bundleCount === spec.quantity
          ? null
          : `${point.bundleCount} Stück für ${formatStored(asMinorUnits(point.price), product.currency)}`,
      target: formatAmount(threshold.amount, product.currency),
      merchant: point.source,
      offerUrl: point.url,
    },
    deps,
  );

  if (!result.delivered) {
    // Nothing recorded: the product stays eligible and the next run retries
    // naturally. A retry loop here would be a second mechanism doing the same
    // thing, and the two would drift apart.
    return result.status === undefined
      ? { sent: false, failed: result.reason }
      : { sent: false, failed: result.reason, status: result.status };
  }

  db.insert(alerts)
    .values({
      productId: product.id,
      pricePointId: point.id,
      sentAt: new Date(),
      channel: "ntfy",
      // The reason, recorded with the event. Without it the history could only
      // be explained by reading a target that may have changed since.
      thresholdAmount: toMinorUnits(threshold.amount),
      thresholdScope: threshold.scope,
      comparisonValue: toMinorUnits(comparisonValue),
      // The third input, and the one that says what the two amounts mean.
      quantity: spec.quantity,
    })
    .run();

  return { sent: true, comparisonValue };
}
