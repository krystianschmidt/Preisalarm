/**
 * The parts of the worker that can be tested without a clock.
 *
 * `node-cron` calls a function on a schedule; testing that means either waiting
 * for real time or faking timers, and faking timers mostly tests the fake.
 * So the decisions live here as ordinary functions with ordinary inputs, and
 * `index.ts` stays the thin wiring it should be.
 */
import { isConfigured } from "@/lib/config";
import type { RunSummary } from "@/lib/pipeline/run";

export const DEFAULT_SCHEDULE = "0 6 * * *";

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
  // reads, and this number is worth noticing when it is not zero.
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

  if (summary.budgetExhausted) {
    lines.push(
      "",
      "  ! Suchbudget aufgebraucht — der Lauf ist NICHT vollständig.",
    );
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
        failure.query === undefined ? "" : ` · Anfrage „${failure.query}"`;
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

// ---------------------------------------------------------------------------
// Overlap prevention
// ---------------------------------------------------------------------------

export interface RunGuard {
  /** False when a run is already in progress — the tick is dropped, not queued. */
  tryStart(): boolean;
  finish(): void;
  isRunning(): boolean;
}

/**
 * A tick arriving during a run is dropped and reported.
 *
 * Queuing it would run the work twice in quick succession, spending the search
 * budget twice for no new information — the price cannot have moved much in
 * the minutes the first run overran. Skipping is also the more honest signal:
 * repeated skips mean the schedule is too tight, and a queue would hide that
 * behind growing lag.
 */
export function createRunGuard(): RunGuard {
  let running = false;

  return {
    tryStart() {
      if (running) return false;
      running = true;
      return true;
    },
    finish() {
      running = false;
    },
    isRunning() {
      return running;
    },
  };
}

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

export type ScheduleCheck =
  | { valid: true; expression: string }
  | { valid: false; expression: string; message: string };

/**
 * Validated at startup rather than at the first tick, so a typo is discovered
 * while somebody is watching.
 */
export function checkSchedule(
  expression: string,
  isValid: (expr: string) => boolean,
): ScheduleCheck {
  const trimmed = expression.trim();

  if (trimmed === "") {
    return {
      valid: false,
      expression,
      message: "Der Zeitplan ist leer.",
    };
  }
  if (!isValid(trimmed)) {
    return {
      valid: false,
      expression: trimmed,
      message: `„${trimmed}" ist kein gültiger Cron-Ausdruck.`,
    };
  }
  return { valid: true, expression: trimmed };
}

export interface StartupEnv {
  SERPAPI_KEY?: string | undefined;
  NTFY_TOPIC?: string | undefined;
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
    lines.push(`  Zeitplan          : ${schedule.expression}`);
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

  return { fatal, lines };
}
