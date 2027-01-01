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

import { readingBasis, type OfferReading } from "@/lib/assistant/reading";
import { isEntryPoint, loadEnvFile } from "@/lib/cli";
import { modelOf } from "@/lib/match/model";
import {
  RejectionTally,
  type RejectionCount,
} from "@/lib/match/rejectionTally";
import { settle } from "@/lib/pipeline/settle";
import { loadStanding } from "@/lib/pipeline/situation";
import { toMinorUnits } from "@/lib/price/money";
import { resolveOfferForSpec } from "@/lib/price/unit";
import { anOffer, type RawOffer } from "@/lib/search/offer";
import {
  parseSpec,
  searchesPerRun,
  serializeSpec,
  validateSpec,
  type ProductSpec,
} from "@/lib/spec";

import { closeDb, getDb, type AppDatabase, type DbExecutor } from "./index";
import { applyMigrations } from "./migrate";
import { storeModelDetails } from "./models";
import { recordAnswer, recordSightings, type Sighting } from "./offers";
import {
  alerts,
  matches,
  models,
  offers,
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

/**
 * A kind of product with several models, new and used, from every source. The
 * brands do not exist: what buyers and tests say about them is made up.
 */
const fryerSpec = validateSpec({
  type: "category",
  title: "Heißluftfritteuse",
  notes: "Für vier Personen und gut zu reinigen. Kein Kombigerät mit Grill.",
  category: "Heißluftfritteusen",
  brandAllowlist: ["Kocharo"],
  quantity: 1,
  condition: "any",
  usedMaxPrice: 75,
  priceThreshold: { scope: "total", amount: 90, currency: "EUR" },
  searchQueries: ["Heißluftfritteuse 5 Liter"],
  usedQuery: "Heißluftfritteuse",
  sources: { ebay: true, classifieds: true },
  matchRules: { mustIncludeAny: ["Heißluftfritteuse", "Airfryer"] },
});

/** Found in advertisements only, and those do not say what they cost. */
const bicycleSpec = validateSpec({
  type: "category",
  title: "Kinderfahrrad 16 Zoll",
  category: "Fahrräder",
  requiredAttributes: { Radgröße: "16 Zoll" },
  quantity: 1,
  condition: "used",
  priceThreshold: { scope: "total", amount: 60, currency: "EUR" },
  searchQueries: ["Kinderfahrrad 16 Zoll gebraucht"],
  sources: { classifieds: true },
  matchRules: { mustIncludeAny: ["Kinderfahrrad", "Kinderrad"] },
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
  fryerSpec,
  bicycleSpec,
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
    tx.delete(offers).run();
    tx.delete(models).run();
    tx.delete(products).run();
    tx.delete(runProductRejections).run();
    tx.delete(runProductOutcomes).run();
    tx.delete(runFailures).run();
    tx.delete(runs).run();

    fill(tx);
  });
}

/** What the assistant read out of a title. */
const read = (
  brand: string,
  model: string,
  tier: OfferReading["tier"],
  variant: string | null = null,
): OfferReading => ({
  fits: "yes",
  reason: "Eine Heißluftfritteuse in passender Größe.",
  brand,
  model,
  tier,
  variant,
});

type Facts = Parameters<typeof anOffer>[0];

/** What one run did with a product, as it is recorded. */
interface Outcome {
  product: ProductRow;
  seen: number;
  matched: number;
  questions: number;
  decided: number;
  rejected: number;
  rejections: RejectionCount[];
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
  const fryer = track(fryerSpec, daysAgo(4));
  const bicycle = track(bicycleSpec, daysAgo(3));

  const listing = (facts: Facts): RawOffer =>
    anOffer({
      currency: "EUR",
      ...facts,
      url: `https://example.test/${facts.url}`,
    });

  /** One earlier measurement of an offer. */
  function measure(
    product: ProductRow,
    days: number,
    facts: Facts & { price: number },
    overrides: Partial<typeof pricePoints.$inferInsert> = {},
  ): number {
    const { merchant, url, currency, rawTitle } = listing(facts);
    const { price } = facts;
    const resolution = resolveOfferForSpec(parseSpec(product.specJson), {
      price,
      rawTitle,
    });
    const known = resolution.verdict === "resolved";

    return tx
      .insert(pricePoints)
      .values({
        productId: product.id,
        timestamp: daysAgo(days),
        source: merchant,
        url,
        price: toMinorUnits(price),
        secondHand: false,
        currency: currency ?? product.currency,
        rawTitle,
        bundleCount: known ? resolution.bundleCount : null,
        unresolvedReason: known ? null : resolution.reason,
        ...overrides,
      })
      .returning({ id: pricePoints.id })
      .get().id;
  }

