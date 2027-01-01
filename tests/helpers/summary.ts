import { emptySummary, type RunSummary } from "@/lib/pipeline/run";
import type { ProductSummary } from "@/lib/view/product";

/** A run that did nothing; a test overrides what it is about. */
export function makeRunSummary(
  overrides: Partial<RunSummary> = {},
): RunSummary {
  return { ...emptySummary(), ...overrides };
}

/** A product nobody has searched yet; a test overrides what it is about. */
export function makeSummary(
  overrides: Partial<ProductSummary> = {},
): ProductSummary {
  return {
    id: 1,
    title: "Winterreifen 205/55 R16",
    type: "category",
    status: "active",
    statusToken: "aktiv",
    onRequestOnly: false,
    shortSpec: "205/55 R16 · 4 Stk",
    quantity: 4,
    currency: "EUR",
    price: null,
    target: null,
    delta: null,
    currentComparisonValue: null,
    gapToTarget: null,
    atTargetSince: null,
    sparkline: null,
    sparklineTrend: null,
    lastMeasuredAt: null,
    hasOpenReview: false,
    awaitingClarification: false,
    runRecord: null,
    measuredLabel: "noch nicht gesucht",
    purchase: null,
    ...overrides,
  };
}
