import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { afterEach, describe, expect, it } from "vitest";

import { selectPriceHistory } from "../../src/db/queries";
import * as schema from "../../src/db/schema";
import { settle } from "../../src/lib/pipeline/settle";
import { readStanding } from "../../src/lib/pipeline/situation";

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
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

/**
 * Without waiting for the disk. `applySqlFile` commits every statement on its
 * own, and in a container that alone took longer than a test may.
 */
function openEmptyDatabase(): Database.Database {
  const db = new Database(tempDbPath());
  cleanups.push(() => db.close());
  db.pragma("synchronous = OFF");
  return db;
}

function applySqlFile(db: Database.Database, filename: string): void {
  const sql = readFileSync(join(MIGRATIONS, filename), "utf8");
  // drizzle separates statements with a breakpoint marker.
  for (const statement of sql.split("--> statement-breakpoint")) {
    const trimmed = statement.trim();
    if (trimmed) db.exec(trimmed);
  }
}

const FILES = readdirSync(MIGRATIONS)
  .filter((filename) => filename.endsWith(".sql"))
  .sort();

/** A database as it was before the migration with this number. */
function databaseBefore(number: string): Database.Database {
  const db = openEmptyDatabase();
  for (const filename of FILES) {
    if (filename < number) applySqlFile(db, filename);
  }
  return db;
}

/** From there to the current schema, which is the one the code reads. */
function updateFrom(number: string, db: Database.Database): void {
  for (const filename of FILES) {
    if (filename >= number) applySqlFile(db, filename);
  }
}

/**
 * Applies the migrations one at a time rather than through the drizzle
 * migrator, which only runs them all. Stepping through is the only way to
 * observe what happens to rows that existed *before* a later migration.
 */
describe("alerts_enabled migration", () => {
  it("leaves products that existed before it with alerting enabled", () => {
    const db = openEmptyDatabase();

    // State of the world before the write path existed.
    applySqlFile(db, "0000_modern_johnny_blaze.sql");

    db.prepare(
      `INSERT INTO products (title, type, spec_json, status, created_at)
       VALUES (?, ?, ?, ?, ?)`,
    ).run("Winterreifen 205/55 R16", "category", "{}", "active", 1735689600);

    expect(db.prepare("SELECT COUNT(*) AS n FROM products").get()).toEqual({
      n: 1,
    });

    // The column did not exist yet.
    const columnsBefore = db
      .prepare("PRAGMA table_info(products)")
      .all()
      .map((c) => (c as { name: string }).name);
    expect(columnsBefore).not.toContain("alerts_enabled");

    applySqlFile(db, "0001_flaky_mercury.sql");

    const row = db.prepare("SELECT alerts_enabled FROM products").get() as {
      alerts_enabled: number;
    };

    // Existing products must keep notifying exactly as they did before —
    // a migration that silently switched alerts off would be invisible until
    // the first missed alert.
    expect(row.alerts_enabled).toBe(1);
  });

  it("makes the column non-nullable with a default", () => {
    const db = openEmptyDatabase();

    applySqlFile(db, "0000_modern_johnny_blaze.sql");
    applySqlFile(db, "0001_flaky_mercury.sql");

    const column = db
      .prepare("PRAGMA table_info(products)")
      .all()
      .find((c) => (c as { name: string }).name === "alerts_enabled") as
      { notnull: number; dflt_value: string | null } | undefined;

    expect(column?.notnull).toBe(1);
    expect(column?.dflt_value).toBeTruthy();
  });

  it("defaults a product inserted without the column to enabled", () => {
    const db = openEmptyDatabase();

    applySqlFile(db, "0000_modern_johnny_blaze.sql");
    applySqlFile(db, "0001_flaky_mercury.sql");

    db.prepare(
      `INSERT INTO products (title, type, spec_json, status, created_at)
       VALUES (?, ?, ?, ?, ?)`,
    ).run("Sony WH-1000XM5", "concrete", "{}", "active", 1735689600);

    const row = db.prepare("SELECT alerts_enabled FROM products").get() as {
      alerts_enabled: number;
    };

    expect(row.alerts_enabled).toBe(1);
  });
});

