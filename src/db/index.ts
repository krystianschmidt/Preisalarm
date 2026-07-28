/**
 * The shared database connection.
 *
 * The Next.js app and the worker are separate OS processes sharing one SQLite
 * file. Write-ahead logging and a busy timeout are what make that work, and
 * both are *per-connection* settings — a second connection opened elsewhere
 * without them reintroduces "database is locked" while this module sits right
 * there looking correct.
 *
 * So `openDatabase` is the only way to open the file, and it always applies
 * them. Application code uses the `db` singleton; tests use `openDatabase`
 * against a temporary path to get isolation with identical configuration.
 *
 * NOTE: `better-sqlite3` is a native module. Anything importing this file must
 * run in the Node runtime — never the Edge runtime.
 */
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";

import * as schema from "./schema";

const DEFAULT_DATABASE_URL = "./data/app.db";

/** Milliseconds a blocked statement waits before failing. */
const BUSY_TIMEOUT_MS = 5000;

export type AppDatabase = ReturnType<typeof drizzle<typeof schema>>;

/**
 * Anything that can execute statements: the connection itself, or a
 * transaction handed to a `db.transaction` callback.
 *
 * A transaction is not an `AppDatabase` — it has no `$client` — so a helper
 * typed against the connection cannot be called inside one. Widening those
 * helpers to this union is what lets a multi-table write stay in a single
 * transaction instead of being split into separately-failing statements.
 */
export type DbExecutor =
  AppDatabase | Parameters<Parameters<AppDatabase["transaction"]>[0]>[0];

export interface OpenDatabaseResult {
  db: AppDatabase;
  /** The underlying handle, for pragmas and for closing in tests. */
  sqlite: Database.Database;
}

/**
 * Opens a database with the settings that make two-process access safe.
 *
 * In-memory databases (`:memory:`) skip WAL — it is meaningless without a
 * file, and SQLite silently reports `memory` as the journal mode instead.
 */
export function openDatabase(url: string): OpenDatabaseResult {
  const isMemory = url === ":memory:" || url.startsWith("file::memory:");

  if (!isMemory) {
    // A fresh clone has no data/ directory; better-sqlite3 will not create it.
    mkdirSync(dirname(resolve(url)), { recursive: true });
  }

  const sqlite = new Database(url);

  if (!isMemory) {
    sqlite.pragma("journal_mode = WAL");
  }
  sqlite.pragma(`busy_timeout = ${BUSY_TIMEOUT_MS}`);
  // Drizzle declares foreign keys; SQLite ignores them unless asked.
  sqlite.pragma("foreign_keys = ON");

  return { db: drizzle(sqlite, { schema }), sqlite };
}

/**
 * Takes a plain record rather than `NodeJS.ProcessEnv`: Next augments that type
 * to require `NODE_ENV`, which would force every caller — including tests — to
 * supply it just to read one optional variable.
 */
export function resolveDatabaseUrl(
  env: Record<string, string | undefined> = process.env,
): string {
  return env["DATABASE_URL"]?.trim() || DEFAULT_DATABASE_URL;
}

/**
 * Lazily opened, then cached for the lifetime of the process.
 *
 * Deliberately not opened at import time: importing this module would
 * otherwise create `data/app.db` as a side effect, including during test runs
 * and in any environment where the path is not writable.
 */
let shared: OpenDatabaseResult | null = null;

function sharedHandle(): OpenDatabaseResult {
  shared ??= openDatabase(resolveDatabaseUrl());
  return shared;
}

/** The application's database handle. Use this; do not open your own. */
export function getDb(): AppDatabase {
  return sharedHandle().db;
}

/** Closes the shared connection. Intended for tests and clean shutdown. */
export function closeDb(): void {
  shared?.sqlite.close();
  shared = null;
}

export { schema };
