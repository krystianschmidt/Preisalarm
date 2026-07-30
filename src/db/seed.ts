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
import {
  alerts,
  matches,
  pricePoints,
  products,
  reviewItems,
  runFailures,
  runs,
} from "./schema";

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

/**
 * Deliberately under-specified: a category with no required attributes and no
 * brand allowlist. The filter cannot decide anything about an offer here, so
 * every candidate comes back `not-discriminating` — which is what the review
 * screen has to present as one question about the product rather than one per
 * offer. Without such a product in the seed there is nothing to look at.
 */
const runningShoeSpec = validateSpec({
  type: "category",
  title: "Laufschuhe Herren Größe 44",
  category: "Laufschuhe",
  quantity: 1,
  priceThreshold: { scope: "total", amount: 90, currency: "EUR" },
  searchQueries: ["Laufschuhe Herren 44"],
});

/**
 * A target stated **per item** on a product that wants several.
 *
 * The seed had four products and all of them used `total`, so no screen had
 * ever rendered the per-unit branch — on a project whose invariants name per
 * unit versus per set as the domain trap, because for tyres the two differ by
 * a factor of four. Every surface that shows a price has this branch; none of
 * them had been looked at.
 *
 * A new product rather than a switched one: reinterpreting an existing history
 * as per-item would silently change what its recorded prices meant.
 */
const bulbSpec = validateSpec({
  type: "category",
  title: "LED-Lampen E27 warmweiß",
  category: "Leuchtmittel",
  requiredAttributes: { size: "E27" },
  brandAllowlist: ["Philips", "Osram"],
  quantity: 6,
  condition: "new",
  priceThreshold: { scope: "per_unit", amount: 4.5, currency: "EUR" },
  searchQueries: ["LED Lampe E27 warmweiß 6er"],
  matchRules: { mustInclude: ["E27"], mustMatchBrand: true },
});

/**
 * Tracked, never alerting — a documented, legitimate state that the seed had
 * no example of.
 *
 * The dashboard's distance-to-target figure omits such a product by
 * construction, which is why that figure now states its coverage. Without one
 * here the qualified caption never appears.
 */
const coffeeSpec = validateSpec({
  type: "concrete",
  title: "Kaffeemühle Baratza Encore",
  category: "Küchengeräte",
  quantity: 1,
  searchQueries: ["Baratza Encore Kaffeemühle"],
});

/** Falling trend from 545 € down to the mockup's current 512,40 €. */
const TYRE_HISTORY = [545.0, 538.9, 531.5, 528.0, 522.75, 517.2, 512.4];

/** Per-item prices for a six-pack: 5,49 € each, target is 4,50 € each. */
const BULB_HISTORY = [6.49, 6.2, 5.99, 5.75, 5.49];

