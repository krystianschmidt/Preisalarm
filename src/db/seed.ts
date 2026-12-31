/**
 * Development seed data.
 *
 * NOT production data and not a contract — these are the example products from
 * the design documents, plus one product for every state a screen has a branch
 * for. A branch nobody can reach by hand is one nobody has looked at.
 *
 * It clears the tables first, so it can be repeated. It refuses to do that to
 * products that are not its own: a price history cannot be measured again.
 *
 * Usage: pnpm db:seed [--force]
 */
import { count } from "drizzle-orm";
import type { SQLiteTable } from "drizzle-orm/sqlite-core";

import { isEntryPoint, loadEnvFile } from "@/lib/cli";
import { describeUncertainty, type UncertainReason } from "@/lib/match/filter";
import { serializeUncertainReason } from "@/lib/match/reason";
import { toMinorUnits } from "@/lib/price/money";
import { serializeCandidate } from "@/lib/review/candidate";
import { serializeSpec, validateSpec, type ProductSpec } from "@/lib/spec";

import { closeDb, getDb, type AppDatabase, type DbExecutor } from "./index";
import { applyMigrations } from "./migrate";
import {
  alerts,
  matches,
  pricePoints,
  products,
  reviewItems,
  runFailures,
  runProductOutcomes,
  runProductRejections,
  runs,
  type ProductRow,
} from "./schema";

const DAY_MS = 24 * 60 * 60 * 1000;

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
  matchRules: { mustInclude: [], mustMatchBrand: true },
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
  matchRules: { mustInclude: ["42158"], mustMatchBrand: false },
});

/**
 * Deliberately under-specified: a category with no required attributes and no
 * brand allowlist. The filter cannot decide anything about an offer here, so
 * every candidate comes back `not-discriminating` — which is what the review
 * screen has to present as one question about the product rather than one per
 * offer.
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
 * A target stated **per item** on a product that wants several. Every surface
 * that shows a price has this branch, and per unit versus per set is the
 * domain trap.
 */
const bulbSpec = validateSpec({
  type: "category",
  title: "LED-Lampen E27 warmweiß",
  category: "Leuchtmittel",
  optionalAttributes: { Sockel: "E27" },
  brandAllowlist: ["Philips", "Osram"],
  quantity: 6,
  condition: "new",
  priceThreshold: { scope: "per_unit", amount: 4.5, currency: "EUR" },
  searchQueries: ["LED Lampe E27 warmweiß 6er"],
  matchRules: { mustInclude: ["E27"], mustMatchBrand: true },
});

/**
 * Searched every run, offers came back every run, the filter turned every one
 * of them away. Nothing fails and nothing is written, so its price history is
 * empty **on purpose**: a product with a price has no absence to explain.
 *
 * Narrow enough that the rejections are plausible: two brands, new only, and
 * a target low enough for the plausibility band to catch bargain listings.
 */
const espressoSpec = validateSpec({
  type: "category",
  title: "Espressomaschine mit Siebträger",
  category: "Espressomaschinen",
  requiredAttributes: { condition: "new" },
  brandAllowlist: ["Rancilio", "Lelit"],
  quantity: 1,
  condition: "new",
  priceThreshold: { scope: "total", amount: 450, currency: "EUR" },
  searchQueries: ["Rancilio Silvia Siebträger", "Lelit Anna Espressomaschine"],
  matchRules: { mustInclude: ["Siebträger"], mustMatchBrand: true },
});

/**
 * Searched every run, and the searches came back with nothing at all. A
 * different finding from the one above and a different edit: here the search
 * queries are the suspect, there the constraints.
 */
const rareTyreSpec = validateSpec({
  type: "category",
  title: "Winterreifen 225/45 R18 Runflat",
  category: "Winterreifen",
  requiredAttributes: { size: "225/45 R18", season: "winter" },
  brandAllowlist: ["Pirelli"],
  quantity: 4,
  condition: "new",
  priceThreshold: { scope: "total", amount: 620, currency: "EUR" },
  searchQueries: ["Pirelli Winterreifen 225/45 R18 Runflat"],
  matchRules: { mustInclude: ["Runflat"], mustMatchBrand: true },
});

/** Tracked, never alerting: a product without a target is a legitimate state. */
const coffeeSpec = validateSpec({
  type: "concrete",
  title: "Kaffeemühle Baratza Encore",
  category: "Küchengeräte",
  quantity: 1,
  searchQueries: ["Baratza Encore Kaffeemühle"],
  matchRules: { mustInclude: ["Baratza", "Encore"], mustMatchBrand: false },
});

