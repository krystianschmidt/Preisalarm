/**
 * Dashboard view model. Every figure derives from stored data — nothing here
 * is hard-coded, which is what separates this from the HTML prototype.
 */
import { eq } from "drizzle-orm";

import type { AppDatabase } from "@/db/index";
import { reviewItems } from "@/db/schema";
import { formatAmount } from "@/lib/price/format";

import { loadProductSummaries, type ProductSummary } from "./product";

export interface DashboardKpi {
  label: string;
  value: string;
  caption: string;
  href: string;
  tone: "neutral" | "good" | "warn";
}

export interface AttentionEntry {
  productId: number;
  title: string;
  reason: string;
  tone: "warn" | "up";
}

export interface DashboardView {
  kpis: DashboardKpi[];
  attention: AttentionEntry[];
  reachedTargets: ProductSummary[];
  watchlist: ProductSummary[];
  isEmpty: boolean;
}

export function buildDashboard(
  summaries: ProductSummary[],
  openReviewCount: number,
): DashboardView {
  const active = summaries.filter((s) => s.status === "active");
  const reached = summaries.filter((s) => s.delta?.targetReached === true);

  // Products already at or below target contribute nothing to the gap.
  const savingPotential = summaries.reduce((total, summary) => {
    if (summary.delta?.targetReached !== false) return total;
    if (
      summary.currentComparisonValue === null ||
      summary.targetAmount === null
    ) {
      return total;
    }
    return total + (summary.currentComparisonValue - summary.targetAmount);
  }, 0);

  const attention: AttentionEntry[] = [
    ...summaries
      .filter((s) => s.hasOpenReview)
      .map((s) => ({
        productId: s.id,
        title: s.title,
        reason: "Treffer wartet auf Prüfung",
        tone: "warn" as const,
      })),
    ...summaries
      .filter((s) => s.sparklineTrend === "up" && !s.delta?.targetReached)
      .map((s) => ({
        productId: s.id,
        title: s.title,
        reason: `Preis gestiegen${s.delta ? ` · ${s.delta.formatted} zum Ziel` : ""}`,
        tone: "up" as const,
      })),
    ...summaries
      .filter((s) => s.awaitingClarification)
      .map((s) => ({
        productId: s.id,
        title: s.title,
        reason: "Angebote noch nicht eindeutig zuzuordnen",
        tone: "warn" as const,
      })),
  ];

  return {
    kpis: [
      {
        label: "Aktive Produkte",
        value: String(active.length),
        caption:
          summaries.length === active.length
            ? "alle Produkte aktiv"
            : `${summaries.length - active.length} pausiert`,
        href: "/produkte",
        tone: "neutral",
      },
      {
        label: "Ziele erreicht",
        value: String(reached.length),
        caption: reached.length === 0 ? "noch keines" : "unter Preisziel",
        href: "/produkte?status=ziel",
        tone: "good",
      },
      {
        label: "Offene Reviews",
        value: String(openReviewCount),
        caption: openReviewCount === 0 ? "nichts zu prüfen" : "Prüfung nötig",
        // The queue itself, not a filtered product list. The KPI says
        // "Prüfung nötig", so it has to lead somewhere the check can be done.
        href: "/review",
        tone: "warn",
      },
      {
        label: "Ersparnis-Potenzial",
        value: formatAmount(savingPotential),
        caption: "Differenz zu allen Zielen",
        href: "/produkte",
        tone: "neutral",
      },
    ],
    attention,
    reachedTargets: reached,
    watchlist: summaries.slice(0, 5),
    isEmpty: summaries.length === 0,
  };
}

export function loadDashboard(db: AppDatabase): DashboardView {
  const summaries = loadProductSummaries(db);
  const openReviewCount = db
    .select({ id: reviewItems.id })
    .from(reviewItems)
    .where(eq(reviewItems.status, "open"))
    .all().length;

  return buildDashboard(summaries, openReviewCount);
}
