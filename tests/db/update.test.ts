import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resolveBackupFolder } from "../../src/db/backup";
import { openDatabase } from "../../src/db/index";
import { openMigratedDatabase, updateDatabase } from "../../src/db/migrate";
import { pricePoints, products } from "../../src/db/schema";

const MIGRATIONS = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../drizzle",
);

interface Journal {
  entries: { idx: number; when: number; tag: string; breakpoints: boolean }[];
}

let dir: string;
let url: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "preisalarm-update-"));
  url = join(dir, "app.db");
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

/** The project's migrations, with one more behind them. */
function nextVersion(sql: string): void {
  const folder = join(dir, "drizzle");
  cpSync(MIGRATIONS, folder, { recursive: true });

  const path = join(folder, "meta/_journal.json");
  const journal = JSON.parse(readFileSync(path, "utf8")) as Journal;
  const last = journal.entries.at(-1)!;
  journal.entries.push({
    ...last,
    idx: last.idx + 1,
    when: last.when + 1,
    tag: "9999_next",
  });
  writeFileSync(path, JSON.stringify(journal));
  writeFileSync(join(folder, "9999_next.sql"), sql);
  vi.stubEnv("MIGRATIONS_DIR", folder);
}

/** An installation with a product and one price it was seen at. */
function installed(): void {
  const { db, sqlite } = openMigratedDatabase(url);
  db.insert(products)
    .values({ id: 1, title: "Winterreifen", type: "category", specJson: "{}" })
    .run();
  db.insert(pricePoints)
    .values({ productId: 1, timestamp: new Date(), price: 45_900 })
    .run();
  sqlite.close();
}

function read<T>(path: string, sql: string): T {
  const { sqlite } = openDatabase(path);
  try {
    return sqlite.prepare(sql).pluck().get() as T;
  } finally {
    sqlite.close();
  }
}

const HAS_COLUMN =
  "SELECT count(*) FROM pragma_table_info('products') WHERE name = 'note'";

describe("the copy before a schema change", () => {
  it("holds the data as it was", () => {
    installed();
    nextVersion("ALTER TABLE products ADD note text;");

    const { backup } = updateDatabase(url);

    expect(backup).toMatch(/-vor-update\.db$/);
    expect(read(backup!, "SELECT title FROM products")).toBe("Winterreifen");
    expect(read(backup!, HAS_COLUMN)).toBe(0);
    expect(read(url, HAS_COLUMN)).toBe(1);
  });

  it("is left out when nothing changes, or nothing is there yet", () => {
    expect(updateDatabase(url).backup).toBeNull();
    expect(updateDatabase(url).backup).toBeNull();

    expect(existsSync(resolveBackupFolder(url))).toBe(false);
  });

  it("comes first: without it the schema stays as it is", () => {
    installed();
    nextVersion("ALTER TABLE products ADD note text;");
    writeFileSync(resolveBackupFolder(url), "kein Ordner");

    expect(() => updateDatabase(url)).toThrow();

    expect(read(url, HAS_COLUMN)).toBe(0);
  });
});

describe("a failed migration", () => {
  it("leaves the database as it was, and the copy beside it", () => {
    installed();
    nextVersion(
      "ALTER TABLE products ADD note text;--> statement-breakpoint\nkaputt;",
    );

    expect(() => updateDatabase(url)).toThrow();

    expect(read(url, HAS_COLUMN)).toBe(0);
    expect(read(url, "SELECT count(*) FROM price_points")).toBe(1);
    expect(readdirSync(resolveBackupFolder(url))).toHaveLength(1);
  });
});

describe("rows that refer to a rebuilt table", () => {
  /** What drizzle-kit writes for a change SQLite has no ALTER TABLE for. */
  function rebuildProducts(copy: string): string {
    const create = read<string>(
      url,
      "SELECT sql FROM sqlite_master WHERE name = 'products'",
    );
    return [
      "PRAGMA foreign_keys=OFF;",
      `${create.replace("products", "__new_products")};`,
      copy,
      "DROP TABLE `products`;",
      "ALTER TABLE `__new_products` RENAME TO `products`;",
      "PRAGMA foreign_keys=ON;",
    ].join("--> statement-breakpoint\n");
  }

  it("survive it", () => {
    // Drizzle runs the file inside a transaction, where switching the foreign
    // keys off does nothing. DROP TABLE then deleted every price of every
    // product, and the update reported success.
    installed();
    nextVersion(
      rebuildProducts("INSERT INTO `__new_products` SELECT * FROM `products`;"),
    );

    updateDatabase(url);

    expect(read(url, "SELECT count(*) FROM price_points")).toBe(1);
  });

  it("stop the update when they are left pointing at nothing", () => {
    installed();
    nextVersion(rebuildProducts("SELECT 1;"));

    expect(() => updateDatabase(url)).toThrow(/ins Leere: price_points/);
  });
});