/** Measured once, by an offer that was none. */
const vacuumSpec = validateSpec({
  type: "concrete",
  title: "Dyson V15 Detect Absolute",
  category: "Staubsauger",
  quantity: 1,
  condition: "new",
  priceThreshold: { scope: "total", amount: 550, currency: "EUR" },
  searchQueries: ["Dyson V15 Detect Absolute"],
  matchRules: { mustInclude: ["V15", "Absolute"], mustMatchBrand: false },
});

/** Exported so a test can hold them to the rules the app itself enforces. */
export const SEED_SPECS: readonly ProductSpec[] = [
  winterTyresSpec,
  sonySpec,
  legoSpec,
  runningShoeSpec,
  bulbSpec,
  espressoSpec,
  rareTyreSpec,
  coffeeSpec,
  vacuumSpec,
];

/** Falling trend from 545 € down to the mockup's current 512,40 €. */
const TYRE_HISTORY = [545.0, 538.9, 531.5, 528.0, 522.75, 517.2, 512.4];

/**
 * Per-item prices for a six-pack. Target is 4,50 € each.
 *
 * The dip to 4,20 € is a sale that ended. It is what the seeded alert refers
 * to: an alert row has to point at a price point that really crossed the
 * target, or the recorded comparison would describe something that never
 * happened.
 */
const BULB_HISTORY = [6.49, 6.2, 4.2, 5.75, 5.49];

/** No target, so these are history and nothing else. */
const COFFEE_HISTORY = [169.0, 164.5, 159.9];

/** Falling trend crossing the 279 € target, ending at the mockup's 268,99 €. */
const SONY_HISTORY = [299.0, 294.5, 289.0, 284.99, 279.99, 274.5, 268.99];

/** The products whose price history the seed would delete and nobody can bring back. */
function foreignProducts(db: AppDatabase): string[] {
  const own = new Set(SEED_SPECS.map((spec) => spec.title));
  return db
    .select({ title: products.title })
    .from(products)
    .all()
    .map(({ title }) => title)
    .filter((title) => !own.has(title));
}

export function seed(
  db: AppDatabase,
  { force = false }: { force?: boolean } = {},
): void {
  applyMigrations(db);

  const foreign = foreignProducts(db);
  if (foreign.length > 0 && !force) {
    throw new Error(
      `Diese Datenbank enthält eigene Produkte: ${foreign.join(", ")}. ` +
        "Der Seed würde sie mit ihrem gesamten Preisverlauf löschen. " +
        "Wenn das gewollt ist: pnpm db:seed --force",
    );
  }

  db.transaction((tx) => {
    // Order matters: children before parents.
    tx.delete(alerts).run();
    tx.delete(reviewItems).run();
    tx.delete(matches).run();
    tx.delete(pricePoints).run();
    tx.delete(products).run();
    tx.delete(runProductRejections).run();
    tx.delete(runProductOutcomes).run();
    tx.delete(runFailures).run();
    tx.delete(runs).run();

    fill(tx);
  });
}