  // What today's run found, product by product. What becomes of it is for
  // `settle` to say, as in a real run.
  const today = new Map<ProductRow, Sighting[]>([[rareTyres, []]]);

  function find(
    product: ProductRow,
    facts: Facts,
    reading: OfferReading | null = null,
  ): RawOffer {
    const offer = listing(facts);
    const readFor =
      reading === null
        ? null
        : readingBasis(parseSpec(product.specJson), offer);
    today.set(product, [
      ...(today.get(product) ?? []),
      { offer, reading, readFor },
    ]);
    return offer;
  }

  /** The same offer, run after run, up to today. Returns the measurements. */
  function follow(
    product: ProductRow,
    history: readonly number[],
    facts: Facts,
    reading: OfferReading | null = null,
  ): number[] {
    find(product, { ...facts, price: history.at(-1)! }, reading);
    return history.map((price, index) =>
      measure(product, history.length - 1 - index, { ...facts, price }),
    );
  }

  // --- A set of four, sold by several shops ----------------------------------
  follow(tyres, TYRE_HISTORY, {
    merchant: "ReifenDirekt",
    url: "reifendirekt/continental-ts860",
    rawTitle: "4x Continental TS860 205/55 R16 91H",
    rating: 4.6,
    reviews: 1240,
  });
  // Dearer than the offer above in every run they share, so they stand in the
  // list and move neither the price nor the chart.
  follow(tyres, [541.0, 538.0, 534.5], {
    merchant: "Reifen24",
    url: "reifen24/alpin6",
    rawTitle: "4x Michelin Alpin 6 205/55 R16 91H",
    rating: 4.8,
    reviews: 860,
  });
  // Cheapest of its run, and gone since: „Tiefstpreis“ refers to an offer that
  // is no longer current.
  measure(tyres, 4, {
    merchant: "PneuStore",
    url: "pneustore/ultragrip9",
    price: 509.0,
    rawTitle: "4x Goodyear UltraGrip 9+ 205/55 R16 91H",
  });
  // Whether it is the right one at all, nobody can tell from the title …
  find(tyres, {
    merchant: "Reifen24",
    url: "reifen24/ts870",
    price: 298.0,
    rawTitle: "4x Continental WinterContact TS 870 (alle Größen)",
  });
  // … and here nobody can tell whether the price is for one or for four.
  find(tyres, {
    merchant: "PneuStore",
    url: "pneustore/alpin6",
    price: 129.9,
    rawTitle: "Michelin Alpin 6 205/55 R16 91H Winterreifen",
  });

  const sonyPoints = follow(sony, SONY_HISTORY, {
    merchant: "MediaShop",
    url: "mediashop/sony-wh1000xm5",
    rawTitle: "Sony WH-1000XM5 Kopfhörer schwarz",
    shipping: 0,
  });
  // A six-pack whose listed price covers all six. The comparison value is
  // therefore a sixth of it, and every screen must say which of the two it is
  // showing.
  const bulbPoints = follow(
    bulbs,
    BULB_HISTORY.map((perItem) => perItem * 6),
    {
      merchant: "LampenWelt",
      url: "lampenwelt/philips-e27-6er",
      rawTitle: "Philips LED E27 warmweiß 6er Pack",
    },
  );
  follow(coffee, COFFEE_HISTORY, {
    merchant: "KaffeeKontor",
    url: "kaffeekontor/baratza-encore",
    rawTitle: "Baratza Encore Kaffeemühle schwarz",
  });

  // An accessory that passed every rule there was. It was announced, and
  // withdrawn a day later: the figures ignore it, the list keeps it with the
  // way back, and the alert says what became of it.
  const hubcaps = measure(
    tyres,
    3,
    {
      merchant: "FelgenFuchs",
      url: "felgenfuchs/radzierblenden",
      price: 89.9,
      rawTitle: "4x Radzierblende Winterreifen 205/55 R16 Continental",
    },
    { disregardedAt: daysAgo(2), disregardedReason: "wrong-product" },
  );
  // The only measurement a product has, withdrawn: it was searched, found and
  // measured, and still has no price.
  measure(
    vacuum,
    1,
    {
      merchant: "Bestpreis-Outlet",
      url: "bestpreis-outlet/dyson-v15",
      price: 99.0,
      rawTitle: "Dyson V15 Detect Absolute Akkustaubsauger",
    },
    { disregardedAt: daysAgo(0), disregardedReason: "implausible-price" },
  );

