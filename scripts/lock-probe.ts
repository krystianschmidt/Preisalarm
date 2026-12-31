/**
 * Manuelle Verifikation der Annahme, auf der der Worker-Besitzanspruch steht.
 *
 * Behauptung (design.md, D1): Eine SQLite-Datei OHNE WAL, auf der ein Prozess
 * `BEGIN EXCLUSIVE` hält, ist für jeden anderen Prozess sofort gesperrt — und
 * das Betriebssystem gibt diese Sperre frei, wenn der Prozess endet, auch wenn
 * er hart getötet wird und kein Handler läuft.
 *
 * Das ist Lehrbuchverhalten, war in diesem Projekt aber nie geprüft, und der
 * gesamte Ausfallschutz der Auslieferung hängt daran. Deshalb steht diese
 * Prüfung vor dem Umbau und nicht danach.
 *
 * Das Skript macht keinen Netzwerkzugriff und rührt die Anwendungsdatenbank
 * nicht an; es arbeitet auf einer temporären Datei.
 *
 *   pnpm exec tsx scripts/lock-probe.ts              # temporäres Verzeichnis
 *   pnpm exec tsx scripts/lock-probe.ts /app/data    # dort, wo die Sperre liegt
 *
 * Das Verzeichnis ist Teil der Messung: Dateisperren sind eine Funktion des
 * Betriebssystems und des Dateisystems. Im Container gehört die Probe deshalb
 * auf das benannte Volume und nicht auf das overlayfs unter /tmp.
 *
 * Die übrigen Modi ruft es selbst in Kindprozessen auf.
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import Database from "better-sqlite3";

const SELF = fileURLToPath(import.meta.url);

type Journal = "delete" | "wal";

/**
 * Öffnet die Sperrdatei so, wie der Worker sie später öffnen soll.
 *
 * `busy_timeout = 0` ist wesentlich: Ein Konkurrent soll sofort eine Antwort
 * bekommen und nicht warten. Warten wäre hier bereits die halbe Altersschwelle,
 * die das Design ausschließt.
 */
function openLockFile(path: string, journal: Journal): Database.Database {
  const sqlite = new Database(path);
  // Reihenfolge wie in der Implementierung, und aus demselben Grund: Das Setzen
  // des Journal-Modus ist bereits ein Schreibzugriff. Steht der Standard-Timeout
  // von fünf Sekunden noch, wartet ein Konkurrent erst und meldet dann einen
  // generischen Fehler statt „busy".
  sqlite.pragma("busy_timeout = 0");
  sqlite.pragma(`journal_mode = ${journal}`);
  // Macht die Datei zu einer echten Datenbank mit Seiten, damit das Ergebnis
  // nicht davon abhängt, wie SQLite mit einer 0-Byte-Datei umgeht.
  sqlite.exec(
    "CREATE TABLE IF NOT EXISTS lock_marker (id INTEGER PRIMARY KEY)",
  );
  return sqlite;
}

function isBusy(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string" &&
    error.code.startsWith("SQLITE_BUSY")
  );
}

/** Nimmt die Sperre und hält sie, bis der Prozess endet. */
function hold(path: string, journal: Journal): void {
  const sqlite = openLockFile(path, journal);
  sqlite.exec("BEGIN EXCLUSIVE");
  console.log("HELD");
  // Offen halten. Kein Signal-Handler — der Kill-Fall soll echt sein.
  //
  // Die Verbindung wird dabei benutzt, damit sie erreichbar bleibt: Räumt die
  // Speicherbereinigung sie weg, schließt better-sqlite3 die Datei, und die
  // Sperre ist frei, obwohl der Prozess noch läuft.
  setInterval(() => sqlite.open, 1000);
}

/** Versucht die Sperre einmal und meldet, was passiert ist. */
function attempt(path: string, journal: Journal): void {
  let sqlite: Database.Database;
  try {
    sqlite = openLockFile(path, journal);
  } catch (error) {
    // Auch das Öffnen kann bereits an der Sperre scheitern (CREATE TABLE).
    console.log(isBusy(error) ? "BUSY" : `ERROR ${String(error)}`);
    return;
  }

  try {
    sqlite.exec("BEGIN EXCLUSIVE");
    console.log("ACQUIRED");
    sqlite.exec("ROLLBACK");
  } catch (error) {
    console.log(isBusy(error) ? "BUSY" : `ERROR ${String(error)}`);
  } finally {
    sqlite.close();
  }
}

function runAttempt(path: string, journal: Journal): string {
  const result = spawnSync(
    process.execPath,
    [...process.execArgv, SELF, "attempt", path, journal],
    { encoding: "utf8" },
  );
  return (result.stdout || result.stderr || "").trim();
}

