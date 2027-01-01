/**
 * The parts of the worker that can be tested without a clock.
 *
 * `node-cron` calls a function on a schedule; testing that means either waiting
 * for real time or faking timers, and faking timers mostly tests the fake.
 * So the decisions live here as ordinary functions with ordinary inputs, and
 * `index.ts` stays the thin wiring it should be.
 */
import type { JobRow } from "@/db/schema";
import { isConfigured, type TimeZoneResolution } from "@/lib/config";
import type { LookResult } from "@/lib/pipeline/look";
import type { RunSummary } from "@/lib/pipeline/run";
import { describeSchedule, type Schedule } from "@/lib/schedule";
import { countOf } from "@/lib/ui/text";

import type {
  WorkerOwnerReport,
  WorkerOwnershipHandle,
  WorkerOwnershipResult,
} from "./ownership";

/**
 * What to say about runs a previous process left unfinished.
 *
 * `null` when there were none — a line that always reads zero is a line nobody
 * reads. When it is not zero it is a signal worth naming: a worker that is cut
 * short every night is producing partial data while looking like it works,
 * which is the failure mode this whole record exists to surface.
 */
export function describeStaleRuns(count: number): string | null {
  if (count <= 0) return null;
  return count === 1
    ? "  Ein früherer Lauf wurde nie beendet und ist als abgebrochen vermerkt."
    : `  ${count} frühere Läufe wurden nie beendet und sind als abgebrochen vermerkt.`;
}

// ---------------------------------------------------------------------------
// Run summary
// ---------------------------------------------------------------------------

/**
 * Human-readable, because the audience is one person in one terminal.
 *
 * This function is the reason the pipeline is allowed to collect failures
 * instead of throwing: that choice rests on something reading the summary, and
 * a worker that printed nothing would make the collection worse than throwing,
 * because it would look deliberate.
 */
export function formatSummary(summary: RunSummary): string {
  const lines: string[] = [];

  lines.push(
    `  Suchen verbraucht : ${summary.searchesUsed}`,
    `  Angebote gesehen  : ${summary.offersSeen}`,
    `  Preispunkte       : ${summary.pricePointsCreated}`,
    `  Treffer           : ${summary.matchesRecorded}`,
    `  Offene Fragen     : ${summary.reviewItemsCreated}`,
    `  Alarme            : ${summary.alertsSent}`,
  );

  // Only when it happened. A line that always reads zero is a line nobody
  // reads, and these numbers are worth noticing when they are not zero.
  if (summary.pagesOpened > 0) {
    lines.push(
      `  Seiten geöffnet   : ${summary.pagesOpened} (in den Suchen enthalten)`,
    );
  }
  if (summary.duplicatesSkipped > 0) {
    lines.push(
      `  Doppelt gesehen   : ${summary.duplicatesSkipped} (einmal gemessen)`,
    );
  }

  // A run that found nothing must not resemble a run that never started —
  // but only say so when nothing failed. Printing "that is a result, not a
  // failure" directly above a list of failures is worse than saying nothing:
  // it tells the reader the opposite of what the next lines show.
  if (
    summary.searchesUsed > 0 &&
    summary.offersSeen === 0 &&
    summary.failures.length === 0
  ) {
    lines.push(
      "",
      "  Gesucht wurde, gefunden nichts — das ist ein Ergebnis, kein Ausfall.",
    );
  }

  if (summary.stopped || summary.budgetExhausted) {
    const cause = summary.stopped
      ? "Vorzeitig beendet"
      : "Suchbudget aufgebraucht";
    lines.push("", `  ! ${cause} — der Lauf ist NICHT vollständig.`);
    if (summary.unprocessedProductIds.length > 0) {
      lines.push(
        `    Nicht bearbeitet: Produkt ${summary.unprocessedProductIds.join(", ")}`,
      );
    }
  }

  if (summary.failures.length > 0) {
    lines.push("", `  ! ${summary.failures.length} Fehler:`);
    for (const failure of summary.failures) {
      const where =
        failure.query === undefined ? "" : ` · Anfrage „${failure.query}“`;
      lines.push(
        `    - ${failure.productTitle} (#${failure.productId})${where}`,
        `      ${failure.message}`,
      );
    }
  } else {
    lines.push("", "  Keine Fehler.");
  }

  return lines.join("\n");
}

