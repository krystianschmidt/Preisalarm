/**
 * Deciding whether a recorded price warrants notifying the user.
 *
 * Pure: product, specification, history in — verdict out. No database, no
 * clock, no network. The caller supplies the history, which is what makes the
 * deduplication rule testable without either.
 *
 * The interesting part is not the threshold comparison. It is that a run
 * repeated daily must not re-announce the same standing offer: the concept
 * names alert deduplication as load-bearing, the detail screen promises "nur
 * einmal alarmieren, bis der Preis wieder steigt", and until now nothing
 * defined what that means.
 */
import { comparisonValueOf, type StoredPricePoint } from "@/lib/price/stored";
import type { ProductSpec } from "@/lib/spec";

export type NotOwedReason =
  | "paused"
  | "alerts-disabled"
  | "no-threshold"
  | "unresolved-unit"
  | "above-target"
  | "already-announced";

export type AlertDecision =
  | { owed: true; comparisonValue: number }
  | { owed: false; reason: NotOwedReason };

export interface HistoryPoint extends StoredPricePoint {
  id: number;
}

export interface AlertDecisionInput {
  product: { status: "active" | "paused"; alertsEnabled: boolean };
  spec: ProductSpec;
  /** Price history oldest first, including the point being evaluated. */
  history: readonly HistoryPoint[];
  /** The point that was just recorded — must be the last of `history`. */
  point: HistoryPoint;
  /** Price-point ids that already produced an alert. */
  alertedPricePointIds: ReadonlySet<number>;
}

/**
 * Whether the announcement for the current below-target run is already spent.
 *
 * Walks back from the newest point to the first point ABOVE the threshold.
 * That stretch is the current below-target run; if any point in it was already
 * alerted, the good news has been delivered and nothing new has happened.
 *
 * Derived rather than stored as a flag on purpose: a flag needs something to
 * reset it, and whatever resets it becomes a second place the rule lives. This
 * way "survives a restart" is true by construction.
 */
function announcementAlreadySpent(
  input: AlertDecisionInput,
  threshold: number,
): boolean {
  const { history, spec, alertedPricePointIds } = input;

  for (let i = history.length - 1; i >= 0; i -= 1) {
    const past = history[i];
    if (past === undefined) continue;

    const value = comparisonValueOf(past, spec);
    // A point whose unit was never resolved says nothing either way: it
    // neither breaks the streak nor counts as an announcement.
    if (value === null) continue;

    // The price rose above the target — everything before this belongs to an
    // earlier run, and the previous announcement is spent.
    if (value > threshold) return false;

    if (alertedPricePointIds.has(past.id)) return true;
  }

  return false;
}

export function decideAlert(input: AlertDecisionInput): AlertDecision {
  const { product, spec, point } = input;

  // Pausing is the only complete brake the system has. It wins over the
  // alerting flag, not the other way round.
  if (product.status === "paused") return { owed: false, reason: "paused" };
  if (!product.alertsEnabled) return { owed: false, reason: "alerts-disabled" };

  const threshold = spec.priceThreshold;
  if (threshold === undefined) return { owed: false, reason: "no-threshold" };

  const value = comparisonValueOf(point, spec);
  if (value === null) return { owed: false, reason: "unresolved-unit" };

  if (value > threshold.amount) return { owed: false, reason: "above-target" };

  if (announcementAlreadySpent(input, threshold.amount)) {
    return { owed: false, reason: "already-announced" };
  }

  return { owed: true, comparisonValue: value };
}

/** German prose for a declined decision, for logs and diagnostics. */
export function describeDecision(decision: AlertDecision): string {
  if (decision.owed) return "Preisziel erreicht — Alarm fällig.";

  switch (decision.reason) {
    case "paused":
      return "Tracking pausiert — kein Alarm.";
    case "alerts-disabled":
      return "Benachrichtigung für dieses Produkt ausgeschaltet.";
    case "no-threshold":
      return "Kein Preisziel gesetzt — es gibt nichts zu unterschreiten.";
    case "unresolved-unit":
      return "Einheit des Preises ungeklärt — nicht vergleichbar.";
    case "above-target":
      return "Preis liegt über dem Ziel.";
    case "already-announced":
      return "Bereits gemeldet, seither war der Preis nie über dem Ziel.";
  }
}
