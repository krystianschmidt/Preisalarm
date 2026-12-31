/**
 * Turning a stored price point into a value that can be compared with a
 * threshold.
 *
 * Lived in the view layer while the view was its only consumer. The alerting
 * layer needs the same conversion and must not import from view, so it moved
 * here — where a price concern belongs anyway.
 *
 * The conversion is the project's central trap in three lines: a stored amount
 * covers whatever bundle the merchant sold, and comparing it against a target
 * without dividing by that bundle count is a 4x error in the direction that
 * fires false alerts.
 */
import type { ProductSpec } from "../spec";
import { asMinorUnits, fromMinorUnits } from "./money";
import { costOnBasis } from "./unit";

export interface StoredPricePoint {
  price: number;
  bundleCount: number | null;
}

/**
 * `null` when the point's unit was never resolved — such a measurement is not
 * comparable, and inventing a value for it would undo the whole point of the
 * unknown verdict.
 */
export function comparisonValueOf(
  point: StoredPricePoint,
  spec: Pick<ProductSpec, "priceThreshold" | "quantity">,
): number | null {
  if (point.bundleCount === null || point.bundleCount < 1) return null;

  return costOnBasis(
    {
      price: fromMinorUnits(asMinorUnits(point.price)),
      bundleCount: point.bundleCount,
    },
    spec.quantity,
    spec.priceThreshold?.scope ?? "total",
  );
}