/** No target, so these are history and nothing else. */
const COFFEE_HISTORY = [169.0, 164.5, 159.9];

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
  db.delete(runFailures).run();
  db.delete(runs).run();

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

  const shoes = db
    .insert(products)
    .values({
      title: runningShoeSpec.title,
      type: runningShoeSpec.type,
      specJson: serializeSpec(runningShoeSpec),
      thresholdAmount: toMinorUnits(90),
      thresholdScope: "total",
      status: "active",
      alertsEnabled: true,
      createdAt: daysAgo(2),
    })
    .returning()
    .get();

  const bulbs = db
    .insert(products)
    .values({
      title: bulbSpec.title,
      type: bulbSpec.type,
      specJson: serializeSpec(bulbSpec),
      thresholdAmount: toMinorUnits(4.5),
      thresholdScope: "per_unit",
      status: "active",
      // Tracked and deliberately silent. The other asymmetry the schema
      // carries two fields for: `status` answers "should the worker check
      // this", `alerts_enabled` answers "should it notify me". Only the first
      // was ever exercised. Not put on the paused product on purpose — pausing
      // already suppresses everything, so that pair shows nothing new.
      alertsEnabled: false,
      createdAt: daysAgo(10),
    })
    .returning()
    .get();

  const coffee = db
    .insert(products)
    .values({
      title: coffeeSpec.title,
      type: coffeeSpec.type,
      specJson: serializeSpec(coffeeSpec),
      // No target at all: the columns stay null, as `updateThreshold` leaves
      // them when a target is removed.
      thresholdAmount: null,
      thresholdScope: null,
      status: "active",
      alertsEnabled: true,
      createdAt: daysAgo(5),
    })
    .returning()
    .get();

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

  // A six-pack whose listed price covers all six. The comparison value is
  // therefore a sixth of it, and every screen must say which of the two it is
  // showing — that is the whole point of seeding this product.
  BULB_HISTORY.forEach((perItem, index) => {
    db.insert(pricePoints)
      .values({
        productId: bulbs.id,
        timestamp: daysAgo(BULB_HISTORY.length - 1 - index),
        source: "LampenWelt",
        url: "https://example.test/lampenwelt/philips-e27-6er",
        price: toMinorUnits(perItem * 6),
        rawTitle: "Philips LED E27 warmweiß 6er Pack",
        bundleCount: 6,
      })
      .run();
  });

  COFFEE_HISTORY.forEach((price, index) => {
    db.insert(pricePoints)
      .values({
        productId: coffee.id,
        timestamp: daysAgo(COFFEE_HISTORY.length - 1 - index),
        source: "KaffeeKontor",
        url: "https://example.test/kaffeekontor/baratza-encore",
        price: toMinorUnits(price),
        rawTitle: "Baratza Encore Kaffeemühle schwarz",
        bundleCount: 1,
      })
      .run();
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

  // One open item per uncertain reason, because each is answered differently
  // and a screen built against only the first kind would not survive the other
  // two.
  db.insert(reviewItems)
    .values([
      // The load-index example from the design documents: answerable per
      // offer, and generalisable into a match rule.
      {
        productId: tyres.id,
        candidateJson: JSON.stringify({
          title: "4x Continental TS860 205/55 R16 91H",
          merchant: "Reifen24",
          price: 498.0,
          currency: "EUR",
          url: "https://example.test/reifen24/ts860",
          bundleCount: 4,
        }),
        question:
          "Der Treffer hat Lastindex 91, gesucht war 94. Passt das trotzdem?",
        reasonRule: "uncheckable-attribute",
        reasonDetail: JSON.stringify({
          attribute: "load_index",
          required: "94",
        }),
        status: "open",
        createdAt: daysAgo(1),
      },
      // Answerable only by supplying the count: the price could be for one
      // tyre or for four, and nothing in the title settles it.
      {
        productId: tyres.id,
        candidateJson: JSON.stringify({
          title: "Michelin Alpin 6 205/55 R16 91H Winterreifen",
          merchant: "PneuStore",
          price: 129.9,
          currency: "EUR",
          url: "https://example.test/pneustore/alpin6",
          bundleCount: null,
        }),
        question:
          "Unklar, worauf sich der Preis bezieht (pro Stück oder Satz).",
        reasonRule: "unresolved-unit",
        reasonDetail: JSON.stringify({ detail: "absent-marker" }),
        status: "open",
        createdAt: daysAgo(1),
      },
      // Two offers, one cause: the product is too loosely defined. These must
      // collapse into a single question about the product.
      {
        productId: shoes.id,
        candidateJson: JSON.stringify({
          title: "Brooks Ghost 15 Herren Laufschuh 44",
          merchant: "SportScheck",
          price: 84.95,
          currency: "EUR",
          url: "https://example.test/sportscheck/ghost15",
          bundleCount: 1,
        }),
        question:
          "Die Spezifikation ist zu unscharf, um automatisch zu entscheiden — es fehlen Pflichtangaben oder eine Markenvorgabe.",
        reasonRule: "not-discriminating",
        status: "open",
        createdAt: daysAgo(2),
      },
      {
        productId: shoes.id,
        candidateJson: JSON.stringify({
          title: "ASICS Gel-Nimbus 26 Gr. 44 Running",
          merchant: "Runners Point",
          price: 88.0,
          currency: "EUR",
          url: "https://example.test/runnerspoint/nimbus26",
          bundleCount: 1,
        }),
        question:
          "Die Spezifikation ist zu unscharf, um automatisch zu entscheiden — es fehlen Pflichtangaben oder eine Markenvorgabe.",
        reasonRule: "not-discriminating",
        status: "open",
        createdAt: daysAgo(2),
      },
    ])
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

  // A recorded run, so the shell's indicator has something to describe before
  // a worker is ever started. With one failure on purpose: the branch that
  // matters most is a run that happened and went wrong, and a seed showing
  // only the clean case would leave it unseen until it happens for real.
  const seededRun = db
    .insert(runs)
    .values({
      startedAt: daysAgo(0),
      finishedAt: daysAgo(0),
      outcome: "completed",
      searchesUsed: 5,
      offersSeen: 14,
      pricePointsCreated: 4,
      matchesRecorded: 4,
      reviewItemsCreated: 2,
      duplicatesSkipped: 1,
      alertsSent: 1,
      budgetExhausted: false,
      unprocessedCount: 0,
    })
    .returning({ id: runs.id })
    .get();

  db.insert(runFailures)
    .values({
      runId: seededRun.id,
      productId: shoes.id,
      productTitle: shoes.title,
      query: "Laufschuhe Herren 44",
      message: "HTTP 429 — Anfragelimit des Suchanbieters erreicht",
    })
    .run();

  console.log("Seed angelegt:");
  console.log("  4 Produkte (2 Kategorie, 2 konkret, davon 1 pausiert)");
  console.log(
    `  ${TYRE_HISTORY.length + SONY_HISTORY.length} Preispunkte über 7 Tage`,
  );
  console.log("  1 ausgelöster Alarm");
  console.log("  2 Angebote mit ungeklärter Einheit (verschiedene Gründe)");
  console.log(
    "  4 offene Reviews: je 1 unklares Attribut und unklare Einheit,",
  );
  console.log("    2 zum unscharf definierten Produkt (müssen zu einer Frage");
  console.log("    gruppiert werden)");
  console.log("  1 aufgezeichneter Lauf mit 1 Fehler (Seitenleiste zeigt ihn)");
}

const invokedDirectly =
  process.argv[1] !== undefined &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/"));

if (invokedDirectly) {
  seed();
  closeDb();
}
