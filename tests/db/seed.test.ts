import { count } from "drizzle-orm";
import type { SQLiteTable } from "drizzle-orm/sqlite-core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createProduct } from "@/db/mutations";
import {
  alerts,
  models,
  offers,
  pricePoints,
  products,
  reviewItems,
  runFailures,
  runs,
} from "@/db/schema";
import { SEED_SPECS, seed } from "@/db/seed";
import { settle } from "@/lib/pipeline/settle";
import { loadStanding } from "@/lib/pipeline/situation";
import { asMinorUnits, fromMinorUnits, toMinorUnits } from "@/lib/price/money";
import { comparisonValue, resolveOfferForSpec } from "@/lib/price/unit";
import { parseSpec, validateSpec, type ProductSpec } from "@/lib/spec";
import { guardSpec } from "@/lib/spec-guard";
import { loadAlertHistory } from "@/lib/view/alerts";
import { loadProductDetail } from "@/lib/view/detail";
import { loadProductSummaries } from "@/lib/view/product";
import { loadReviewQueue } from "@/lib/view/review";

import { createTempDatabase, type TempDatabase } from "./helpers";

let temp: TempDatabase;

beforeEach(() => {
  temp = createTempDatabase();
});
afterEach(() => temp.cleanup());

function specsById(): Map<number, ProductSpec> {
  return new Map(
    temp.db
      .select()
      .from(products)
      .all()
      .map((product) => [product.id, parseSpec(product.specJson)]),
  );
}

/** The product page, without a key for the assistant. */
function pageOf(title: string) {
  const found = temp.db
    .select()
    .from(products)
    .all()
    .find((product) => product.title.startsWith(title));
  if (found === undefined) throw new Error(`Kein Seed-Produkt „${title}“`);
  return loadProductDetail(temp.db, found.id, { env: {} })!;
}

/** Everything about the content that must not depend on when it was seeded. */
function census() {
  const rows = (table: SQLiteTable) =>
    temp.db.select({ rows: count() }).from(table).get()!.rows;

  return {
    products: rows(products),
    offers: rows(offers),
    models: rows(models),
    pricePoints: rows(pricePoints),
    alerts: rows(alerts),
    reviewItems: rows(reviewItems),
    runs: rows(runs),
    runFailures: rows(runFailures),
  };
}

const ownProduct = validateSpec({
  type: "concrete",
  title: "Mein eigener Monitor",
  category: "Monitor",
  quantity: 1,
  searchQueries: ["Monitor"],
  matchRules: { mustInclude: ["Monitor"], mustMatchBrand: false },
});

describe("what the seed may delete", () => {
  it("can be repeated and leaves the same content", () => {
    seed(temp.db);
    const first = census();
    seed(temp.db);

    expect(census()).toEqual(first);
    expect(first.products).toBe(SEED_SPECS.length);
  });

  it("refuses to wipe products that are not its own", () => {
    createProduct(temp.db, ownProduct);

    // Names them, because the decision is about exactly these.
    expect(() => seed(temp.db)).toThrow(/Mein eigener Monitor.*--force/s);
    expect(
      temp.db.select({ title: products.title }).from(products).all(),
    ).toEqual([{ title: "Mein eigener Monitor" }]);
  });

  it("refuses among its own products too", () => {
    seed(temp.db);
    createProduct(temp.db, ownProduct);
    const before = census();

    expect(() => seed(temp.db)).toThrow("Mein eigener Monitor");
    expect(census()).toEqual(before);
  });

  it("replaces everything when told to", () => {
    createProduct(temp.db, ownProduct);

    seed(temp.db, { force: true });

    expect(census().products).toBe(SEED_SPECS.length);
  });
});

describe("what the seed contains is what the app would have written", () => {
  beforeEach(() => seed(temp.db));

  it.each(SEED_SPECS.map((spec) => [spec.title, spec] as const))(
    "%s passes the rules for a new product",
    (_title, spec) => {
      expect(guardSpec(spec)).toEqual({ ok: true, spec });
    },
  );

  // The rules and the example data are written by different hands. This is what
  // holds them together: judged again, every offer, measurement and question
  // comes out as it stands.
  it("stands as the rules leave it", () => {
    const content = () =>
      [offers, pricePoints, reviewItems].map((table) =>
        temp.db.select().from(table).all(),
      );
    const before = content();
    expect(before.map((rows) => rows.length > 3)).toEqual([true, true, true]);

    for (const product of temp.db.select().from(products).all()) {
      settle(temp.db, loadStanding(temp.db, product));
    }

    expect(content()).toEqual(before);
  });

  it("records the comparison an alert was sent on", () => {
    const specs = specsById();
    const points = new Map(
      temp.db
        .select()
        .from(pricePoints)
        .all()
        .map((point) => [point.id, point]),
    );
    const complete = temp.db
      .select()
      .from(alerts)
      .all()
      .filter((alert) => alert.comparisonValue !== null);
    expect(complete.length).toBeGreaterThan(0);

    for (const alert of complete) {
      const spec = specs.get(alert.productId)!;
      const point = points.get(alert.pricePointId!)!;
      const resolution = resolveOfferForSpec(spec, {
        price: fromMinorUnits(asMinorUnits(point.price)),
        rawTitle: point.rawTitle ?? "",
      });
      if (resolution.verdict === "unknown") throw new Error("unreadable unit");

      expect(alert.comparisonValue).toBe(
        toMinorUnits(comparisonValue(resolution, alert.thresholdScope!)),
      );
      expect(alert.comparisonValue!).toBeLessThanOrEqual(
        alert.thresholdAmount!,
      );
      expect(alert.quantity).toBe(spec.quantity);
    }
  });
});