function fill(tx: DbExecutor): void {
  // One clock for everything: the offers of a run carry the same moment, and
  // that is what makes them one measurement.
  const now = Date.now();
  const daysAgo = (days: number) => new Date(now - days * DAY_MS);

  function track(
    spec: ProductSpec,
    createdAt: Date,
    overrides: Partial<typeof products.$inferInsert> = {},
  ): ProductRow {
    const threshold = spec.priceThreshold;
    return tx
      .insert(products)
      .values({
        title: spec.title,
        type: spec.type,
        specJson: serializeSpec(spec),
        // Null without a target, as `updateThreshold` leaves them.
        thresholdAmount: threshold ? toMinorUnits(threshold.amount) : null,
        thresholdScope: threshold?.scope ?? null,
        createdAt,
        ...overrides,
      })
      .returning()
      .get();
  }

  const tyres = track(winterTyresSpec, daysAgo(7));
  const sony = track(sonySpec, daysAgo(14));
  track(legoSpec, daysAgo(21), { status: "paused" });
  const shoes = track(runningShoeSpec, daysAgo(2));
  // Tracked and deliberately silent: `status` answers "should the worker check
  // this", `alerts_enabled` answers "should it notify me".
  const bulbs = track(bulbSpec, daysAgo(10), { alertsEnabled: false });
  const coffee = track(coffeeSpec, daysAgo(5));
  const espresso = track(espressoSpec, daysAgo(10));
  const rareTyres = track(rareTyreSpec, daysAgo(9));
  const vacuum = track(vacuumSpec, daysAgo(6));

  /** One offer the filter accepted: the measurement, and the decision on it. */
  function measure(
    product: ProductRow,
    days: number,
    offer: {
      source: string;
      url: string;
      price: number;
      rawTitle: string;
      bundleCount: number;
    },
    overrides: Partial<typeof pricePoints.$inferInsert> = {},
  ): number {
    const { source, price } = offer;
    const url = `https://example.test/${offer.url}`;
    const lastSeen = daysAgo(days);

    tx.insert(matches)
      .values({
        productId: product.id,
        source,
        offerKey: url,
        lastSeen,
        decision: "accepted",
      })
      .onConflictDoUpdate({
        target: [matches.productId, matches.offerKey],
        set: { lastSeen },
      })
      .run();

    return tx
      .insert(pricePoints)
      .values({
        ...offer,
        productId: product.id,
        timestamp: lastSeen,
        url,
        price: toMinorUnits(price),
        ...overrides,
      })
      .returning({ id: pricePoints.id })
      .get().id;
  }

  /** The same offer, run after run, up to today. Returns the measurements. */
  function follow(
    product: ProductRow,
    history: readonly number[],
    offer: Omit<Parameters<typeof measure>[2], "price">,
  ): number[] {
    return history.map((price, index) =>
      measure(product, history.length - 1 - index, { ...offer, price }),
    );
  }

  follow(tyres, TYRE_HISTORY, {
    source: "ReifenDirekt",
    url: "reifendirekt/continental-ts860",
    rawTitle: "4x Continental TS860 205/55 R16 91H",
    bundleCount: 4,
  });
  // Dearer than the offer above in every run they share, so they stand in the
  // list and move neither the price nor the chart.
  follow(tyres, [541.0, 538.0, 534.5], {
    source: "Reifen24",
    url: "reifen24/alpin6",
    rawTitle: "4x Michelin Alpin 6 205/55 R16 91H",
    bundleCount: 4,
  });
  // Cheapest of its run, and gone since: „Tiefstpreis“ refers to an offer that
  // is no longer current.
  measure(tyres, 4, {
    source: "PneuStore",
    url: "pneustore/ultragrip9",
    price: 509.0,
    rawTitle: "4x Goodyear UltraGrip 9+ 205/55 R16 91H",
    bundleCount: 4,
  });

  const sonyPoints = follow(sony, SONY_HISTORY, {
    source: "MediaShop",
    url: "mediashop/sony-wh1000xm5",
    rawTitle: "Sony WH-1000XM5 Kopfhörer schwarz",
    bundleCount: 1,
  });
  // A six-pack whose listed price covers all six. The comparison value is
  // therefore a sixth of it, and every screen must say which of the two it is
  // showing.
  const bulbPoints = follow(
    bulbs,
    BULB_HISTORY.map((perItem) => perItem * 6),
    {
      source: "LampenWelt",
      url: "lampenwelt/philips-e27-6er",
      rawTitle: "Philips LED E27 warmweiß 6er Pack",
      bundleCount: 6,
    },
  );
  follow(coffee, COFFEE_HISTORY, {
    source: "KaffeeKontor",
    url: "kaffeekontor/baratza-encore",
    rawTitle: "Baratza Encore Kaffeemühle schwarz",
    bundleCount: 1,
  });

  // An accessory that passes every rule a title can pass. It was announced,
  // and withdrawn a day later: the figures ignore it, the list keeps it with
  // the way back, and the alert says what became of it.
  const hubcaps = measure(
    tyres,
    3,
    {
      source: "FelgenFuchs",
      url: "felgenfuchs/radzierblenden",
      price: 89.9,
      rawTitle:
        "4x Radzierblende für Winterreifen 205/55 R16, passend für Continental",
      bundleCount: 4,
    },
    { disregardedAt: daysAgo(2), disregardedReason: "wrong-product" },
  );
  // The only measurement a product has, withdrawn: it was searched, found and
  // measured, and still has no price.
  measure(
    vacuum,
    1,
    {
      source: "Bestpreis-Outlet",
      url: "bestpreis-outlet/dyson-v15",
      price: 99.0,
      rawTitle: "Dyson V15 Detect Absolute Akkustaubsauger",
      bundleCount: 1,
    },
    { disregardedAt: daysAgo(0), disregardedReason: "implausible-price" },
  );

  // Two offers whose unit nobody could read, for two different reasons. Today
  // a run asks instead of recording them; databases from before that still hold
  // such rows, and the list has to show them for what they are.
  tx.insert(pricePoints)
    .values([
      {
        productId: tyres.id,
        timestamp: daysAgo(0),
        source: "Reifen24",
        url: "https://example.test/reifen24/ts860-einzeln",
        price: toMinorUnits(129.0),
        rawTitle: "Continental WinterContact TS860 205/55 R16 91H",
        bundleCount: null,
        unresolvedReason: "absent-marker",
      },
      {
        productId: tyres.id,
        timestamp: daysAgo(0),
        source: "TyreMarket",
        url: "https://example.test/tyremarket/ts860-mixed",
        price: toMinorUnits(268.0),
        rawTitle: "2x Continental TS860 205/55 R16 - 4 Stück Angebot",
        bundleCount: null,
        unresolvedReason: "conflicting-markers",
      },
    ])
    .run();

  /** Asked and worded the way a run does it. */
  function ask(
    product: ProductRow,
    createdAt: Date,
    reason: UncertainReason,
    candidate: {
      title: string;
      merchant: string;
      price: number;
      url: string;
      bundleCount: number | null;
    },
  ): void {
    const stored = serializeUncertainReason(reason);
    tx.insert(reviewItems)
      .values({
        productId: product.id,
        candidateJson: serializeCandidate({
          ...candidate,
          url: `https://example.test/${candidate.url}`,
          currency: "EUR",
        }),
        question: describeUncertainty(reason),
        reasonRule: stored.rule,
        reasonDetail: stored.detail,
        createdAt,
      })
      .run();
  }

  // One open question of every kind, because each is answered differently.
  // Whether it is the product at all:
  ask(
    tyres,
    daysAgo(1),
    {
      rule: "unstated-attribute",
      attribute: "size",
      required: "205/55 R16",
    },
    {
      title: "4x Continental WinterContact TS 870 (alle Größen)",
      merchant: "Reifen24",
      price: 298.0,
      url: "reifen24/ts870",
      bundleCount: 4,
    },
  );
  // Answerable only by supplying the count: the price could be for one tyre or
  // for four, and nothing in the title settles it.
  ask(
    tyres,
    daysAgo(1),
    { rule: "unresolved-unit", detail: "absent-marker" },
    {
      title: "Michelin Alpin 6 205/55 R16 91H Winterreifen",
      merchant: "PneuStore",
      price: 129.9,
      url: "pneustore/alpin6",
      bundleCount: null,
    },
  );
  // Two offers, one cause: the product is too loosely defined. These must
  // collapse into a single question about the product.
  ask(
    shoes,
    daysAgo(2),
    { rule: "not-discriminating" },
    {
      title: "Brooks Ghost 15 Herren Laufschuh 44",
      merchant: "SportScheck",
      price: 84.95,
      url: "sportscheck/ghost15",
      bundleCount: 1,
    },
  );
  ask(
    shoes,
    daysAgo(2),
    { rule: "not-discriminating" },
    {
      title: "ASICS Gel-Nimbus 26 Gr. 44 Running",
      merchant: "Runners Point",
      price: 88.0,
      url: "runnerspoint/nimbus26",
      bundleCount: 1,
    },
  );

  tx.insert(alerts)
    .values([
      // Sony crossed its target today, as in the mockup.
      //
      // **Deliberately without the recorded comparison.** Rows written before
      // those columns existed genuinely have none, and the alert screen has a
      // branch for exactly that.
      {
        productId: sony.id,
        pricePointId: sonyPoints.at(-1)!,
        sentAt: daysAgo(0),
        channel: "ntfy",
      },
      // The other branch: an alert that recorded what it compared. A per-item
      // target on a six-pack — «4,20 €» means something different per item
      // than for the pack, by a factor of six.
      {
        productId: bulbs.id,
        pricePointId: bulbPoints[BULB_HISTORY.indexOf(4.2)]!,
        sentAt: daysAgo(2),
        channel: "ntfy",
        thresholdAmount: toMinorUnits(4.5),
        thresholdScope: "per_unit",
        comparisonValue: toMinorUnits(4.2),
        quantity: 6,
      },
      // And one that was a false alarm.
      {
        productId: tyres.id,
        pricePointId: hubcaps,
        sentAt: daysAgo(3),
        channel: "ntfy",
        thresholdAmount: toMinorUnits(480),
        thresholdScope: "total",
        comparisonValue: toMinorUnits(89.9),
        quantity: 4,
      },
    ])
    .run();

  // A run that was cut short, dated **before** the completed one on purpose.
  // Interrupted-then-ran-again is the ordinary sequence, and it leaves a run
  // that happened and had failures as the one the sidebar shows daily.
  tx.insert(runs)
    .values({
      startedAt: daysAgo(1),
      finishedAt: daysAgo(1),
      outcome: "interrupted",
    })
    .run();

  // Three completed runs, so the counts below have a denominator worth
  // reading.
  const recordedRuns = [3, 2, 0].map((days) => {
    const startedAt = daysAgo(days);
    const today = days === 0;
    const { id } = tx
      .insert(runs)
      .values({
        startedAt,
        finishedAt: startedAt,
        outcome: "completed",
        searchesUsed: today ? 5 : 4,
        offersSeen: today ? 14 : 11,
        pricePointsCreated: today ? 4 : 2,
        matchesRecorded: today ? 4 : 2,
        reviewItemsCreated: today ? 2 : 0,
        duplicatesSkipped: today ? 1 : 0,
        alertsSent: today ? 1 : 0,
        budgetExhausted: false,
        unprocessedCount: 0,
      })
      .returning({ id: runs.id })
      .get();
    return { id, startedAt };
  });

  // With one failure on purpose: the branch that matters most is a run that
  // happened and went wrong.
  tx.insert(runFailures)
    .values({
      runId: recordedRuns.at(-1)!.id,
      productId: shoes.id,
      productTitle: shoes.title,
      query: "Laufschuhe Herren 44",
      message:
        "SerpApi antwortete mit Status 429: You are exceeding the hourly throughput limit.",
    })
    .run();

  for (const run of recordedRuns) {
    const nothing = {
      runId: run.id,
      finishedAt: run.startedAt,
      searchesUsed: 1,
      offersSeen: 0,
      offersRejected: 0,
      offersDecided: 0,
      duplicatesSkipped: 0,
      pricePointsWritten: 0,
      reviewItemsCreated: 0,
    };

    tx.insert(runProductOutcomes)
      .values([
        // Offers came back every time, and the filter turned every one away.
        {
          ...nothing,
          productId: espresso.id,
          offersSeen: 7,
          offersRejected: 7,
        },
        // Searched, and the searches came back with nothing at all.
        { ...nothing, productId: rareTyres.id },
        // The ordinary productive case, so the two above are read against
        // something.
        {
          ...nothing,
          productId: tyres.id,
          searchesUsed: 2,
          offersSeen: 9,
          offersRejected: 6,
          offersDecided: 1,
          duplicatesSkipped: 1,
          pricePointsWritten: 1,
        },
        // Sony and LEGO deliberately get **no** row: a product the budget never
        // reached must read as „noch nicht gesucht“, never as one that was
        // searched and found nothing.
      ])
      .run();

    // Mixed reasons, because one reason reads as a single bad rule and several
    // read as what it is.
    tx.insert(runProductRejections)
      .values(
        [
          { reasonRule: "brand", reasonDetail: "", count: 4 },
          { reasonRule: "condition", reasonDetail: "new", count: 2 },
          { reasonRule: "price", reasonDetail: "below", count: 1 },
        ].map((rejection) => ({
          runId: run.id,
          productId: espresso.id,
          ...rejection,
        })),
      )
      .run();
  }
}

