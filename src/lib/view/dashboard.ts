/**
 * Dashboard view model. Every figure derives from stored data — nothing here
 * is hard-coded, which is what separates this from the HTML prototype.
 */
import type { AppDatabase } from "@/db/index";
import { readQuota } from "@/db/quota";
import { readProblem } from "@/db/worker-status";
import { formatAmount } from "@/lib/price/format";
import { describeProblem, type ProblemText } from "@/lib/problem";

import { loadNews, type NewsEntry } from "./news";
import {
  formatMoment,
  loadProductSummaries,
  type ProductSummary,
} from "./product";
import { countOpenReviews } from "./review";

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
  href: string;
}

/**
 * How much of the portfolio the distance-to-target figure was drawn from.
 *
 * The figure necessarily omits any product it cannot compare: one tracked
 * without a target, one with no measurement yet, and one whose offers all have
 * an unresolved unit. The same goes for one priced in another currency.
 * **Each omission is correct** — there is no gap to a target that does not
 * exist, and no comparable price to subtract — so this is not a defect to be
 * fixed by including them.
 *
 * What it is, is a total drawn from a subset presenting itself as a portfolio
 * total. The caption used to say „Differenz zu allen Zielen"; the same screen
 * could at that moment be listing one of the omitted products as needing
 * attention. Stating the scope is the whole fix.
 */
export interface SavingCoverage {
  /** Products that contributed a gap. */
  counted: number;
  /** Products considered. Equal to `counted` when nothing was omitted. */
  total: number;
}

export interface ReachedTarget {
  product: ProductSummary;
  /** Since when the price has been at or below the target without a break. */
  since: string;
}

/** What is read beside the products. */
export interface DashboardFacts {
  openReviewCount: number;
  news: NewsEntry[];
  /** Why the planned searches bring nothing, or null while they do. */
  problem: ProblemText | null;
}

export interface DashboardView extends Omit<DashboardFacts, "openReviewCount"> {
  kpis: DashboardKpi[];
  attention: AttentionEntry[];
  /** Most recent first. */
  reachedTargets: ReachedTarget[];
  watchlist: ProductSummary[];
  /** How many are watched and not on the list above. */
  unlisted: number;
  savingCoverage: SavingCoverage;
  isEmpty: boolean;
}

/** As many as fit beside the reached targets. */
const WATCHLIST_LENGTH = 8;

export function buildDashboard(
  all: ProductSummary[],
  { openReviewCount, news, problem }: DashboardFacts,
): DashboardView {
  // What is bought is over. It counts for nothing here.
  const summaries = all.filter((s) => s.status !== "done");
  const active = summaries.filter((s) => s.status === "active");
  const reached = summaries.filter((s) => s.delta?.targetReached === true);

  // Products already at or below target contribute nothing to the gap, and
  // neither does one that cannot be compared at all. Both are correct; what
  // the figure must not do is present the result as covering everything, so
  // the contributors are counted as they are summed.
  const short = summaries.filter((summary) => (summary.gapToTarget ?? 0) > 0);
  const currency = mostCommonCurrency(short.length > 0 ? short : summaries);
  const contributing = short.filter((entry) => entry.currency === currency);

  const savingPotential = contributing.reduce(
    (total, summary) => total + (summary.gapToTarget ?? 0),
    0,
  );

  const savingCoverage: SavingCoverage = {
    counted: contributing.length,
    total: summaries.length,
  };

  const attention: AttentionEntry[] = [
    ...summaries
      .filter((s) => s.hasOpenReview)
      .map((s) => ({
        productId: s.id,
        title: s.title,
        reason: "Frage offen",
        href: `/review#produkt-${s.id}`,
      })),
    ...summaries
      .filter((s) => s.awaitingClarification)
      .map((s) => ({
        productId: s.id,
        title: s.title,
        reason: "Angebote noch nicht eindeutig zuzuordnen",
        href: `/produkte/${s.id}`,
      })),
  ];

  return {
    kpis: [
      {
        label: "Aktive Produkte",
        value: String(active.length),
        caption: describeActivity(summaries),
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
        label: "Offene Fragen",
        value: String(openReviewCount),
        caption:
          openReviewCount === 0 ? "nichts zu tun" : "warten auf deine Antwort",
        // The queue itself, not a filtered product list: it is where the
        // questions can be answered.
        href: "/review",
        tone: "warn",
      },
      {
        label: "Ersparnis-Potenzial",
        value: formatAmount(savingPotential, currency),
        // Says what it covers. The old wording — „Differenz zu allen Zielen" —
        // claimed the whole portfolio while omitting every product without a
        // target, without a measurement, or without a resolvable unit.
        caption: describeSavingCoverage(savingCoverage),
        href: "/produkte",
        tone: "neutral",
      },
    ],
    news,
    problem,
    attention,
    reachedTargets: reached
      .flatMap((product) =>
        product.atTargetSince === null
          ? []
          : [{ product, at: product.atTargetSince }],
      )
      .sort((a, b) => b.at.getTime() - a.at.getTime())
      .map(({ product, at }) => ({ product, since: formatMoment(at) })),
    watchlist: summaries.slice(0, WATCHLIST_LENGTH),
    unlisted: Math.max(0, summaries.length - WATCHLIST_LENGTH),
    savingCoverage,
    isEmpty: all.length === 0,
  };
}

/** How often they are searched, the most common first, and what is paused. */
function describeActivity(summaries: ProductSummary[]): string {
  const counts = new Map<string, number>();
  for (const { rhythm } of summaries) {
    if (rhythm !== null) counts.set(rhythm, (counts.get(rhythm) ?? 0) + 1);
  }
  const groups = [...counts].sort(([, a], [, b]) => b - a);

  const paused = summaries.filter((s) => s.status === "paused").length;
  if (paused > 0) groups.push(["pausiert", paused]);

  const [only] = groups;
  if (only === undefined) return "gerade keine";
  return groups.length === 1
    ? only[0]
    : groups.map(([label, count]) => `${label}: ${count}`).join(" · ");
}

/** Amounts in different currencies have no sum, so one of them is chosen. */
function mostCommonCurrency(summaries: ProductSummary[]): string {
  const counts = new Map<string, number>();
  for (const { currency } of summaries) {
    counts.set(currency, (counts.get(currency) ?? 0) + 1);
  }

  const [first] = [...counts].sort(([, a], [, b]) => b - a);
  return first?.[0] ?? "EUR";
}

/**
 * Only qualifies when there is something to qualify.
 *
 * A figure covering every product needs no scope, and printing „aus 4 von 4"
 * on every dashboard would train the reader to stop reading it — which is
 * exactly what has to be noticed on the day it says „aus 2 von 4".
 */
function describeSavingCoverage(coverage: SavingCoverage): string {
  if (coverage.total === 0) return "Differenz zu den Zielen";
  if (coverage.counted === coverage.total) return "Differenz zu den Zielen";

  return `Differenz aus ${coverage.counted} von ${coverage.total} Produkten`;
}

export function loadDashboard(
  db: AppDatabase,
  now = new Date(),
): DashboardView {
  const problem = readProblem(db);
  return buildDashboard(loadProductSummaries(db), {
    openReviewCount: countOpenReviews(db),
    news: loadNews(db, now),
    problem:
      problem === null
        ? null
        : describeProblem(problem.kind, readQuota(db)?.renewsOn ?? null, now),
  });
}
