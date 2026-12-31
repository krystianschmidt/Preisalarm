import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import Database from "better-sqlite3";
import { afterEach, describe, expect, it } from "vitest";

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const MIGRATIONS = join(PROJECT_ROOT, "drizzle");
const BEFORE_WORKER_OWNERSHIP = [
  "0000_modern_johnny_blaze.sql",
  "0001_flaky_mercury.sql",
  "0002_nappy_guardsmen.sql",
  "0003_happy_texas_twister.sql",
  "0004_wild_siren.sql",
  "0005_common_gamora.sql",
  "0006_swift_elektra.sql",
  "0007_fresh_mister_sinister.sql",
  "0008_free_hardball.sql",
  "0009_workable_clea.sql",
] as const;

const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()?.();
});

function tempDbPath(): string {
  const dir = mkdtempSync(join(tmpdir(), "preisalarm-mig-"));
  cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
  return join(dir, "migrate.db");
}

/**
 * Without waiting for the disk. `applySqlFile` commits every statement on its
 * own, and in a container that alone took longer than a test may.
 */
function openEmptyDatabase(): Database.Database {
  const db = new Database(tempDbPath());
  cleanups.push(() => db.close());
  db.pragma("synchronous = OFF");
  return db;
}

function applySqlFile(db: Database.Database, filename: string): void {
  const sql = readFileSync(join(MIGRATIONS, filename), "utf8");
  // drizzle separates statements with a breakpoint marker.
  for (const statement of sql.split("--> statement-breakpoint")) {
    const trimmed = statement.trim();
    if (trimmed) db.exec(trimmed);
  }
}

/**
 * Applies the migrations one at a time rather than through the drizzle
 * migrator, which only runs them all. Stepping through is the only way to
 * observe what happens to rows that existed *before* a later migration.
 */
describe("alerts_enabled migration", () => {
  it("leaves products that existed before it with alerting enabled", () => {
    const db = openEmptyDatabase();

    // State of the world before the write path existed.
    applySqlFile(db, "0000_modern_johnny_blaze.sql");

    db.prepare(
      `INSERT INTO products (title, type, spec_json, status, created_at)
       VALUES (?, ?, ?, ?, ?)`,
    ).run("Winterreifen 205/55 R16", "category", "{}", "active", 1735689600);

    expect(db.prepare("SELECT COUNT(*) AS n FROM products").get()).toEqual({
      n: 1,
    });

    // The column did not exist yet.
    const columnsBefore = db
      .prepare("PRAGMA table_info(products)")
      .all()
      .map((c) => (c as { name: string }).name);
    expect(columnsBefore).not.toContain("alerts_enabled");

    applySqlFile(db, "0001_flaky_mercury.sql");

    const row = db.prepare("SELECT alerts_enabled FROM products").get() as {
      alerts_enabled: number;
    };

    // Existing products must keep notifying exactly as they did before —
    // a migration that silently switched alerts off would be invisible until
    // the first missed alert.
    expect(row.alerts_enabled).toBe(1);
  });

  it("makes the column non-nullable with a default", () => {
    const db = openEmptyDatabase();

    applySqlFile(db, "0000_modern_johnny_blaze.sql");
    applySqlFile(db, "0001_flaky_mercury.sql");

    const column = db
      .prepare("PRAGMA table_info(products)")
      .all()
      .find((c) => (c as { name: string }).name === "alerts_enabled") as
      { notnull: number; dflt_value: string | null } | undefined;

    expect(column?.notnull).toBe(1);
    expect(column?.dflt_value).toBeTruthy();
  });

  it("defaults a product inserted without the column to enabled", () => {
    const db = openEmptyDatabase();

    applySqlFile(db, "0000_modern_johnny_blaze.sql");
    applySqlFile(db, "0001_flaky_mercury.sql");

    db.prepare(
      `INSERT INTO products (title, type, spec_json, status, created_at)
       VALUES (?, ?, ?, ?, ?)`,
    ).run("Sony WH-1000XM5", "concrete", "{}", "active", 1735689600);

    const row = db.prepare("SELECT alerts_enabled FROM products").get() as {
      alerts_enabled: number;
    };

    expect(row.alerts_enabled).toBe(1);
  });
});

describe("worker ownership migration", () => {
  function databaseBeforeOwnership(): Database.Database {
    const db = openEmptyDatabase();
    for (const migration of BEFORE_WORKER_OWNERSHIP) {
      applySqlFile(db, migration);
    }
    return db;
  }

  it("adds coordination without changing existing run history", () => {
    const db = databaseBeforeOwnership();
    const run = db
      .prepare(
        `INSERT INTO runs (started_at, finished_at, outcome, searches_used)
         VALUES (?, ?, ?, ?)`,
      )
      .run(1_785_600_000, 1_785_600_030, "completed", 4);
    db.prepare(
      `INSERT INTO run_failures
         (run_id, product_id, product_title, query, message)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(
      Number(run.lastInsertRowid),
      7,
      "Winterreifen",
      "Winterreifen 205/55 R16",
      "HTTP 429",
    );

    const beforeRuns = db.prepare("SELECT * FROM runs").all();
    const beforeFailures = db.prepare("SELECT * FROM run_failures").all();
    expect(() => db.prepare("SELECT * FROM worker_ownership").all()).toThrow();

    applySqlFile(db, "0010_nice_namor.sql");

    expect(db.prepare("SELECT * FROM runs").all()).toEqual(beforeRuns);
    expect(db.prepare("SELECT * FROM run_failures").all()).toEqual(
      beforeFailures,
    );
    expect(db.prepare("SELECT * FROM worker_ownership").all()).toEqual([]);
  });

  it("enforces the fixed singleton key", () => {
    const db = databaseBeforeOwnership();
    applySqlFile(db, "0010_nice_namor.sql");

    db.prepare(
      `INSERT INTO worker_ownership
         (singleton, pid, owner_token, acquired_at)
       VALUES (1, 123, 'owner', 1785600000)`,
    ).run();

    expect(() =>
      db
        .prepare(
          `INSERT INTO worker_ownership
             (singleton, pid, owner_token, acquired_at)
           VALUES (2, 456, 'not-the-singleton', 1785600001)`,
        )
        .run(),
    ).toThrow(/worker_ownership_singleton_check/);
  });
});
