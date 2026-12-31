/**
 * Makes one copy of the database, then exits. In the container the backup
 * service starts it, at every start and every night; see `docker-backup.sh`.
 *
 * Usage: pnpm db:backup
 */
import { existsSync, statSync } from "node:fs";

import { loadEnvFile } from "@/lib/cli";

import { backupDatabase, resolveBackupFolder } from "./backup";
import { openDatabase, resolveDatabaseUrl } from "./index";

loadEnvFile();
const url = resolveDatabaseUrl();

// Opening a missing file creates it, and the copy of an empty database looks
// like any other.
if (!existsSync(url)) {
  console.error(`Nichts zu sichern: „${url}“ gibt es nicht.`);
  process.exit(1);
}

const { sqlite } = openDatabase(url);
try {
  const path = backupDatabase(sqlite, resolveBackupFolder(url));
  console.log(
    `Gesichert: ${path} (${Math.ceil(statSync(path).size / 1024)} KB)`,
  );
} finally {
  sqlite.close();
}
