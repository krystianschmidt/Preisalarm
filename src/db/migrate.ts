/**
 * Programmatic migration.
 *
 * `pnpm db:migrate` (drizzle-kit) is the normal path. This exists so tests can
 * build a complete schema in a temporary location without shelling out.
 */
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { migrate } from "drizzle-orm/better-sqlite3/migrator";

import { openDatabase, resolveDatabaseUrl, type AppDatabase } from "./index";

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const MIGRATIONS_FOLDER = join(PROJECT_ROOT, "drizzle");

/** Applies all pending migrations. Safe to run against an up-to-date database. */
export function applyMigrations(db: AppDatabase): void {
  migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
}

/** Opens a database at `url` and migrates it to the current schema. */
export function openMigratedDatabase(url: string) {
  const handle = openDatabase(url);
  applyMigrations(handle.db);
  return handle;
}

// Allow `tsx src/db/migrate.ts` as an alternative to drizzle-kit.
if (
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/"))
) {
  const url = resolveDatabaseUrl();
  const { sqlite } = openMigratedDatabase(url);
  sqlite.close();
  console.log(`Migrations applied to ${url}`);
}