/**
 * What a search somebody asked for has brought, for the screen they are
 * waiting at.
 *
 * It failed only when no search was answered at all. One that brought offers
 * and also lost a query says both.
 */
export function describeSearchResult(summary: RunSummary): RequestAnswer {
  const [failure, ...further] = summary.failures;

  if (summary.stopped) {
    return {
      outcome: "interrupted",
      message: "Der Suchdienst wurde mittendrin beendet.",
    };
  }
  if (summary.searchesUsed === 0) {
    return {
      outcome: "failed",
      message: failure?.message ?? "Es gab nichts zu suchen.",
    };
  }

  const found =
    summary.offersSeen === 0
      ? "Nichts gefunden."
      : [
          `${countOf(summary.offersSeen, "Angebot", "Angebote")} gesehen`,
          summary.matchesRecorded === 0
            ? "keins passt"
            : countOf(summary.matchesRecorded, "passt", "passen"),
          ...(summary.reviewItemsCreated === 0
            ? []
            : [
                countOf(
                  summary.reviewItemsCreated,
                  "neue Frage",
                  "neue Fragen",
                ),
              ]),
        ].join(", ") + ".";

  const looked =
    summary.pagesOpened === 0
      ? ""
      : ` Auf ${countOf(summary.pagesOpened, "Seite", "Seiten")} nachgesehen.`;

  const lost =
    failure === undefined
      ? ""
      : further.length === 0
        ? ` Ein Fehler: ${failure.message}`
        : ` ${summary.failures.length} Fehler, der erste: ${failure.message}`;

  return { outcome: "done", message: found + looked + lost };
}

type RequestAnswer = {
  outcome: NonNullable<JobRow["outcome"]>;
  message: string;
};

/** What came of having the assistant read a product's offers. */
export function describeReadingResult(
  result: { problem: string | null; questions: number } | null,
): RequestAnswer {
  if (result === null) {
    return { outcome: "failed", message: "Das Produkt gibt es nicht mehr." };
  }
  if (result.problem !== null) {
    return {
      outcome: "failed",
      message: `Die KI-Hilfe hat nicht alles gelesen: ${result.problem}`,
    };
  }
  return {
    outcome: "done",
    message:
      result.questions === 0
        ? "Die KI-Hilfe hat alles gelesen."
        : `Die KI-Hilfe hat alles gelesen und fragt bei ${countOf(result.questions, "Angebot", "Angeboten")} nach.`,
  };
}

/** What came of looking at the pages behind a product's questions. */
export function describeLookResult(result: LookResult | null): RequestAnswer {
  if (result === null) {
    return { outcome: "failed", message: "Das Produkt gibt es nicht mehr." };
  }
  const { opened, gone, settled, left, problem } = result;
  if (opened === 0) {
    return {
      outcome: "failed",
      message:
        problem ??
        (gone === 0
          ? "Es gab nichts nachzusehen."
          : "Die Seiten lassen sich nicht mehr öffnen. Nach der nächsten Suche geht es wieder."),
    };
  }

  const came =
    settled === 0
      ? "Geklärt hat das keine Frage"
      : left === 0
        ? "Damit ist alles geklärt"
        : `${countOf(settled, "Frage ist", "Fragen sind")} geklärt, ${left === 1 ? "eine bleibt" : `${left} bleiben`}`;
  return {
    outcome: "done",
    message:
      `${countOf(opened, "Seite", "Seiten")} angesehen. ${came}.` +
      (gone === 0
        ? ""
        : ` ${countOf(gone, "Seite lässt", "Seiten lassen")} sich nicht mehr öffnen.`) +
      (problem === null ? "" : ` Ein Fehler: ${problem}`),
  };
}

/** What came of looking up a model. Something missing is said with it. */
export function describeDetailsResult(
  result: { problems: string[] } | null,
): RequestAnswer {
  if (result === null) {
    return {
      outcome: "failed",
      message: "Zu diesem Modell gibt es kein Angebot mehr.",
    };
  }
  const [problem] = result.problems;
  return {
    outcome: "done",
    message:
      problem === undefined ? "Geladen." : `Nicht alles geladen: ${problem}`,
  };
}

// ---------------------------------------------------------------------------
// The planned run and its turn
// ---------------------------------------------------------------------------

