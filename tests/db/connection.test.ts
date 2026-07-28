import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { openDatabase, resolveDatabaseUrl } from "../../src/db/index";
import { openMigratedDatabase } from "../../src/db/migrate";
import { products } from "../../src/db/schema";

const cleanups: Array<() => void> = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "preisalarm-conn-"));
  cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()?.();
});

describe("connection configuration", () => {
  it("enables write-ahead logging", () => {
    const { sqlite } = openDatabase(join(tempDir(), "wal.db"));
    try {
      expect(sqlite.pragma("journal_mode", { simple: true })).toBe("wal");
    } finally {
      sqlite.close();
    }
  });

  it("sets a non-zero busy timeout", () => {
    const { sqlite } = openDatabase(join(tempDir(), "busy.db"));
    try {
      expect(sqlite.pragma("busy_timeout", { simple: true })).toBeGreaterThan(
        0,
      );
    } finally {
      sqlite.close();
    }
  });

  it("enforces foreign keys", () => {
    const { sqlite } = openDatabase(join(tempDir(), "fk.db"));
    try {
      expect(sqlite.pragma("foreign_keys", { simple: true })).toBe(1);
    } finally {
      sqlite.close();
    }
  });

  it("creates the parent directory when it does not exist", () => {
    const path = join(tempDir(), "nested", "deeper", "app.db");
    expect(existsSync(path)).toBe(false);

    const { sqlite } = openDatabase(path);
    try {
      expect(existsSync(path)).toBe(true);
    } finally {
      sqlite.close();
    }
  });
});

describe("two processes, one file", () => {
  it("lets a reader proceed while a write transaction is open", () => {
    const path = join(tempDir(), "shared.db");

    // Stands in for the worker process.
    const writer = openMigratedDatabase(path);
    // Stands in for the Next.js app — a separate connection to the same file.
    const reader = openDatabase(path);

    try {
      writer.sqlite.prepare("BEGIN IMMEDIATE").run();
      writer.db
        .insert(products)
        .values({
          title: "Winterreifen 205/55 R16",
          type: "category",
          specJson: "{}",
          createdAt: new Date(),
        })
        .run();

      // Under the default rollback journal this throws SQLITE_BUSY.
      const rows = reader.db.select().from(products).all();
      expect(Array.isArray(rows)).toBe(true);

      writer.sqlite.prepare("COMMIT").run();

      // The committed row is visible to the reader afterwards.
      expect(reader.db.select().from(products).all()).toHaveLength(1);
    } finally {
      reader.sqlite.close();
      writer.sqlite.close();
    }
  });
});

describe("database url resolution", () => {
  it("falls back to the project default", () => {
    expect(resolveDatabaseUrl({})).toBe("./data/app.db");
  });

  it("honours DATABASE_URL", () => {
    expect(resolveDatabaseUrl({ DATABASE_URL: "./other/place.db" })).toBe(
      "./other/place.db",
    );
  });

  it("ignores a blank DATABASE_URL", () => {
    expect(resolveDatabaseUrl({ DATABASE_URL: "   " })).toBe("./data/app.db");
  });
});

describe("migrations", () => {
  it("builds the full schema on a database file that does not exist", () => {
    const path = join(tempDir(), "fresh.db");
    expect(existsSync(path)).toBe(false);

    const { sqlite } = openMigratedDatabase(path);
    try {
      const tables = sqlite
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .all()
        .map((row) => (row as { name: string }).name);

      for (const expected of [
        "products",
        "price_points",
        "matches",
        "review_items",
        "alerts",
      ]) {
        expect(tables).toContain(expected);
      }
    } finally {
      sqlite.close();
    }
  });

  it("is safe to apply to an already-migrated database", () => {
    const path = join(tempDir(), "twice.db");

    const first = openMigratedDatabase(path);
    first.sqlite.close();

    expect(() => {
      const second = openMigratedDatabase(path);
      second.sqlite.close();
    }).not.toThrow();
  });
});
