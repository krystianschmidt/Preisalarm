/**
 * Deciding and delivering for one recorded price point.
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
import { inArray } from "drizzle-orm";

import type { AppDatabase } from "@/db/index";
import { selectPriceHistory } from "@/db/queries";
import { alerts, type ProductRow } from "@/db/schema";
import { formatAmount, makeUnitLabel } from "@/lib/price/format";
import { asMinorUnits, fromMinorUnits, toMinorUnits } from "@/lib/price/money";
import { parseSpec } from "@/lib/spec";
import { sendAlert, type NtfyDeps } from "@/lib/notify/ntfy";

import { decideAlert, type AlertDecision } from "./decide";

export type AlertOutcome =
  | { sent: true; comparisonValue: number }
  | { sent: false; declined: AlertDecision }
  | { sent: false; failed: string; status?: number };

/**
 * Evaluates the newest price point of a product and notifies if owed.
 *
 * Reads history rather than taking it, because the deduplication rule needs
 * the full below-target run and the caller has no reason to know that.
 */
export async function runAlertForProduct(
  db: AppDatabase,
  product: ProductRow,
  deps: NtfyDeps = {},
): Promise<AlertOutcome> {
  const spec = parseSpec(product.specJson);

  // Withdrawn measurements are excluded here, not filtered afterwards. The
  // dedup rule is derived rather than stored so that it always reflects the
  // recorded history; a measurement the user disowned is no longer part of
  // that history, and leaving it in the walk would keep a product silent for
  // a reason no screen shows.
  const history = selectPriceHistory(db, product.id);

  const newest = history.at(-1);
  if (newest === undefined) {
    return { sent: false, declined: { owed: false, reason: "above-target" } };
  }

  const alerted = new Set(
    db
      .select({ pricePointId: alerts.pricePointId })
      .from(alerts)
      .where(
        inArray(
          alerts.pricePointId,
          history.map((p) => p.id),
        ),
      )
      .all()
      .map((row) => row.pricePointId),
  );

  const decision = decideAlert({
    product: { status: product.status, alertsEnabled: product.alertsEnabled },
    spec,
    history,
    point: newest,
    alertedPricePointIds: alerted,
  });

  if (!decision.owed) return { sent: false, declined: decision };

  // Captured here, from the specification the decision just used. `decideAlert`
  // declines with `no-threshold` when there is none, so an owed decision means
  // this is present — the type cannot say so, hence the guard.
  //
  // Read now rather than at the insert below, and never re-read from the
  // product afterwards: this is the value that caused the alert, and the
  // product's target is editable at any time.
  const firedAgainst = spec.priceThreshold;
  if (firedAgainst === undefined) return { sent: false, declined: decision };

  const result = await sendAlert(
    {
      productTitle: product.title,
      price: formatAmount(decision.comparisonValue, product.currency),
      unitLabel: makeUnitLabel(spec.quantity, firedAgainst.scope),
      target: formatAmount(firedAgainst.amount, product.currency),
      merchant: newest.source,
      offerUrl: newest.url,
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
      pricePointId: newest.id,
      sentAt: new Date(),
      channel: "ntfy",
      // The reason, recorded with the event. Without it the history could only
      // be explained by reading a target that may have changed since.
      thresholdAmount: toMinorUnits(firedAgainst.amount),
      thresholdScope: firedAgainst.scope,
      comparisonValue: toMinorUnits(decision.comparisonValue),
      // The third input, and the one that says what the two amounts mean.
      quantity: spec.quantity,
    })
    .run();

  return { sent: true, comparisonValue: decision.comparisonValue };
}

/** Reads a stored amount for display. Re-exported for the manual test script. */
export function storedAmount(minor: number): number {
  return fromMinorUnits(asMinorUnits(minor));
}
