/**
 * Development seed data.
 *
 * NOT production data and not a contract — these are the example products from
 * the design documents, so UI work has something realistic to render before
 * the worker exists. Safe to re-run: it clears the tables first.
 *
 * Usage: pnpm db:seed
 */
import { serializeSpec, validateSpec } from "../lib/spec";
import { toMinorUnits } from "../lib/price/money";
import { closeDb, getDb } from "./index";
import { applyMigrations } from "./migrate";
import { alerts, matches, pricePoints, products, reviewItems } from "./schema";

const DAY_MS = 24 * 60 * 60 * 1000;

function daysAgo(days: number): Date {
  return new Date(Date.now() - days * DAY_MS);
}

const winterTyresSpec = validateSpec({
  type: "category",
  title: "Winterreifen 205/55 R16",
  category: "Winterreifen",
  requiredAttributes: { size: "205/55 R16", season: "winter" },
  optionalAttributes: { load_index: "91", speed_rating: "H" },
  brandAllowlist: ["Continental", "Michelin", "Goodyear"],
  quantity: 4,
  condition: "new",
  priceThreshold: { scope: "total", amount: 480, currency: "EUR" },
  searchQueries: [
    "Winterreifen 205/55 R16 Continental",
    "Winterreifen 205/55 R16 Michelin",
    "Winterreifen 205/55 R16 Goodyear",
  ],
  matchRules: { mustInclude: ["205/55", "R16"], mustMatchBrand: true },
});

const sonySpec = validateSpec({
  type: "concrete",
  title: "Sony WH-1000XM5 Kopfhörer (schwarz)",
  category: "Kopfhörer",
  quantity: 1,
  priceThreshold: { scope: "total", amount: 279, currency: "EUR" },
  searchQueries: ["Sony WH-1000XM5 schwarz"],
  matchRules: { mustInclude: ["WH-1000XM5"], mustMatchBrand: false },
});

const legoSpec = validateSpec({
  type: "concrete",
  title: "LEGO Technic 42158 NASA Rover",
  category: "Spielzeug",
  quantity: 1,
  priceThreshold: { scope: "total", amount: 180, currency: "EUR" },
  searchQueries: ["LEGO Technic 42158 NASA Rover Perseverance"],
});

/** Falling trend from 545 € down to the mockup's current 512,40 €. */
const TYRE_HISTORY = [545.0, 538.9, 531.5, 528.0, 522.75, 517.2, 512.4];

/** Falling trend crossing the 279 € target, ending at the mockup's 268,99 €. */
const SONY_HISTORY = [299.0, 294.5, 289.0, 284.99, 279.99, 274.5, 268.99];