describe("worker ownership migration", () => {
  it("adds coordination without changing existing run history", () => {
    const db = databaseBefore("0010");
    const run = db
      .prepare(
        `INSERT INTO runs (started_at, finished_at, outcome, searches_used)
         VALUES (?, ?, ?, ?)`,
      )
      .run(1_785_600_000, 1_785_600_030, "completed", 4);
    db.prepare(
      `INSERT INTO run_failures
         (run_id, product_id, product_title, query, message)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(
      Number(run.lastInsertRowid),
      7,
      "Winterreifen",
      "Winterreifen 205/55 R16",
      "HTTP 429",
    );

    const beforeRuns = db.prepare("SELECT * FROM runs").all();
    const beforeFailures = db.prepare("SELECT * FROM run_failures").all();
    expect(() => db.prepare("SELECT * FROM worker_ownership").all()).toThrow();

    applySqlFile(db, "0010_nice_namor.sql");

    expect(db.prepare("SELECT * FROM runs").all()).toEqual(beforeRuns);
    expect(db.prepare("SELECT * FROM run_failures").all()).toEqual(
      beforeFailures,
    );
    expect(db.prepare("SELECT * FROM worker_ownership").all()).toEqual([]);
  });

  it("enforces the fixed singleton key", () => {
    const db = databaseBefore("0010");
    applySqlFile(db, "0010_nice_namor.sql");

    db.prepare(
      `INSERT INTO worker_ownership
         (singleton, pid, owner_token, acquired_at)
       VALUES (1, 123, 'owner', 1785600000)`,
    ).run();

    expect(() =>
      db
        .prepare(
          `INSERT INTO worker_ownership
             (singleton, pid, owner_token, acquired_at)
           VALUES (2, 456, 'not-the-singleton', 1785600001)`,
        )
        .run(),
    ).toThrow(/worker_ownership_singleton_check/);
  });
});

/**
 * What an installation in use holds when the offers themselves come to be kept:
 * answers of the user among those the filter gave itself, and measurements that
 * were withdrawn for two different reasons.
 */
describe("offers migration", () => {
  const OFFERS = "0014_stale_nocturne.sql";
  const YESTERDAY = 1_798_700_400;
  const TODAY = 1_798_786_800;

  const page = (name: string) => `https://shop.example/${name}`;

  function databaseInUse(): Database.Database {
    const db = databaseBefore("0014");

    db.prepare(
      `INSERT INTO products (id, title, type, spec_json, threshold_amount, threshold_scope)
       VALUES (1, 'Winterreifen 205/55 R16', 'category', ?, 48000, 'total')`,
    ).run(
      // Without any of the fields that came later.
      JSON.stringify({
        type: "category",
        title: "Winterreifen 205/55 R16",
        category: "Winterreifen",
        requiredAttributes: { size: "205/55 R16" },
        optionalAttributes: {},
        brandAllowlist: [],
        quantity: 4,
        condition: "new",
        priceThreshold: { scope: "total", amount: 480, currency: "EUR" },
        searchQueries: ["Winterreifen 205/55 R16"],
        matchRules: { mustInclude: [], mustExclude: [], mustMatchBrand: false },
      }),
    );

    const stated = "4x Continental TS870 205/55 R16";
    const unstated = "4x Goodyear UltraGrip 9+ (alle Größen)";
    const point = db.prepare(
      `INSERT INTO price_points
         (id, product_id, timestamp, source, url, price, raw_title, bundle_count,
          disregarded_at, disregarded_reason)
       VALUES (?, 1, ?, 'Reifenhaus', ?, ?, ?, 4, ?, ?)`,
    );
    point.run(1, YESTERDAY, page("a"), 49900, stated, null, null);
    point.run(2, TODAY, page("a"), 48900, stated, null, null);
    point.run(3, TODAY, page("b"), 42900, unstated, null, null);
    point.run(4, TODAY, page("c"), 9900, stated, TODAY, "implausible-price");
    point.run(5, TODAY, page("d"), 41900, stated, TODAY, "offer-excluded");

    const answer = db.prepare(
      `INSERT INTO matches (product_id, source, url, last_seen, decision)
       VALUES (1, 'Reifenhaus', ?, ?, ?)`,
    );
    answer.run(page("a"), TODAY, "accepted");
    answer.run(page("b"), TODAY, "accepted");
    answer.run("google:4711", TODAY, "accepted");
    answer.run(page("d"), TODAY, "rejected");

    const question = db.prepare(
      `INSERT INTO review_items
         (product_id, candidate_json, question, reason_rule, reason_detail,
          created_at, status, decision, decided_at, price_point_id)
       VALUES (1, ?, 'Welche Größe?', 'unstated-attribute', ?, ?, ?, ?, ?, ?)`,
    );
    const ask = (
      title: string,
      url: string,
      answered: { pricePointId: number | null } | null,
    ) =>
      question.run(
        JSON.stringify({
          title,
          price: 429,
          currency: "EUR",
          merchant: "Reifenhaus",
          url,
          secondHand: false,
          bundleCount: 4,
        }),
        JSON.stringify({ attribute: "size", required: "205/55 R16" }),
        TODAY,
        ...(answered === null
          ? ["open", null, null, null]
          : ["resolved", "confirmed", TODAY, answered.pricePointId]),
      );
    ask(unstated, page("b"), { pricePointId: 3 });
    ask(unstated, "https://google.example/#headlineOfferDocid:4711", {
      pricePointId: null,
    });
    ask("4x Michelin Alpin 6 (alle Größen)", page("e"), null);
    return db;
  }

  it("keeps the user's answers and drops what the filter noted itself", () => {
    const db = databaseInUse();

    applySqlFile(db, OFFERS);

    expect(
      db.prepare("SELECT url, decision FROM matches ORDER BY id").all(),
    ).toEqual([
      { url: page("b"), decision: "accepted" },
      { url: "google:4711", decision: "accepted" },
      { url: page("d"), decision: "rejected" },
    ]);
  });

  it("tells a withdrawn measurement from an excluded offer", () => {
    const db = databaseInUse();

    applySqlFile(db, OFFERS);

    expect(
      db
        .prepare("SELECT id, disregarded_reason AS reason FROM price_points")
        .all(),
    ).toEqual([
      { id: 1, reason: null },
      { id: 2, reason: null },
      { id: 3, reason: null },
      { id: 4, reason: "implausible-price" },
      { id: 5, reason: "ruled-out" },
    ]);
  });

  // The first search after the update judges everything on record anew. Nothing
  // the user sees may change because of it.
  it("leaves figures and open questions as they were", () => {
    const sqlite = databaseInUse();
    updateFrom("0014", sqlite);
    const db = drizzle(sqlite, { schema });

    settle(db, readStanding(db, 1)!, new Date((TODAY + 86_400) * 1000));

    expect(selectPriceHistory(db, 1).map(({ id }) => id)).toEqual([1, 2, 3]);
    expect(
      sqlite
        .prepare(
          "SELECT json_extract(candidate_json, '$.title') FROM review_items WHERE status = 'open'",
        )
        .pluck()
        .all(),
    ).toEqual(["4x Michelin Alpin 6 (alle Größen)"]);
  });
});

/**
 * The table of sent messages is rebuilt here, because an advertisement has no
 * measurement a message could refer to. A rebuild copies every row.
 */
describe("messages migration", () => {
  const MESSAGES = "0015_dry_morlun.sql";

  function databaseInUse(): Database.Database {
    const db = databaseBefore("0015");
    db.exec(
      `INSERT INTO products (id, title, type, spec_json, status)
         VALUES (1, 'Winterreifen', 'category', '{}', 'active'),
                (2, 'Kopfhörer', 'concrete', '{}', 'paused');
       INSERT INTO price_points (id, product_id, timestamp, price, bundle_count)
         VALUES (1, 1, 1798700400, 47200, 4), (2, 1, 1798786800, 46800, 4);
       INSERT INTO alerts
           (id, product_id, price_point_id, sent_at, channel, threshold_amount,
            threshold_scope, comparison_value, quantity)
         VALUES (1, 1, 1, 1798700460, 'ntfy', NULL, NULL, NULL, NULL),
                (2, 1, 2, 1798786860, 'ntfy', 48000, 'total', 46800, 4);
       INSERT INTO worker_status (singleton, started_at, seen_at)
         VALUES (1, 1798786800, 1798786860);`,
    );
    return db;
  }

  it("keeps every message, as one about a reached target", () => {
    const db = databaseInUse();
    const before = db.prepare("SELECT * FROM alerts ORDER BY id").all();

    applySqlFile(db, MESSAGES);

    expect(db.prepare("SELECT * FROM alerts ORDER BY id").all()).toEqual(
      before.map((row) => ({
        ...(row as object),
        kind: "target",
        message: null,
        held_until: null,
      })),
    );
  });

  it("changes nothing about when a product reports", () => {
    const db = databaseInUse();

    applySqlFile(db, MESSAGES);

    expect(
      db
        .prepare(
          `SELECT status, alerts_enabled, alert_mode, alert_on_low, alert_on_fall,
                  bought_at, bought_price, bought_from
           FROM products ORDER BY id`,
        )
        .all(),
    ).toEqual(
      ["active", "paused"].map((status) => ({
        status,
        alerts_enabled: 1,
        alert_mode: "once",
        alert_on_low: 0,
        alert_on_fall: null,
        bought_at: null,
        bought_price: null,
        bought_from: null,
      })),
    );
  });

  it("still lets a measurement be announced only once", () => {
    const db = databaseInUse();
    applySqlFile(db, MESSAGES);
    const announce = db.prepare(
      `INSERT INTO alerts (product_id, price_point_id, sent_at, channel, kind)
       VALUES (1, ?, 1798873200, 'ntfy', 'new-offers')`,
    );

    expect(() => announce.run(2)).toThrow(/UNIQUE/);
    // Advertisements have none, and there may be any number of those.
    announce.run(null);
    announce.run(null);
  });
});
