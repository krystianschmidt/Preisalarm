import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import Database from "better-sqlite3";
import { afterEach, describe, expect, it } from "vitest";

const PROJECT_ROOT = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const MIGRATIONS = join(PROJECT_ROOT, "drizzle");

const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()?.();
});

function tempDbPath(): string {
  const dir = mkdtempSync(join(tmpdir(), "preisalarm-mig-"));
  cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
  return join(dir, "migrate.db");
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
    const db = new Database(tempDbPath());
    cleanups.push(() => db.close());

    // State of the world before the write path existed.
    applySqlFile(db, "0000_modern_johnny_blaze.sql");

    db.prepare(
      `INSERT INTO products (title, type, spec_json, status, created_at)
       VALUES (?, ?, ?, ?, ?)`,
    ).run("Winterreifen 205/55 R16", "category", "{}", "active", 1735689600);

    expect(
      db.prepare("SELECT COUNT(*) AS n FROM products").get(),
    ).toEqual({ n: 1 });

    // The column did not exist yet.
    const columnsBefore = db
      .prepare("PRAGMA table_info(products)")
      .all()
      .map((c) => (c as { name: string }).name);
    expect(columnsBefore).not.toContain("alerts_enabled");

    applySqlFile(db, "0001_flaky_mercury.sql");

    const row = db
      .prepare("SELECT alerts_enabled FROM products")
      .get() as { alerts_enabled: number };

    // Existing products must keep notifying exactly as they did before —
    // a migration that silently switched alerts off would be invisible until
    // the first missed alert.
    expect(row.alerts_enabled).toBe(1);
  });

  it("makes the column non-nullable with a default", () => {
    const db = new Database(tempDbPath());
    cleanups.push(() => db.close());

    applySqlFile(db, "0000_modern_johnny_blaze.sql");
    applySqlFile(db, "0001_flaky_mercury.sql");

    const column = db
      .prepare("PRAGMA table_info(products)")
      .all()
      .find((c) => (c as { name: string }).name === "alerts_enabled") as
      | { notnull: number; dflt_value: string | null }
      | undefined;

    expect(column?.notnull).toBe(1);
    expect(column?.dflt_value).toBeTruthy();
  });

  it("defaults a product inserted without the column to enabled", () => {
    const db = new Database(tempDbPath());
    cleanups.push(() => db.close());

    applySqlFile(db, "0000_modern_johnny_blaze.sql");
    applySqlFile(db, "0001_flaky_mercury.sql");

    db.prepare(
      `INSERT INTO products (title, type, spec_json, status, created_at)
       VALUES (?, ?, ?, ?, ?)`,
    ).run("Sony WH-1000XM5", "concrete", "{}", "active", 1735689600);

    const row = db
      .prepare("SELECT alerts_enabled FROM products")
      .get() as { alerts_enabled: number };

    expect(row.alerts_enabled).toBe(1);
  });
});