export interface RunPlan {
  /** A time of the schedule has come. False when that run is dropped. */
  tick(planned: Date): boolean;
  /** Begins the run whose time has come, or returns null when there is none. */
  begin(): Date | null;
  finish(): void;
}

/**
 * Holds the planned run until the worker is free.
 *
 * One waits for a search somebody asked for: dropped, a click at two minutes to
 * six would cost all other products their day. A second one does not wait for
 * the first. It would search the same again a few minutes later, and repeated
 * drops are the sign that the schedule is too tight.
 */
export function createRunPlan(): RunPlan {
  let due: Date | null = null;
  let running = false;

  return {
    tick(planned) {
      if (running || due !== null) return false;
      due = planned;
      return true;
    },
    begin() {
      const planned = due;
      if (planned !== null) running = true;
      due = null;
      return planned;
    },
    finish() {
      running = false;
    },
  };
}

// ---------------------------------------------------------------------------
// Process ownership and startup recovery
// ---------------------------------------------------------------------------

export type WorkerStartPreparation =
  | {
      kind: "ready";
      ownership: WorkerOwnershipHandle;
      interruptedRuns: number;
      reclaimedOwnership: boolean;
    }
  | {
      kind: "contended";
      owner: WorkerOwnerReport | null;
      message: string;
    }
  | {
      kind: "unavailable";
      message: string;
    };

export interface WorkerStartDependencies {
  acquireOwnership(): WorkerOwnershipResult;
  recoverInterruptedRuns(): number;
}

/**
 * The owner line, when there is one to give.
 *
 * The record is advisory — the lock decided the conflict. So a missing record
 * must not weaken the message into a maybe: something holds the database, and
 * the only thing lost is the name of what.
 */