export function seed(): void {
  const db = getDb();
  applyMigrations(db);

  // Order matters: children before parents.
  db.delete(alerts).run();
  db.delete(reviewItems).run();
  db.delete(matches).run();
  db.delete(pricePoints).run();
  db.delete(products).run();

  const tyres = db
    .insert(products)
    .values({
      title: winterTyresSpec.title,
      type: winterTyresSpec.type,
      specJson: serializeSpec(winterTyresSpec),
      thresholdAmount: toMinorUnits(480),
      thresholdScope: "total",
      status: "active",
      alertsEnabled: true,
      createdAt: daysAgo(7),
    })
    .returning()
    .get();

  const sony = db
    .insert(products)
    .values({
      title: sonySpec.title,
      type: sonySpec.type,
      specJson: serializeSpec(sonySpec),
      thresholdAmount: toMinorUnits(279),
      thresholdScope: "total",
      status: "active",
      alertsEnabled: true,
      createdAt: daysAgo(14),
    })
    .returning()
    .get();

  db.insert(products)
    .values({
      title: legoSpec.title,
      type: legoSpec.type,
      specJson: serializeSpec(legoSpec),
      thresholdAmount: toMinorUnits(180),
      thresholdScope: "total",
      status: "paused",
      alertsEnabled: true,
      createdAt: daysAgo(21),
    })
    .run();

  TYRE_HISTORY.forEach((price, index) => {
    db.insert(pricePoints)
      .values({
        productId: tyres.id,
        timestamp: daysAgo(TYRE_HISTORY.length - 1 - index),
        source: "ReifenDirekt",
        url: "https://example.test/reifendirekt/continental-ts860",
        price: toMinorUnits(price),
        rawTitle: "4x Continental TS860 205/55 R16 91H",
        bundleCount: 4,
      })
      .run();
  });

  let sonyLastPointId = 0;
  SONY_HISTORY.forEach((price, index) => {
    const row = db
      .insert(pricePoints)
      .values({
        productId: sony.id,
        timestamp: daysAgo(SONY_HISTORY.length - 1 - index),
        source: "MediaShop",
        url: "https://example.test/mediashop/sony-wh1000xm5",
        price: toMinorUnits(price),
        rawTitle: "Sony WH-1000XM5 Kopfhörer schwarz",
        bundleCount: 1,
      })
      .returning()
      .get();
    sonyLastPointId = row.id;
  });

  // An offer whose price unit could not be determined: no bundle marker on a
  // product wanting four. Gives the review path something real to show, and
  // exercises the stored reason rather than a fixed one.
  db.insert(pricePoints)
    .values({
      productId: tyres.id,
      timestamp: daysAgo(0),
      source: "Reifen24",
      url: "https://example.test/reifen24/ts860-einzeln",
      price: toMinorUnits(129.0),
      rawTitle: "Continental WinterContact TS860 205/55 R16 91H",
      bundleCount: null,
      unresolvedReason: "absent-marker",
    })
    .run();

  // A second one that failed for a different reason, so the two are visibly
  // distinct on screen instead of sharing one message.
  db.insert(pricePoints)
    .values({
      productId: tyres.id,
      timestamp: daysAgo(0),
      source: "TyreMarket",
      url: "https://example.test/tyremarket/ts860-mixed",
      price: toMinorUnits(268.0),
      rawTitle: "2x Continental TS860 205/55 R16 - 4 Stück Angebot",
      bundleCount: null,
      unresolvedReason: "conflicting-markers",
    })
    .run();

  db.insert(matches)
    .values([
      {
        productId: tyres.id,
        source: "ReifenDirekt",
        url: "https://example.test/reifendirekt/continental-ts860",
        lastSeen: daysAgo(0),
        decision: "accepted",
      },
      {
        productId: sony.id,
        source: "MediaShop",
        url: "https://example.test/mediashop/sony-wh1000xm5",
        lastSeen: daysAgo(0),
        decision: "accepted",
      },
    ])
    .run();

  // The load-index example from the design documents.
  db.insert(reviewItems)
    .values({
      productId: tyres.id,
      candidateJson: JSON.stringify({
        title: "4x Continental TS860 205/55 R16 91H",
        merchant: "Reifen24",
        price: 498.0,
        url: "https://example.test/reifen24/ts860",
      }),
      question:
        "Der Treffer hat Lastindex 91, gesucht war 94. Passt das trotzdem?",
      status: "open",
      createdAt: daysAgo(1),
    })
    .run();

  // Sony crossed its target — the mockup shows this alert as fired today.
  db.insert(alerts)
    .values({
      productId: sony.id,
      pricePointId: sonyLastPointId,
      sentAt: daysAgo(0),
      channel: "ntfy",
    })
    .run();

  console.log("Seed angelegt:");
  console.log("  3 Produkte (1 Kategorie, 2 konkret, davon 1 pausiert)");
  console.log(
    `  ${TYRE_HISTORY.length + SONY_HISTORY.length} Preispunkte über 7 Tage`,
  );
  console.log("  1 offenes Review, 1 ausgelöster Alarm");
  console.log("  2 Angebote mit ungeklärter Einheit (verschiedene Gründe)");
}

const invokedDirectly =
  process.argv[1] !== undefined &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/"));

if (invokedDirectly) {
  seed();
  closeDb();
}
