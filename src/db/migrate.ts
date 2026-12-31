/**
 * Brings a database to the current schema: for `pnpm db:migrate`, for the
 * container's migration service, and for the tests, which build a complete
 * schema in a temporary file.
 */
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import type Database from "better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { readMigrationFiles } from "drizzle-orm/migrator";

import { isEntryPoint, loadEnvFile } from "@/lib/cli";

import { backupDatabase, resolveBackupFolder } from "./backup";
import { openDatabase, resolveDatabaseUrl, type AppDatabase } from "./index";

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

/**
 * Where the migrations are.
 *
 * Derived from this file's own location, which holds while the file sits two
 * levels below the project root — and stops holding the moment it is bundled
 * into a single output file somewhere else. `MIGRATIONS_DIR` exists for that
 * case: the container image places the folder at a fixed path and says so,
 * rather than letting a wrong guess surface as "no migrations found", which
 * looks exactly like an up-to-date database.
 */
export function resolveMigrationsFolder(
  env: Record<string, string | undefined> = process.env,
): string {
  const configured = env["MIGRATIONS_DIR"]?.trim();
  return configured ? resolve(configured) : join(PROJECT_ROOT, "drizzle");
}

/**
 * Applies all pending migrations. Safe to run against an up-to-date database.
 *
 * With foreign keys off, or a migration that rebuilds a table takes everything
 * that refers to it along: to SQLite, DROP TABLE deletes the rows as well, so
 * rebuilding `products` would empty the price history and report success. The
 * generated files do switch the keys off, but Drizzle runs those inside a
 * transaction, where that statement has no effect.
 */
export function applyMigrations(db: AppDatabase): void {
  const sqlite = db.$client;

  sqlite.pragma("foreign_keys = OFF");
  try {
    migrate(db, { migrationsFolder: resolveMigrationsFolder() });
  } finally {
    sqlite.pragma("foreign_keys = ON");
  }

  // What SQLite would have refused meanwhile, asked for afterwards.
  const orphans = sqlite.pragma("foreign_key_check") as { table: string }[];
  if (orphans.length > 0) {
    const tables = [...new Set(orphans.map((row) => row.table))].join(", ");
    throw new Error(
      `Nach der Migration verweisen ${orphans.length} Zeilen ins Leere: ${tables}`,
    );
  }
}

/** Opens a database at `url` and migrates it to the current schema. */
export function openMigratedDatabase(url: string) {
  const handle = openDatabase(url);
  applyMigrations(handle.db);
  return handle;
}

/**
 * Whether there is data, and a schema change waiting to be applied to it.
 *
 * Drizzle's own rule for the second: whatever is newer than the last one
 * applied is still to come.
 */
function changesExistingData(sqlite: Database.Database): boolean {
  const tables = sqlite.prepare("SELECT name FROM sqlite_master").pluck().all();
  if (tables.length === 0) return false;
  if (!tables.includes("__drizzle_migrations")) return true;

  const applied = Number(
    sqlite
      .prepare("SELECT max(created_at) FROM __drizzle_migrations")
      .pluck()
      .get(),
  );
  return readMigrationFiles({
    migrationsFolder: resolveMigrationsFolder(),
  }).some((migration) => migration.folderMillis > applied);
}

/**
 * Updates the database of an installation, copying it first if that changes the
 * schema. Fails before anything is touched when the copy cannot be made.
 */
export function updateDatabase(url: string): { backup: string | null } {
  const { db, sqlite } = openDatabase(url);
  try {
    const backup = changesExistingData(sqlite)
      ? backupDatabase(sqlite, resolveBackupFolder(url), {
          occasion: "vor-update",
        })
      : null;
    applyMigrations(db);
    return { backup };
  } finally {
    sqlite.close();
  }
}

if (isEntryPoint(import.meta.url)) {
  loadEnvFile();
  const url = resolveDatabaseUrl();
  const { backup } = updateDatabase(url);
  if (backup !== null) console.log(`Vorher gesichert: ${backup}`);
  console.log(`Schema aktuell: ${url}`);
}