function describeOwner(owner: WorkerOwnerReport | null): string {
  if (owner === null) {
    return "  Start abgebrochen: Ein anderer Worker verwendet bereits diese Datenbank. Zu ihm ist kein Eintrag hinterlegt — die Sperre besteht trotzdem.";
  }

  const since = new Intl.DateTimeFormat("de-DE", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(owner.since);

  return `  Start abgebrochen: Ein anderer Worker (Prozess ${owner.pid}, seit ${since}) verwendet bereits diese Datenbank.`;
}

/**
 * The ordering is the behaviour: only an owner may classify open run records.
 *
 * Configuration is checked by the caller before entering this coordinator.
 * If recovery itself throws, release immediately — the handle has not yet
 * reached the caller that normally owns cleanup.
 */
export function prepareWorkerStart(
  dependencies: WorkerStartDependencies,
): WorkerStartPreparation {
  const result = dependencies.acquireOwnership();

  if (result.kind === "contended") {
    return {
      kind: "contended",
      owner: result.owner,
      message: describeOwner(result.owner),
    };
  }

  // Distinct from contention, and said differently: nobody else holds the
  // database — the exclusion itself could not be evaluated. Reporting this as
  // "another worker is running" would send the reader looking for a process
  // that does not exist.
  if (result.kind === "unavailable") {
    return {
      kind: "unavailable",
      message: `  Start abgebrochen: Die Sperre konnte nicht geprüft werden: ${result.reason}`,
    };
  }

  try {
    return {
      kind: "ready",
      ownership: result.handle,
      interruptedRuns: dependencies.recoverInterruptedRuns(),
      reclaimedOwnership: result.reclaimed,
    };
  } catch (error) {
    result.handle.release();
    throw error;
  }
}

/** Release-before-close, shared by every orderly worker exit path. */
export function releaseOwnershipAndClose(
  ownership: WorkerOwnershipHandle | null,
  close: () => void,
): void {
  try {
    ownership?.release();
  } finally {
    close();
  }
}

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

export type ScheduleCheck =
  { valid: true; schedule: Schedule } | { valid: false; message: string };

/**
 * Validated at startup rather than at the first tick, so a typo is discovered
 * while somebody is watching. Only an expression from the environment can hold
 * one; times set in the app were checked when they were saved.
 */
export function checkSchedule(
  schedule: Schedule,
  isValid: (expression: string) => boolean,
): ScheduleCheck {
  if (schedule.kind === "cron" && !isValid(schedule.expression)) {
    return {
      valid: false,
      message: `„${schedule.expression}“ ist kein gültiger Cron-Ausdruck.`,
    };
  }
  return { valid: true, schedule };
}

/**
 * How late a planned run may start: as late as it takes.
 *
 * node-cron's own limit is one second. Past it the run is dropped, with a line
 * on the console and nothing in the record. A corrected clock is enough for that,
 * and so is a machine that was asleep or busy at six. At most one run is made up:
 * of several that were slept through, only the latest is still due.
 */
export const LATE_START_TOLERANCE_MS = Number.POSITIVE_INFINITY;

/**
 * What to call a run the schedule started.
 *
 * A late one says when it was planned. Its time is in the record, and without a
 * reason it would look like a wrong schedule.
 */
export function describeOccasion(planned: Date, now: Date): string {
  if (now.getTime() - planned.getTime() < 60_000) return "planmäßig";

  const time = new Intl.DateTimeFormat("de-DE", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(planned);
  return `nachgeholt, geplant war ${time}`;
}

export interface StartupEnv {
  SERPAPI_KEY?: string | undefined;
  NTFY_TOPIC?: string | undefined;
  ANTHROPIC_API_KEY?: string | undefined;
  WORKER_SCHEDULE?: string | undefined;
  [key: string]: string | undefined;
}

export interface StartupReport {
  /** True when the worker cannot usefully run at all and must not schedule. */
  fatal: boolean;
  lines: string[];
}

/**
 * Checks configuration and says what will and will not work.
 *
 * The failure this prevents is the worst one available here: a worker that
 * starts happily, schedules, and then fails every single night looks like it
 * is working. The process is up, no error is on screen, and nobody finds out
 * for weeks.
 *
 * A missing search key is loud but not fatal — the worker may legitimately be
 * started before it is fully configured. An unopenable database is fatal,
 * because nothing can be done at all.
 *
 * No value is ever printed, only whether it is set: a key or a topic in a
 * terminal is a key or a topic in a scrollback buffer.
 */
export function describeStartup(
  env: StartupEnv,
  databaseOpened: boolean,
  schedule: ScheduleCheck,
  timeZone: TimeZoneResolution,
): StartupReport {
  const lines: string[] = [];
  let fatal = false;

  if (!databaseOpened) {
    lines.push("  ! Datenbank nicht zu öffnen — der Worker startet nicht.");
    fatal = true;
  }

  if (!schedule.valid) {
    lines.push(`  ! ${schedule.message}`);
    fatal = true;
  } else {
    lines.push(`  Zeitplan          : ${describeSchedule(schedule.schedule)}`);
  }

  // Named next to the schedule, never on its own: a time of day without its
  // zone is an incomplete statement that reads like a complete one.
  //
  // An unknown zone is fatal for the same reason an invalid cron expression is:
  // both leave the schedule meaningless. Falling back to a default here would
  // run the job at an hour nobody chose and report success while doing it.
  if (timeZone.valid) {
    const origin = timeZone.source === "default" ? " (Standard)" : "";
    lines.push(`  Zeitzone          : ${timeZone.zone}${origin}`);
  } else {
    lines.push(
      `  ! „${timeZone.requested}“ (${timeZone.source}) ist keine bekannte Zeitzone.`,
      "    Es wird nicht auf eine Standardzone ausgewichen: der Zeitplan wäre dann",
      "    eine andere Uhrzeit als die eingestellte, ohne dass etwas fehlschlägt.",
    );
    fatal = true;
  }

  if (!isConfigured(env, "SERPAPI_KEY")) {
    lines.push(
      "  ! SERPAPI_KEY fehlt — jeder Lauf wird pro Produkt scheitern.",
      "    Der Worker startet trotzdem; ohne Suche findet er nur nichts.",
    );
  } else {
    lines.push("  SerpApi           : konfiguriert");
  }

  if (!isConfigured(env, "NTFY_TOPIC")) {
    lines.push(
      "  ! NTFY_TOPIC fehlt — erreichte Preisziele werden nicht gemeldet.",
    );
  } else {
    lines.push("  ntfy              : konfiguriert");
  }

  // Whether it is switched on is a setting of the app and can change any time.
  lines.push(
    isConfigured(env, "ANTHROPIC_API_KEY")
      ? "  KI-Hilfe          : konfiguriert, ein- und ausgeschaltet wird sie in der App"
      : "  KI-Hilfe          : ohne ANTHROPIC_API_KEY nicht verfügbar, die Regeln laufen auch so",
  );

  return { fatal, lines };
}
