import { count } from "drizzle-orm";
import type { SQLiteTable } from "drizzle-orm/sqlite-core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createProduct } from "@/db/mutations";
import {
  alerts,
  pricePoints,
  products,
  reviewItems,
  runFailures,
  runs,
} from "@/db/schema";
import { SEED_SPECS, seed } from "@/db/seed";
import { classifyOffer } from "@/lib/match/filter";
import { parseUncertainReason } from "@/lib/match/reason";
import { asMinorUnits, fromMinorUnits, toMinorUnits } from "@/lib/price/money";
import { comparisonValue, resolveOfferForSpec } from "@/lib/price/unit";
import { parseCandidate } from "@/lib/review/candidate";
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

function idOf(title: string): number {
  const found = temp.db
    .select()
    .from(products)
    .all()
    .find((product) => product.title.startsWith(title));
  if (found === undefined) throw new Error(`Kein Seed-Produkt „${title}“`);
  return found.id;
}

/** An offer as the filter sees it, from what was stored about one. */
function offerOf(stored: {
  title: string | null;
  price: number | null;
  currency: string | null;
}) {
  return {
    rawTitle: stored.title ?? "",
    price: stored.price,
    currency: stored.currency,
    secondHand: false,
    monthlyRate: false,
  };
}

/** Everything about the content that must not depend on when it was seeded. */
function census() {
  const rows = (table: SQLiteTable) =>
    temp.db.select({ rows: count() }).from(table).get()!.rows;

  return {
    products: rows(products),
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

  it("records only measurements the filter accepts, with the count it reads", () => {
    const specs = specsById();
    const measured = temp.db
      .select()
      .from(pricePoints)
      .all()
      .filter((point) => point.bundleCount !== null);
    expect(measured.length).toBeGreaterThan(20);

    for (const point of measured) {
      const spec = specs.get(point.productId)!;
      const offer = offerOf({
        title: point.rawTitle,
        price: fromMinorUnits(asMinorUnits(point.price)),
        currency: point.currency,
      });
      const resolution = resolveOfferForSpec(spec, offer);

      expect
        .soft(resolution, offer.rawTitle)
        .toMatchObject({ bundleCount: point.bundleCount });
      // Implausible is what the withdrawn vacuum cleaner is there for, and the
      // band must still let it through — or nobody could have measured it.
      expect
        .soft(
          classifyOffer(spec, offer, resolution, "EUR").verdict,
          offer.rawTitle,
        )
        .toBe("accept");
    }
  });

  it("asks only what the filter would ask about the same offer", () => {
    const specs = specsById();
    const items = temp.db.select().from(reviewItems).all();
    expect(items.length).toBeGreaterThan(0);

    for (const item of items) {
      const spec = specs.get(item.productId)!;
      const candidate = parseCandidate(item.candidateJson)!;
      const offer = offerOf(candidate);
      const resolution = resolveOfferForSpec(spec, offer);

      expect
        .soft(classifyOffer(spec, offer, resolution, "EUR"), offer.rawTitle)
        .toEqual({
          verdict: "uncertain",
          reason: parseUncertainReason(item.reasonRule, item.reasonDetail),
        });
      expect
        .soft(
          resolution.verdict === "unknown" ? null : resolution.bundleCount,
          offer.rawTitle,
        )
        .toBe(candidate.bundleCount);
    }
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
      const point = points.get(alert.pricePointId)!;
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
        ({ id }) => loadProductDetail(temp.db, id)!.absence?.kind ?? "priced",
      );

    expect([...new Set(reasons)].sort()).toEqual([
      "all-disregarded",
      "all-rejected",
      "awaiting-review",
      "never-searched",
      "no-offers",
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

  it("covers the offer list: cheaper, dearer, unreadable, gone, withdrawn", () => {
    const { offers } = loadProductDetail(temp.db, idOf("Winterreifen 205/55"))!;

    // One run, so one moment for all of them.
    expect(offers.current.map((offer) => offer.matchState)).toEqual([
      "verified",
      "verified",
      "needs-review",
      "needs-review",
    ]);
    expect(offers.current[0]!.figures).toContain("Bester Preis");
    expect(offers.current[1]!.figures).toEqual([]);

    const lowest = offers.earlier.find((offer) =>
      offer.figures.includes("Tiefstpreis"),
    );
    expect(lowest?.merchant).toBe("PneuStore");
    expect(
      offers.earlier.some((offer) => offer.matchState === "disregarded"),
    ).toBe(true);
  });

  it("covers the review queue: is it the product, how many, which product", () => {
    const queue = loadReviewQueue(temp.db);

    expect(queue.offerQuestions.map((entry) => entry.needsBundleCount)).toEqual(
      expect.arrayContaining([true, false]),
    );
    expect(queue.specQuestions).toHaveLength(1);
    expect(queue.specQuestions[0]!.offers).toHaveLength(2);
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
