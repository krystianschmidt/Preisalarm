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
import { selectOffers } from "@/db/offers";
import { selectPriceHistory } from "@/db/queries";
import { alerts, type PricePointRow, type ProductRow } from "@/db/schema";
import { readSetting } from "@/db/settings";
import { deliver } from "@/lib/notify/deliver";
import type { NtfyDeps } from "@/lib/notify/ntfy";
import { toMinorUnits } from "@/lib/price/money";
import { sameObservation } from "@/lib/price/observations";
import { strikinglyBelow, usualPriceAmong } from "@/lib/price/usual";
import { listingKey } from "@/lib/search/offer";
import { parseSpec } from "@/lib/spec";

import { decideAlert, type NotOwedReason, type OwedAlert } from "./decide";
import type { AlertKind } from "./kinds";
import { composeAlert } from "./message";
import { forgetNews, selectNews, type NewOffer } from "./news";

export type AlertOutcome =
  | { sent: true; kind: AlertKind; comparisonValue: number | null }
  | { sent: false; declined: NotOwedReason }
  | { sent: false; failed: string; status?: number };

/** What the record of a message refers to. */
function pointAnnounced(
  owed: OwedAlert<PricePointRow>,
  news: readonly NewOffer[],
  history: readonly PricePointRow[],
  measuredAt: Date,
): { point: PricePointRow; value: number } | null {
  if (owed.kind !== "new-offers") return owed.best;

  const [first] = news;
  if (first === undefined || first.value === null) return null;
  const point = history.find(
    ({ timestamp, source, url, rawTitle }) =>
      sameObservation(timestamp, measuredAt) &&
      listingKey({ merchant: source, url, rawTitle: rawTitle ?? "" }) ===
        first.key,
  );
  return point === undefined ? null : { point, value: first.value };
}

/**
 * Evaluates what a run found for a product and notifies if owed.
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
  const news = selectNews(db, product, spec, measuredAt);

  // By product, not by a list of the history's ids: that list grows with every
  // run, and SQLite refuses a statement with too many bound values.
  const announced = new Set(
    db
      .select({ pricePointId: alerts.pricePointId })
      .from(alerts)
      .where(eq(alerts.productId, product.id))
      .all()
      .flatMap(({ pricePointId }) => pricePointId ?? []),
  );

  const decision = decideAlert({
    product,
    spec,
    history,
    measuredAt,
    alertedPricePointIds: announced,
    untold: news.length,
  });
  if (!decision.owed) return { sent: false, declined: decision.reason };

  // Everything below comes from the decision, never re-read from the product:
  // these are the values that caused the alert, and the product's target is
  // editable at any time.
  const { kind, threshold } = decision;
  const announcedNow = pointAnnounced(decision, news, history, measuredAt);
  const keyInFront =
    kind === "new-offers" || announcedNow === null
      ? null
      : listingKey({
          merchant: announcedNow.point.source,
          url: announcedNow.point.url,
          rawTitle: announcedNow.point.rawTitle ?? "",
        });

  const found = selectOffers(db, product.id);
  const usual = usualPriceAmong(spec, found, measuredAt);
  const { best } = decision;
  const notification = composeAlert({
    product,
    spec,
    owed: decision,
    usually:
      best === null
        ? null
        : strikinglyBelow(
            best.value,
            usual(
              best.point,
              found.find(({ key }) => key === keyInFront)?.modelKey ?? null,
            ),
          ),
    news: news
      .filter(({ key }) => key !== keyInFront)
      .map((row) => ({
        ...row,
        usually:
          row.value === null
            ? null
            : strikinglyBelow(row.value, usual(row.offer, row.modelKey)),
      })),
    appAddress: readSetting(db, "appAddress"),
  });
  const { result, sentAt, heldUntil } = await deliver(db, notification, deps);

  if (!result.delivered) {
    // Nothing recorded: the product stays eligible and the next run retries
    // naturally. A retry loop here would be a second mechanism doing the same
    // thing, and the two would drift apart.
    return result.status === undefined
      ? { sent: false, failed: result.reason }
      : { sent: false, failed: result.reason, status: result.status };
  }

  db.transaction((tx) => {
    tx.insert(alerts)
      .values({
        productId: product.id,
        pricePointId: announcedNow?.point.id ?? null,
        sentAt,
        channel: "ntfy",
        kind,
        message: notification.message,
        heldUntil,
        // The reason, recorded with the event. Without it the history could
        // only be explained by reading a target that may have changed since.
        thresholdAmount:
          threshold === null ? null : toMinorUnits(threshold.amount),
        thresholdScope: threshold?.scope ?? "total",
        comparisonValue:
          announcedNow === null ? null : toMinorUnits(announcedNow.value),
        // The third input, and the one that says what the two amounts mean.
        quantity: spec.quantity,
      })
      .run();
    forgetNews(tx, product.id);
  });

  return {
    sent: true,
    kind,
    comparisonValue: announcedNow?.value ?? null,
  };
}
