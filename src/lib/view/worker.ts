/**
 * What the shell says about the worker.
 *
 * All of it was written down by the worker itself: that it is there, what it
 * is doing, when it searches next. Nothing is concluded from configuration. A
 * schedule read from the environment of a process that has been stopped for a
 * week would produce a reassuring, plausible falsehood.
 */
import type { AppDatabase } from "@/db/index";
import { countRunFailures, selectLatestRun } from "@/db/runs";
import type { RunRow } from "@/db/schema";
import { products } from "@/db/schema";
import {
  readWorkerReport,
  SILENT_AFTER_MS,
  type WorkerActivity,
  type WorkerReport,
} from "@/db/worker-status";
import { countOf } from "@/lib/ui/text";

import { formatWhen } from "./when";

export type WorkerStateKind =
  /** There has never been one. */
  | "none"
  | "stopped"
  /** It should have reported by now. */
  | "silent"
  | "busy"
  | "waiting"
  /** The records could not be read. Claims nothing about the worker. */
  | "unknown";

export interface WorkerStatusView {
  kind: WorkerStateKind;
  /** Short label beside the dot. */
  label: string;
  /** One line under it. Null when the label says everything. */
  detail: string | null;
  /** Drives the indicator colour; the component maps it to a token. */
  tone: "neutral" | "good" | "warn" | "bad";
  /** Whether there are recorded runs to look at. */
  hasRuns: boolean;
}

/**
 * Exported because opening the database can fail before this module is even
 * reached, and the shell needs the same fallback for that case. One definition,
 * so an unreadable database and an unopenable one read identically.
 */
export const UNKNOWN_WORKER_STATUS: WorkerStatusView = {
  kind: "unknown",
  label: "Status unbekannt",
  detail: "Die Datenbank ist nicht lesbar.",
  tone: "neutral",
  hasRuns: false,
};

/** Why nothing would come of a request to the worker, or null while it runs. */
export function describeAbsentWorker(
  report: WorkerReport | null,
  now = new Date(),
): Pick<WorkerStatusView, "kind" | "label" | "detail"> | null {
  if (report === null) {
    return {
      kind: "none",
      label: "Noch kein Suchdienst",
      detail: "Er sucht und verschickt die Meldungen. Bisher lief keiner.",
    };
  }
  if (report.stoppedAt !== null) {
    return {
      kind: "stopped",
      label: "Suchdienst beendet",
      detail: `Seit ${formatWhen(report.stoppedAt, now)}. Bis er wieder läuft, wird nicht gesucht.`,
    };
  }
  if (now.getTime() - report.seenAt.getTime() > SILENT_AFTER_MS) {
    return {
      kind: "silent",
      label: "Suchdienst meldet sich nicht",
      detail: `Zuletzt ${formatWhen(report.seenAt, now)}. Vermutlich wird gerade nicht gesucht.`,
    };
  }
  return null;
}

/**
 * Failures are caught here rather than by the caller: this renders inside the
 * application shell, so an unreadable database must degrade to "unknown" and
 * leave every screen working. A layout that throws takes the 404 page with it.
 */
export function loadWorkerStatus(
  db: AppDatabase,
  now = new Date(),
): WorkerStatusView {
  try {
    return describeWorker(db, now);
  } catch {
    return UNKNOWN_WORKER_STATUS;
  }
}

function describeWorker(db: AppDatabase, now: Date): WorkerStatusView {
  const report = readWorkerReport(db);
  const run = selectLatestRun(db);
  const hasRuns = run !== null;

  const absent = describeAbsentWorker(report, now);
  if (absent !== null) return { ...absent, tone: "bad", hasRuns };

  // Not absent, so there is a report.
  const { activity, nextRunAt } = report!;
  if (activity !== null) {
    return {
      kind: "busy",
      label: describeActivity(activity),
      detail: "productTitle" in activity ? activity.productTitle : null,
      tone: "good",
      hasRuns,
    };
  }

  return {
    kind: "waiting",
    label:
      nextRunAt === null || !isAnythingPlanned(db)
        ? "Keine Suche geplant"
        : `Nächste Suche ${formatWhen(nextRunAt, now)}`,
    ...describeLastRun(db, run, now),
    hasRuns,
  };
}

function describeActivity(activity: WorkerActivity): string {
  switch (activity.kind) {
    case "search":
      return activity.total === 1
        ? "Sucht gerade"
        : `Sucht gerade, ${activity.position} von ${activity.total}`;
    case "read":
      return "Liest die Angebote";
    case "look":
      return "Sieht auf den Seiten nach";
    case "details":
      return "Holt Tests und Meinungen";
    case "test-message":
      return "Verschickt eine Nachricht";
  }
}

/** A worker on time finds nothing to do when every product waits for a click. */
function isAnythingPlanned(db: AppDatabase): boolean {
  return db
    .select({ status: products.status, interval: products.searchInterval })
    .from(products)
    .all()
    .some(
      ({ status, interval }) => status === "active" && interval !== "manual",
    );
}

function describeLastRun(
  db: AppDatabase,
  run: RunRow | null,
  now: Date,
): Pick<WorkerStatusView, "detail" | "tone"> {
  if (run === null) return { detail: "Noch nie gesucht.", tone: "neutral" };

  const when = `Zuletzt ${formatWhen(run.finishedAt ?? run.startedAt, now)}`;
  if (run.outcome === null) return { detail: `${when}.`, tone: "neutral" };
  if (run.outcome === "interrupted") {
    return { detail: `${when}, abgebrochen.`, tone: "bad" };
  }

  // A run that spent its searches and failed every query is worse news than no
  // run at all, and must not read as better.
  const failures = countRunFailures(db, run.id);
  if (failures > 0) {
    return { detail: `${when}, ${failures} Fehler.`, tone: "warn" };
  }

  const offers =
    run.offersSeen === null || run.offersSeen === 0
      ? "nichts gefunden"
      : countOf(run.offersSeen, "Angebot", "Angebote");
  return { detail: `${when}, ${offers}.`, tone: "good" };
}
