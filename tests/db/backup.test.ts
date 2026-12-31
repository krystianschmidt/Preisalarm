import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { backupDatabase, resolveBackupFolder } from "../../src/db/backup";
import { openDatabase } from "../../src/db/index";
import { products } from "../../src/db/schema";

import { createTempDatabase, type TempDatabase } from "./helpers";

const NOW = new Date(2026, 11, 31, 2, 30);

let database: TempDatabase;
let folder: string;

beforeEach(() => {
  database = createTempDatabase();
  folder = resolveBackupFolder(database.path);
});
afterEach(() => {
  database.cleanup();
});

function addProduct(db: TempDatabase["db"], title: string): void {
  db.insert(products).values({ title, type: "concrete", specJson: "{}" }).run();
}

function titlesIn(path: string): string[] {
  const { db, sqlite } = openDatabase(path);
  try {
    return db
      .select()
      .from(products)
      .all()
      .map((product) => product.title);
  } finally {
    sqlite.close();
  }
}

/** A file of the given age in the backup folder. */
function leave(name: string, daysAgo: number): void {
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, name), "alt");
  const then = new Date(NOW.getTime() - daysAgo * 24 * 60 * 60 * 1000);
  utimesSync(join(folder, name), then, then);
}

describe("a copy of the database", () => {
  it("holds everything committed so far while another process is writing", () => {
    // Committed, but still in the -wal file: a copy of app.db alone misses it.
    addProduct(database.db, "Winterreifen");
    const writer = openDatabase(database.path);
    writer.sqlite.exec("BEGIN IMMEDIATE");
    addProduct(writer.db, "noch nicht fertig");

    const copy = backupDatabase(database.sqlite, folder);

    writer.sqlite.exec("COMMIT");
    writer.sqlite.close();
    expect(titlesIn(copy)).toEqual(["Winterreifen"]);
  });

  it("lies beside the database, named after the moment and the occasion", () => {
    const nightly = backupDatabase(database.sqlite, folder, { now: NOW });
    const update = backupDatabase(database.sqlite, folder, {
      now: NOW,
      occasion: "vor-update",
    });

    expect(dirname(nightly)).toBe(join(dirname(database.path), "backup"));
    expect(basename(nightly)).toBe("preisalarm-2026-12-31-0230.db");
    expect(basename(update)).toBe("preisalarm-2026-12-31-0230-vor-update.db");
  });

  it("replaces one taken in the same minute", () => {
    backupDatabase(database.sqlite, folder, { now: NOW });
    addProduct(database.db, "Kopfhörer");

    const copy = backupDatabase(database.sqlite, folder, { now: NOW });

    expect(readdirSync(folder)).toHaveLength(1);
    expect(titlesIn(copy)).toEqual(["Kopfhörer"]);
  });
});

describe("old copies", () => {
  it("go after two weeks, and nothing else does", () => {
    leave("preisalarm-2026-12-16-0230.db", 15);
    leave("preisalarm-2026-12-15-1200-vor-update.db", 15);
    leave("preisalarm-2026-12-18-0230.db", 13);
    leave("app-von-hand-kopiert.db", 400);

    backupDatabase(database.sqlite, folder, { now: NOW });

    expect(readdirSync(folder).sort()).toEqual([
      "app-von-hand-kopiert.db",
      "preisalarm-2026-12-18-0230.db",
      "preisalarm-2026-12-31-0230.db",
    ]);
  });

  it("stay when there is no new one", () => {
    leave("preisalarm-2026-12-01-0230.db", 30);
    const dir = mkdtempSync(join(tmpdir(), "preisalarm-kaputt-"));
    const broken = openDatabase(join(dir, "app.db"));
    try {
      // A schema that no longer parses is what a damaged file looks like.
      broken.sqlite.exec("CREATE TABLE t (a)");
      broken.sqlite.unsafeMode();
      broken.sqlite.pragma("writable_schema = ON");
      broken.sqlite.exec("UPDATE sqlite_master SET sql = 'CREATE TABLE t ('");
      broken.sqlite.pragma("writable_schema = RESET");

      expect(() =>
        backupDatabase(broken.sqlite, folder, { now: NOW }),
      ).toThrow();
    } finally {
      broken.sqlite.close();
      rmSync(dir, { recursive: true, force: true });
    }

    expect(existsSync(join(folder, "preisalarm-2026-12-01-0230.db"))).toBe(
      true,
    );
  });

  it("are not blocked by one that was cut short", () => {
    leave("preisalarm-2026-12-31-0230.db.part", 0);

    backupDatabase(database.sqlite, folder, { now: NOW });

    expect(readdirSync(folder)).toEqual(["preisalarm-2026-12-31-0230.db"]);
  });
});