describe("every state a screen has a branch for", () => {
  beforeEach(() => seed(temp.db));

  it("reaches every reason for having no price", () => {
    const reasons = temp.db
      .select({ id: products.id })
      .from(products)
      .all()
      .map(
        ({ id }) =>
          loadProductDetail(temp.db, id, { env: {} })!.absence?.kind ??
          "priced",
      );

    expect([...new Set(reasons)].sort()).toEqual([
      "all-disregarded",
      "all-rejected",
      "awaiting-review",
      "never-searched",
      "no-offers",
      "only-ads",
      "priced",
    ]);
  });

  it("covers the product list: paused, reached, above target, no target", () => {
    const summaries = loadProductSummaries(temp.db);

    expect(summaries.some((entry) => entry.status === "paused")).toBe(true);
    expect(summaries.some((entry) => entry.target === null)).toBe(true);
    const gaps = summaries.flatMap((entry) => entry.gapToTarget ?? []);
    expect(gaps.some((gap) => gap <= 0)).toBe(true);
    expect(gaps.some((gap) => gap > 0)).toBe(true);
  });

  it("covers what can be bought: weighed, cheap, used, stale and sorted out", () => {
    const { market, details } = pageOf("Heißluftfritteuse");

    // The best one is not the cheapest one, or the page has nothing to explain.
    expect(market.recommended.map(({ label }) => label)).toEqual([
      "Empfehlung",
      "Am günstigsten",
      "Lieber neu",
      "Günstigste Anzeige",
    ]);
    expect(market.models.length).toBeGreaterThan(2);
    expect(
      market.models.some((model) => model.cheapestNew && model.cheapestUsed),
    ).toBe(true);
    expect(market.ads).toHaveLength(1);
    expect(market.excludedModels).toHaveLength(1);
    // The one is the user's own doing, the other a rule's.
    expect(
      [...new Set(market.sortedOut.map(({ remedy }) => remedy))].sort(),
    ).toEqual(["accept", "reset"]);
    expect(details.size).toBeGreaterThan(0);
  });

  it("covers the measurements: cheapest, dearer, unreadable, gone, withdrawn", () => {
    const { measurements } = pageOf("Winterreifen 205/55");

    // One run, so one moment for all of them.
    expect(measurements.latest.map(({ state }) => state)).toEqual([
      "counts",
      "counts",
      "unreadable",
      "unreadable",
    ]);
    expect(measurements.latest[0]!.figures).toContain("Bester Preis");
    expect(measurements.latest[1]!.figures).toEqual([]);

    const lowest = measurements.earlier.find(({ figures }) =>
      figures.includes("Tiefstpreis"),
    );
    expect(lowest?.merchant).toBe("PneuStore");
    expect(measurements.earlier.map(({ state }) => state)).toContain(
      "withdrawn",
    );
  });

  it("covers the review queue: is it the product, how many, which product", () => {
    const queue = loadReviewQueue(temp.db).products;

    expect(
      queue.flatMap(({ offerQuestions }) =>
        offerQuestions.map((entry) => entry.needsBundleCount),
      ),
    ).toEqual(expect.arrayContaining([true, false]));
    expect(
      queue
        .map(({ specQuestion }) => specQuestion.length)
        .filter((open) => open > 0),
    ).toEqual([2]);
  });

  it("covers the alarm screen: unrecorded, recorded, withdrawn since", () => {
    const entries = loadAlertHistory(temp.db, new Date()).flatMap(
      (group) => group.entries,
    );

    expect(entries).toHaveLength(3);
    expect(entries.filter((entry) => entry.withdrawn !== null)).toHaveLength(1);
    expect(
      entries.filter((entry) => !entry.withdrawn && !entry.reasonUnknown),
    ).toHaveLength(1);
    expect(entries.filter((entry) => entry.reasonUnknown)).toHaveLength(1);
  });

  it("covers the runs: interrupted, completed, completed with a failure", () => {
    expect(
      temp.db
        .select()
        .from(runs)
        .all()
        .map((run) => run.outcome)
        .sort(),
    ).toEqual(["completed", "completed", "completed", "interrupted"]);
    expect(census().runFailures).toBe(1);
  });
});