/** Counted from the database, so the summary cannot claim what is not there. */
function report(db: AppDatabase): void {
  const rows = (table: SQLiteTable) =>
    db.select({ rows: count() }).from(table).get()!.rows;

  console.log(
    [
      `Seed angelegt: ${rows(products)} Produkte, ${rows(pricePoints)} Messungen, ${rows(alerts)} Alarme, ${rows(runs)} Läufe.`,
      "",
      "  Winterreifen 205/55    mehrere Händler, eine verworfene Messung samt Alarm, zwei offene Fragen",
      "  Sony WH-1000XM5        Ziel erreicht; der Alarm ohne aufgezeichneten Vergleich",
      "  LED-Lampen             Ziel pro Stück, Benachrichtigung aus",
      "  Kaffeemühle            ohne Preisziel",
      "  Laufschuhe             zu unscharf beschrieben: eine Frage zum Produkt",
      "  Espressomaschine       gesucht, alle Angebote abgelehnt",
      "  Winterreifen 225/45    gesucht, gar keine Angebote",
      "  Dyson V15              einzige Messung verworfen",
      "  LEGO Technic           pausiert, nie gesucht",
    ].join("\n"),
  );
}

if (isEntryPoint(import.meta.url)) {
  loadEnvFile();
  const db = getDb();
  try {
    seed(db, { force: process.argv.includes("--force") });
    report(db);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  } finally {
    closeDb();
  }
}
