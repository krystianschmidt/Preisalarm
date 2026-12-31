/**
 * What the shell may say about the worker.
 *
 * Everything here comes from recorded runs. Nothing is derived from
 * configuration — in particular **no next-run time**. `WORKER_SCHEDULE` says
 * when a *running* worker would next act, and nothing the app can read
 * establishes that a worker is running; a schedule read from the environment of
 * a process that has been stopped for a week would produce a reassuring,
 * plausible falsehood. The prototype shows exactly that („Zuletzt 14:32 ·
 * Nächste 18:00") and it is the reason this module exists.
 *
 * The string it replaces — „Kein Worker läuft. Daten stammen aus dem Seed." —
 * was the same fabrication from the other side. It was true when there was no
 * worker, and it survived the worker's arrival because an understatement reads
 * as caution rather than as a claim.
 */
import type { AppDatabase } from "@/db/index";
import { countRunFailures, selectLatestRun } from "@/db/runs";

import { formatMoment } from "./product";

export type WorkerStateKind =
  /** No run has ever been recorded. Not the same as "the worker is off". */
  | "none"
  /** A run is open: started, not yet settled. */
  | "running"
  | "ok"
  | "failures"
  | "interrupted"
  /** The records could not be read. Never claims anything about the worker. */
  | "unknown";

export interface WorkerStatusView {
  kind: WorkerStateKind;
  /** Short label beside the dot. */
  label: string;
  /** One line under it. Null when the label says everything. */
  detail: string | null;
  /** Drives the indicator colour; the component maps it to a token. */
  tone: "neutral" | "good" | "warn" | "bad";
}

const NONE: WorkerStatusView = {
  kind: "none",
  label: "Noch kein Lauf",
  detail: "Es wurde noch nichts aufgezeichnet.",
  tone: "neutral",
};

/**
 * Exported because opening the database can fail before this module is even
 * reached, and the shell needs the same fallback for that case. One definition,
 * so an unreadable database and an unopenable one read identically.
 */
export const UNKNOWN_WORKER_STATUS: WorkerStatusView = {
  kind: "unknown",
  label: "Status unbekannt",
  detail: "Die Laufaufzeichnung ist nicht lesbar.",
  tone: "neutral",
};

/**
 * Reads the last run and describes it.
 *
 * Failures are caught here rather than by the caller: this renders inside the
 * application shell, so an unreadable database must degrade to "unknown" and
 * leave every screen working. A layout that throws takes the 404 page with it.
 */
export function loadWorkerStatus(db: AppDatabase): WorkerStatusView {
  try {
    return describeRun(db);
  } catch {
    return UNKNOWN_WORKER_STATUS;
  }
}

function describeRun(db: AppDatabase): WorkerStatusView {
  const run = selectLatestRun(db);
  if (run === null) return NONE;

  // An open row is either a run happening right now or one a process abandoned
  // and no startup has settled yet. Both mean the same thing to a reader: work
  // is outstanding. Guessing which from the row's age would need a staleness
  // threshold, and any threshold is wrong for every schedule but one.
  if (run.outcome === null) {
    return {
      kind: "running",
      label: "Lauf offen",
      detail: `Begonnen ${formatMoment(run.startedAt)}, noch kein Ergebnis.`,
      tone: "neutral",
    };
  }

  const when = formatMoment(run.finishedAt ?? run.startedAt);

  if (run.outcome === "interrupted") {
    return {
      kind: "interrupted",
      label: "Lauf abgebrochen",
      detail: `${when} — der Lauf kam nicht bis zum Ende.`,
      tone: "bad",
    };
  }

  const failures = countRunFailures(db, run.id);

  // A run that spent its searches and failed every query is worse news than no
  // run at all, and must not read as better.
  if (failures > 0) {
    return {
      kind: "failures",
      label: `Zuletzt ${when}`,
      detail:
        failures === 1
          ? "1 Fehler in diesem Lauf."
          : `${failures} Fehler in diesem Lauf.`,
      tone: "warn",
    };
  }

  return {
    kind: "ok",
    label: `Zuletzt ${when}`,
    detail: describeYield(run.searchesUsed, run.offersSeen),
    tone: "good",
  };
}

/** Says what the run produced, so an empty run is not read as no run. */
function describeYield(
  searchesUsed: number | null,
  offersSeen: number | null,
): string | null {
  if (searchesUsed === null || offersSeen === null) return null;

  const searches = searchesUsed === 1 ? "1 Suche" : `${searchesUsed} Suchen`;
  if (offersSeen === 0) return `${searches}, nichts gefunden.`;

  const offers = offersSeen === 1 ? "1 Angebot" : `${offersSeen} Angebote`;
  return `${searches}, ${offers}.`;
}
