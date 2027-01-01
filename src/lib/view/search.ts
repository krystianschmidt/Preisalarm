/**
 * Searching on request: whether it is possible, what it costs, what is
 * happening, what came of it.
 */
import type { AppDatabase } from "@/db/index";
import { selectLastAnswer, selectOpenJob, type JobRequest } from "@/db/jobs";
import { selectActiveProducts, selectLastSearched } from "@/db/queries";
import { readQuota } from "@/db/quota";
import type { JobRow, ProductRow } from "@/db/schema";
import { readWorkerReport } from "@/db/worker-status";
import { usedTimeZone } from "@/lib/config";
import { describeEmptyQuota } from "@/lib/problem";
import { nextSearch } from "@/lib/schedule";
import { parseSpec, searchesPerRun } from "@/lib/spec";

import { describeAbsentWorker } from "./worker";
import { formatDay, formatWhen } from "./when";

export interface RequestView {
  state: "idle" | "waiting" | "running";
  /** What the last request brought, while it is still news. */
  answer: { ok: boolean; message: string } | null;
  /** Why a request would lead nowhere right now, or null. */
  unavailable: string | null;
}

/** How long an answer is shown. Later it would pass for the current state. */
const NEWS_MS = 15 * 60 * 1000;

function toAnswer(job: JobRow | null, now: Date): RequestView["answer"] {
  if (job?.finishedAt == null || job.message === null) return null;
  if (now.getTime() - job.finishedAt.getTime() > NEWS_MS) return null;
  return { ok: job.outcome === "done", message: job.message };
}

/** That there is nothing left to search with, or null. */
function describeNoSearches(db: AppDatabase, now: Date): string | null {
  const quota = readQuota(db);
  if (quota === null || quota.searchesLeft > 0) return null;
  const { renewsOn } = quota;
  // The day has come, and the number is from before it.
  if (renewsOn !== null && new Date(`${renewsOn}T00:00`) <= now) return null;
  return describeEmptyQuota(renewsOn, now);
}

/** What takes searches from the allowance. */
const SEARCHING: ReadonlySet<JobRequest["kind"]> = new Set([
  "search",
  "details",
]);

export function loadRequest(
  db: AppDatabase,
  request: JobRequest,
  now = new Date(),
): RequestView {
  const open = selectOpenJob(db, request);
  const absent = describeAbsentWorker(readWorkerReport(db), now);

  return {
    state:
      open === null ? "idle" : open.startedAt === null ? "waiting" : "running",
    answer: open === null ? toAnswer(selectLastAnswer(db, request), now) : null,
    unavailable:
      absent !== null
        ? [absent.label, absent.detail].join(". ")
        : open === null && SEARCHING.has(request.kind)
          ? describeNoSearches(db, now)
          : null,
  };
}

export interface SearchView extends RequestView {
  /** Searches one click takes from the allowance. */
  cost: number;
  /** Searches left, as far as known. */
  left: number | null;
}

/** How many searches a specification takes, or none if it cannot be read. */
export function searchesFor(product: ProductRow): number {
  try {
    return searchesPerRun(parseSpec(product.specJson));
  } catch {
    // Its own screen reports it. One broken product must not take the rest.
    return 0;
  }
}

export interface ProductSearchView extends SearchView {
  /** „Zuletzt gesucht heute 06:00 · nächste Suche morgen 06:00“ */
  line: string;
}

export function loadProductSearch(
  db: AppDatabase,
  product: ProductRow,
  now = new Date(),
): ProductSearchView {
  return {
    ...loadRequest(db, { kind: "search", productId: product.id }, now),
    cost: searchesFor(product),
    left: readQuota(db)?.searchesLeft ?? null,
    line: describeRhythm(db, product, now),
  };
}

export function loadSearchOfAll(db: AppDatabase, now = new Date()): SearchView {
  const active = selectActiveProducts(db);
  return {
    ...loadRequest(db, { kind: "search", productId: null }, now),
    cost: active.reduce((sum, product) => sum + searchesFor(product), 0),
    left: readQuota(db)?.searchesLeft ?? null,
  };
}

function describeRhythm(
  db: AppDatabase,
  product: ProductRow,
  now: Date,
): string {
  const last = selectLastSearched(db).get(product.id) ?? null;
  const before =
    last === null
      ? "Noch nicht gesucht"
      : `Zuletzt gesucht ${formatWhen(last, now)}`;

  const after = describeNext(db, product, last, now);
  return after === null ? before : `${before} · ${after}`;
}

function describeNext(
  db: AppDatabase,
  product: ProductRow,
  last: Date | null,
  now: Date,
): string | null {
  if (product.status !== "active") return null;
  if (product.searchInterval === "manual") return "nur auf Wunsch";

  const report = readWorkerReport(db);
  if (report === null || report.nextRunAt === null) return null;
  // What a stopped worker planned will not happen.
  if (describeAbsentWorker(report, now) !== null) return null;

  const next = nextSearch(
    product.searchInterval,
    last,
    report.nextRunAt,
    usedTimeZone(process.env),
  );
  if (next === null) return null;
  return `nächste Suche ${next.exact ? formatWhen(next.at, now) : formatDay(next.at, now)}`;
}