  // Two offers whose unit nobody could read, for two different reasons. Today
  // a run asks instead of recording them; databases from before that still hold
  // such rows, and the list has to show them for what they are.
  measure(tyres, 0, {
    merchant: "Reifen24",
    url: "reifen24/ts860-einzeln",
    price: 129.0,
    rawTitle: "Continental WinterContact TS860 205/55 R16 91H",
  });
  measure(tyres, 0, {
    merchant: "TyreMarket",
    url: "tyremarket/ts860-mixed",
    price: 268.0,
    rawTitle: "2x Continental TS860 205/55 R16 - 4 Stück Angebot",
  });

  // Two offers, one cause: the product is too loosely defined. These collapse
  // into a single question about the product.
  find(shoes, {
    merchant: "SportScheck",
    url: "sportscheck/ghost15",
    price: 84.95,
    rawTitle: "Brooks Ghost 15 Herren Laufschuh 44",
  });
  find(shoes, {
    merchant: "Runners Point",
    url: "runnerspoint/nimbus26",
    price: 88.0,
    rawTitle: "ASICS Gel-Nimbus 26 Gr. 44 Running",
  });

  // Every one of them turned away. Mixed reasons, because one reason reads as a
  // single bad rule and several read as what it is.
  for (const [rawTitle, price] of [
    ["Gaggia Classic Evo Pro Siebträger", 429],
    ["Sage Bambino Siebträger Espressomaschine", 329],
    ["De'Longhi Dedica Siebträgermaschine EC 685", 159],
    ["Graef Salita Siebträger ES400", 169],
    ["Rancilio Silvia Siebträger gebraucht", 380],
    ["Lelit Anna Siebträger generalüberholt", 349],
    ["Lelit Anna Siebträger Tamper 58 mm", 24.9],
  ] as const) {
    find(espresso, {
      merchant: "Kaffeehaus24",
      url: `kaffeehaus24/${rawTitle.replaceAll(/\W+/g, "-").toLowerCase()}`,
      price,
      rawTitle,
    });
  }