function startHolder(path: string, journal: Journal): Promise<ChildProcess> {
  const child = spawn(
    process.execPath,
    [...process.execArgv, SELF, "hold", path, journal],
    { stdio: ["ignore", "pipe", "inherit"] },
  );

  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("Halter hat die Sperre nicht gemeldet")),
      10_000,
    );
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      if (chunk.includes("HELD")) {
        clearTimeout(timer);
        resolve(child);
      }
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`Halter endete vorzeitig (Code ${String(code)})`));
    });
  });
}

function waitForExit(child: ChildProcess): Promise<void> {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) return resolve();
    child.on("exit", () => resolve());
  });
}

interface Check {
  name: string;
  expected: string;
  actual: string;
}

async function main(baseDir?: string): Promise<void> {
  // Das Dateisystem ist Teil der Messung, nicht Kulisse: Dateisperren sind eine
  // Betriebssystemfunktion, und wo die Datei liegt, entscheidet mit, welcher
  // Mechanismus greift. Deshalb muss die Probe auf dem Dateisystem laufen
  // können, das später die echte Sperrdatei trägt — im Container also auf dem
  // benannten Volume und nicht auf dem overlayfs unter /tmp.
  const dir = mkdtempSync(join(baseDir ?? tmpdir(), "preisalarm-lock-"));
  const checks: Check[] = [];

  try {
    // --- Ohne WAL: die Annahme, auf der das Design steht -------------------
    const lockPath = join(dir, "worker.lock");
    const holder = await startHolder(lockPath, "delete");

    checks.push({
      name: "Konkurrent wird sofort abgewiesen, solange der Halter lebt",
      expected: "BUSY",
      actual: runAttempt(lockPath, "delete"),
    });

    // Hart beenden: kein Handler, keine Aufräumarbeit. Genau der Fall, den ein
    // OOM-Kill oder `docker kill` erzeugt.
    holder.kill("SIGKILL");
    await waitForExit(holder);

    checks.push({
      name: "Nach hartem Beenden des Halters ist die Sperre frei",
      expected: "ACQUIRED",
      actual: runAttempt(lockPath, "delete"),
    });

    // Sauberes Ende, nicht nur der Kill-Fall: Ein Halter, der normal endet,
    // muss die Sperre ebenso freigeben. Sonst wäre der Kill-Weg der einzige
    // funktionierende Neustartpfad, was niemand bemerken würde.
    const secondHolder = await startHolder(lockPath, "delete");
    secondHolder.kill("SIGTERM");
    await waitForExit(secondHolder);

    checks.push({
      name: "Nach regulärem Ende des Halters ist die Sperre frei",
      expected: "ACQUIRED",
      actual: runAttempt(lockPath, "delete"),
    });

    // --- Vergleichsmessung WAL ---------------------------------------------
    // Diese Prüfung stand hier ursprünglich mit der Erwartung ACQUIRED, weil
    // das Design behauptete, WAL nehme keine dateiweite Sperre. Das ist falsch:
    // In WAL schließt `BEGIN EXCLUSIVE` einen zweiten Schreiber ebenso aus.
    // Die Wahl gegen WAL ist deshalb eine Vereinfachung, keine Notwendigkeit —
    // festgehalten, damit die Begründung nicht ein zweites Mal erfunden wird.
    const walPath = join(dir, "wal.lock");
    const walHolder = await startHolder(walPath, "wal");

    checks.push({
      name: "Vergleich: WAL schließt einen zweiten Schreiber ebenfalls aus",
      expected: "BUSY",
      actual: runAttempt(walPath, "wal"),
    });

    walHolder.kill("SIGKILL");
    await waitForExit(walHolder);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  console.log(`\nPlattform: ${process.platform} (${process.arch})`);
  console.log(`Node: ${process.version}\n`);

  let failed = 0;
  for (const check of checks) {
    const ok = check.actual === check.expected;
    if (!ok) failed += 1;
    console.log(`${ok ? "OK  " : "FEHL"}  ${check.name}`);
    console.log(
      `        erwartet: ${check.expected}, erhalten: ${check.actual}`,
    );
  }

  console.log(
    failed === 0
      ? `\nDie Annahme aus D1 hält auf dieser Plattform, für ${dir}.\n`
      : `\n${failed} Prüfung(en) fehlgeschlagen — D1 trägt nicht.\n`,
  );
  process.exit(failed === 0 ? 0 : 1);
}

const [, , mode, path, journal] = process.argv;

if (mode === "hold") {
  hold(path!, journal as Journal);
} else if (mode === "attempt") {
  attempt(path!, journal as Journal);
} else {
  // Erstes Argument: Verzeichnis für die Probe. Ohne Angabe das temporäre
  // Verzeichnis des Systems, was lokal richtig und im Container zu wenig ist.
  await main(mode);
}
