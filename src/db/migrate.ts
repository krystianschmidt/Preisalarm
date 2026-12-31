/**
 * Programmatic migration.
 *
 * `pnpm db:migrate` (drizzle-kit) is the way during development. This one is
 * for the container, whose image has no drizzle-kit, and for the tests, which
 * build a complete schema in a temporary file.
 */
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { migrate } from "drizzle-orm/better-sqlite3/migrator";

import { isEntryPoint, loadEnvFile } from "@/lib/cli";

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

/** Applies all pending migrations. Safe to run against an up-to-date database. */
export function applyMigrations(db: AppDatabase): void {
  migrate(db, { migrationsFolder: resolveMigrationsFolder() });
}

/** Opens a database at `url` and migrates it to the current schema. */
export function openMigratedDatabase(url: string) {
  const handle = openDatabase(url);
  applyMigrations(handle.db);
  return handle;
}

// Run directly: the container's migration service starts this file, bundled.
if (isEntryPoint(import.meta.url)) {
  loadEnvFile();
  const url = resolveDatabaseUrl();
  const { sqlite } = openMigratedDatabase(url);
  sqlite.close();
  console.log(`Migrations applied to ${url}`);
}