  // --- Several models, new and used, from every source -----------------------
  const airchef = {
    rawTitle: "Kocharo AirChef XL KA-6200 Heißluftfritteuse 6,2 l schwarz",
    url: "kuechenwelt/ka-6200",
    merchant: "KüchenWelt",
    rating: 4.7,
    reviews: 2140,
  };
  follow(
    fryer,
    [139.0, 134.9, 129.99],
    airchef,
    read("Kocharo", "KA-6200", "high", "schwarz"),
  );
  find(
    fryer,
    {
      rawTitle: "Kocharo KA-6200 Airfryer XL 6,2 Liter",
      url: "elektrofuchs/ka-6200",
      merchant: "ElektroFuchs",
      price: 124.9,
      shipping: 5.95,
    },
    read("Kocharo", "KA-6200", "high"),
  );
  follow(
    fryer,
    [99.9, 94.9, 94.9],
    {
      rawTitle: "Fritella CrispMax FC-550 Heißluftfritteuse 5,5 L",
      url: "mediashop/fc-550",
      merchant: "MediaShop",
      rating: 4.4,
      reviews: 860,
    },
    read("Fritella", "FC-550", "mid"),
  );
  find(
    fryer,
    {
      rawTitle: "Nordkessel NK-4500 Heißluftfritteuse 4,5 l 1500 W",
      url: "bestpreis-outlet/nk-4500",
      merchant: "Bestpreis-Outlet",
      price: 79.99,
      rating: 3.3,
      reviews: 41,
    },
    read("Nordkessel", "NK-4500", "basic"),
  );
  find(
    fryer,
    {
      origin: "ebay",
      rawTitle: "Kocharo KA-6200 Heißluftfritteuse, sehr guter Zustand",
      url: "ebay/ka-6200-privat",
      merchant: "eBay",
      price: 66.0,
      shipping: 6.99,
      secondHand: true,
      seller: { stars: null, positive: 99.6, ratings: 812, commercial: false },
    },
    read("Kocharo", "KA-6200", "high"),
  );
  find(
    fryer,
    {
      origin: "ebay",
      rawTitle: "Fritella FC-550 Airfryer gebraucht",
      url: "ebay/fc-550-privat",
      merchant: "eBay",
      price: 59.0,
      shipping: 5.49,
      secondHand: true,
      seller: { stars: null, positive: null, ratings: 2, commercial: false },
    },
    read("Fritella", "FC-550", "mid"),
  );
  find(fryer, {
    origin: "ebay",
    rawTitle: "Kocharo KA-6200 Airfryer generalüberholt",
    url: "ebay/ka-6200-haendler",
    merchant: "eBay",
    price: 109.0,
    secondHand: true,
  });
  find(fryer, {
    origin: "classifieds",
    rawTitle: "Kocharo Airfryer KA-6200, kaum benutzt",
    url: "anzeigen/ka-6200",
    merchant: "Kleinanzeigen",
    price: 60,
    negotiable: true,
    pickupOnly: true,
    secondHand: true,
    place: "04109 Leipzig - Mitte",
    postedOn: daysAgo(2).toISOString().slice(0, 10),
  });
  // Somebody who would like one as well.
  find(fryer, {
    origin: "classifieds",
    rawTitle: "Suche Kocharo Airfryer KA-6200",
    url: "anzeigen/suche-ka-6200",
    merchant: "Kleinanzeigen",
    price: 40,
    secondHand: true,
    place: "Halle",
    postedOn: daysAgo(1).toISOString().slice(0, 10),
  });
  find(fryer, {
    rawTitle: "Backpapier für Heißluftfritteuse, 100 Stück",
    url: "kuechenwelt/backpapier",
    merchant: "KüchenWelt",
    price: 7.99,
  });
  // Passes every rule. Only whoever reads the title knows better.
  find(
    fryer,
    {
      rawTitle: "Kocharo Grillrost KA-6200 Airfryer Edelstahl",
      url: "elektrofuchs/grillrost",
      merchant: "ElektroFuchs",
      price: 24.9,
    },
    {
      ...read("Kocharo", "KA-6200", "high"),
      fits: "no",
      reason: "Das ist nur der Grillrost, nicht das Gerät.",
    },
  );
  // The user's own doing: one offer, and one model whoever sells it.
  const unwanted = find(
    fryer,
    {
      rawTitle: "Fritella Duo FD-900 Heißluftfritteuse, zwei Kammern",
      url: "mediashop/fd-900",
      merchant: "MediaShop",
      price: 119.0,
    },
    read("Fritella", "FD-900", "mid"),
  );
  recordAnswer(
    tx,
    fryer.id,
    unwanted,
    { decision: "rejected", bundleCount: null, settled: null },
    daysAgo(1),
  );
  const brizzo = read("Brizzo", "BT-700", "mid");
  const compact = find(
    fryer,
    {
      rawTitle: "Brizzo BT-700 Heißluftfritteuse 7 l",
      url: "kuechenwelt/bt-700",
      merchant: "KüchenWelt",
      price: 84.0,
    },
    brizzo,
  );
  tx.insert(models)
    .values({
      productId: fryer.id,
      excluded: true,
      ...modelOf(fryerSpec, compact, brizzo)!,
    })
    .run();
  storeModelDetails(
    tx,
    fryer.id,
    modelOf(fryerSpec, listing(airchef), read("Kocharo", "KA-6200", "high"))!,
    {
      rating: 4.7,
      reviews: 2140,
      spread: [
        { stars: 5, count: 1712 },
        { stars: 4, count: 278 },
        { stars: 3, count: 75 },
        { stars: 2, count: 32 },
        { stars: 1, count: 43 },
      ],
      opinions: [
        {
          title: "Seit einem Jahr im Einsatz",
          text: "Pommes werden knusprig, der Korb ist schnell sauber. Das Kabel dürfte länger sein.",
          stars: 5,
          source: "KüchenWelt",
        },
        {
          title: "Gut, aber laut",
          text: "Macht, was sie soll. In einer offenen Küche hört man sie deutlich.",
          stars: 3,
          source: "ElektroFuchs",
        },
      ],
      videos: [
        {
          title: "KA-6200 im Alltag",
          url: "https://example.test/video/ka-6200",
          by: "Küchencheck",
        },
      ],
      reports: [
        {
          title: "Neun Heißluftfritteusen im Vergleich",
          url: "https://example.test/test/heissluftfritteusen",
          source: "Testmagazin",
          excerpt:
            "Die KA-6200 gart am gleichmäßigsten und lässt sich leicht reinigen.",
        },
      ],
      stores: [
        listing({
          origin: "stores",
          rawTitle: airchef.rawTitle,
          url: "haushaltsprofi/ka-6200",
          merchant: "Haushaltsprofi",
          price: 127.5,
          shipping: 0,
        }),
      ],
      digest: {
        verdict: "good",
        summary:
          "Käufer und Tests loben das gleichmäßige Ergebnis und die einfache Reinigung. Kritik gibt es an der Lautstärke.",
        pros: ["gart gleichmäßig", "leicht zu reinigen"],
        cons: ["recht laut", "kurzes Kabel"],
      },
    },
    daysAgo(1),
  );

