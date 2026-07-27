import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { openMigratedDatabase } from "../../src/db/migrate";

export interface TempDatabase {
  db: ReturnType<typeof openMigratedDatabase>["db"];
  sqlite: ReturnType<typeof openMigratedDatabase>["sqlite"];
  path: string;
  cleanup: () => void;
}

/**
 * A migrated database in a throwaway directory.
 *
 * A real file, not `:memory:` — the WAL and concurrency behaviour under test
 * only exists for file-backed databases.
 */
export function createTempDatabase(): TempDatabase {
  const dir = mkdtempSync(join(tmpdir(), "preisalarm-test-"));
  const path = join(dir, "test.db");
  const { db, sqlite } = openMigratedDatabase(path);

  return {
    db,
    sqlite,
    path,
    cleanup: () => {
      sqlite.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