  for (const [place, days, asked] of [
    ["Hannover", 0, null],
    ["Celle", 3, 45],
  ] as const) {
    find(bicycle, {
      origin: "classifieds",
      rawTitle: `Kinderfahrrad 16 Zoll, abzuholen in ${place}`,
      url: `anzeigen/kinderfahrrad-${place.toLowerCase()}`,
      merchant: "Kleinanzeigen",
      price: asked,
      secondHand: true,
      place,
      postedOn: daysAgo(days).toISOString().slice(0, 10),
    });
  }

  const outcomes = [...today].map(([product, sightings]): Outcome => {
    recordSightings(tx, product.id, sightings, daysAgo(0));
    const settled = settle(tx, loadStanding(tx, product), daysAgo(0));

    const having = (verdict: string) =>
      settled.offers.filter(({ decision }) => decision.verdict === verdict)
        .length;
    const tally = new RejectionTally();
    for (const { decision } of settled.offers) {
      if (decision.verdict === "rejected") tally.add(decision.reason);
    }
    return {
      product,
      seen: sightings.length,
      matched: having("match"),
      questions: settled.questions,
      decided: having("excluded"),
      rejected: having("rejected"),
      rejections: tally.entries(),
    };
  });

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

  // Three completed runs, so that a count has a denominator worth reading. Sony
  // was in none of them: a product the budget never reached must read as „noch
  // nicht gesucht“, never as one that was searched and found nothing.
  const reached = outcomes.filter(({ product }) => product !== sony);
  for (const days of [3, 2, 0]) recordRun(days === 0, daysAgo(days));

  function recordRun(isToday: boolean, at: Date): void {
    const sum = (of: (outcome: Outcome) => number) =>
      reached.reduce((total, outcome) => total + of(outcome), 0);
    // A question is asked once, not by every run.
    const questionsOf = ({ questions }: Outcome) => (isToday ? questions : 0);
    const searchesOf = ({ product }: Outcome) =>
      searchesPerRun(parseSpec(product.specJson));

    const { id: runId } = tx
      .insert(runs)
      .values({
        startedAt: at,
        finishedAt: at,
        outcome: "completed",
        searchesUsed: sum(searchesOf),
        offersSeen: sum(({ seen }) => seen),
        pricePointsCreated: sum(({ matched }) => matched),
        matchesRecorded: sum(({ matched }) => matched),
        reviewItemsCreated: sum(questionsOf),
        duplicatesSkipped: 0,
        alertsSent: isToday ? 1 : 0,
        budgetExhausted: false,
        unprocessedCount: 0,
      })
      .returning({ id: runs.id })
      .get();

    for (const outcome of reached) {
      const { product, seen, matched, decided, rejected } = outcome;
      tx.insert(runProductOutcomes)
        .values({
          runId,
          productId: product.id,
          finishedAt: at,
          searchesUsed: searchesOf(outcome),
          offersSeen: seen,
          offersRejected: rejected,
          offersDecided: decided,
          duplicatesSkipped: 0,
          pricePointsWritten: matched,
          reviewItemsCreated: questionsOf(outcome),
        })
        .run();
      for (const { rule, detail, count } of outcome.rejections) {
        tx.insert(runProductRejections)
          .values({
            runId,
            productId: product.id,
            reasonRule: rule,
            reasonDetail: detail,
            count,
          })
          .run();
      }
    }

    // With one failure on purpose: the branch that matters most is a run that
    // happened and went wrong.
    if (!isToday) return;
    tx.insert(runFailures)
      .values({
        runId,
        productId: shoes.id,
        productTitle: shoes.title,
        query: "Laufschuhe Herren 44",
        message:
          "SerpApi antwortete mit Status 429: You are exceeding the hourly throughput limit.",
      })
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
      "  Heißluftfritteuse      mehrere Modelle, neu und gebraucht, mit Tests und Aussortiertem",
      "  Kinderfahrrad          nur Anzeigen, mit und ohne Preis",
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
