import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  disregardPricePoint,
  excludeOffer,
  reinstatePricePoint,
  resetOffer,
} from "../../src/db/decisions";
import { selectAnswers } from "../../src/db/offers";
import { selectAllPricePoints, selectPriceHistory } from "../../src/db/queries";
import { loadProductDetail } from "../../src/lib/view/detail";
import { loadProductSummaries } from "../../src/lib/view/product";
import {
  alerts,
  matches,
  pricePoints,
  products,
  reviewItems,
} from "../../src/db/schema";
import { toMinorUnits } from "../../src/lib/price/money";
import { serializeSpec, validateSpec } from "../../src/lib/spec";
import { createTempDatabase, type TempDatabase } from "./helpers";

const spec = validateSpec({
  type: "concrete",
  title: "Sony WH-1000XM5",
  category: "Kopfhörer",
  priceThreshold: { scope: "total", amount: 279 },
  searchQueries: ["Sony WH-1000XM5"],
  matchRules: { mustInclude: ["WH-1000XM5"] },
});

let ctx: TempDatabase;

beforeEach(() => {
  ctx = createTempDatabase();
});
afterEach(() => {
  ctx.cleanup();
});

function insertProduct() {
  return ctx.db
    .insert(products)
    .values({
      title: spec.title,
      type: spec.type,
      specJson: serializeSpec(spec),
      createdAt: new Date(),
    })
    .returning()
    .get();
}

function insertPoint(
  productId: number,
  amount: number,
  daysAgo = 0,
  url: string | null = `https://example.test/${amount}`,
) {
  return ctx.db
    .insert(pricePoints)
    .values({
      productId,
      timestamp: new Date(Date.now() - daysAgo * 86_400_000),
      source: "Elektrowelt",
      url,
      price: toMinorUnits(amount),
      rawTitle: "Sony WH-1000XM5",
      bundleCount: 1,
    })
    .returning()
    .get();
}

function disregard(id: number, reason = "wrong-product") {
  ctx.db
    .update(pricePoints)
    .set({ disregardedAt: new Date(), disregardedReason: reason })
    .where(eq(pricePoints.id, id))
    .run();
}

describe("the two price-history reads", () => {
  it("counts an unmarked measurement, as every row written before the column existed", () => {
    const product = insertProduct();
    insertPoint(product.id, 299, 2);
    insertPoint(product.id, 279, 1);

    // The rule the migration depends on: no mark means it counts. Every row
    // that predates the column carries null and must behave exactly as before.
    expect(selectPriceHistory(ctx.db, product.id)).toHaveLength(2);
    expect(selectAllPricePoints(ctx.db, product.id)).toHaveLength(2);
  });

  it("differs by exactly the withdrawn measurements", () => {
    const product = insertProduct();
    insertPoint(product.id, 299, 3);
    const wrong = insertPoint(product.id, 39, 2);
    insertPoint(product.id, 279, 1);

    disregard(wrong.id);

    const counted = selectPriceHistory(ctx.db, product.id);
    const all = selectAllPricePoints(ctx.db, product.id);

    // What one excludes, the other must carry: the offer list has to keep
    // showing a withdrawn measurement, or the correction looks like a deletion
    // and the reversal becomes unreachable.
    expect(counted.map((p) => p.id)).not.toContain(wrong.id);
    expect(all.map((p) => p.id)).toContain(wrong.id);
    expect(all).toHaveLength(counted.length + 1);
  });

  it("keeps the withdrawn measurement's own record untouched", () => {
    const product = insertProduct();
    const point = insertPoint(product.id, 39);
    disregard(point.id, "implausible-price");

    const stored = selectAllPricePoints(ctx.db, product.id)[0]!;

    // Marked, never rewritten. What the merchant published stays what the
    // merchant published.
    expect(stored.price).toBe(point.price);
    expect(stored.rawTitle).toBe(point.rawTitle);
    expect(stored.source).toBe(point.source);
    expect(stored.timestamp).toEqual(point.timestamp);
    expect(stored.disregardedReason).toBe("implausible-price");
    expect(stored.disregardedAt).not.toBeNull();
  });

  it("orders by timestamp and then by id", () => {
    const product = insertProduct();
    // One run writes every measurement with the same `now`. Without the
    // secondary key, "the newest point" is whatever SQLite returns last —
    // and the alert decision reads exactly that.
    const stamp = new Date("2026-08-01T06:00:00Z");
    const ids = [199, 189, 179].map(
      (amount) =>
        ctx.db
          .insert(pricePoints)
          .values({
            productId: product.id,
            timestamp: stamp,
            source: "Elektrowelt",
            url: `https://example.test/same/${amount}`,
            price: toMinorUnits(amount),
            bundleCount: 1,
          })
          .returning()
          .get().id,
    );

    expect(selectPriceHistory(ctx.db, product.id).map((p) => p.id)).toEqual(
      ids,
    );
  });

  it("leaves another product's history alone", () => {
    const mine = insertProduct();
    const other = insertProduct();
    const point = insertPoint(mine.id, 299);
    insertPoint(other.id, 299);

    disregard(point.id);

    expect(selectPriceHistory(ctx.db, mine.id)).toHaveLength(0);
    expect(selectPriceHistory(ctx.db, other.id)).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// The mutation
// ---------------------------------------------------------------------------

describe("withdrawing a measurement", () => {
  it("marks it with its reason in one write", () => {
    const product = insertProduct();
    const point = insertPoint(product.id, 39);

    expect(
      disregardPricePoint(ctx.db, product.id, point.id, "implausible-price"),
    ).toEqual({ ok: true });

    const stored = selectAllPricePoints(ctx.db, product.id)[0]!;
    expect(stored.disregardedAt).not.toBeNull();
    expect(stored.disregardedReason).toBe("implausible-price");
  });

  it("refuses a measurement belonging to another product", () => {
    const mine = insertProduct();
    const other = insertProduct();
    const point = insertPoint(other.id, 299);

    const result = disregardPricePoint(
      ctx.db,
      mine.id,
      point.id,
      "wrong-product",
    );

    // A result, never a throw: a server action that throws surfaces as a
    // silent no-op, and here the user's whole reason for acting is that the
    // number on screen is wrong.
    expect(result.ok).toBe(false);
    expect(selectAllPricePoints(ctx.db, other.id)[0]!.disregardedAt).toBeNull();
  });

  it("reverses cleanly, clearing both columns", () => {
    const product = insertProduct();
    const point = insertPoint(product.id, 239);

    disregardPricePoint(ctx.db, product.id, point.id, "wrong-quantity");
    expect(reinstatePricePoint(ctx.db, product.id, point.id)).toEqual({
      ok: true,
    });

    const stored = selectAllPricePoints(ctx.db, product.id)[0]!;
    expect(stored.disregardedAt).toBeNull();
    // A reason left behind on a measurement that counts would describe a state
    // that no longer exists.
    expect(stored.disregardedReason).toBeNull();
    expect(selectPriceHistory(ctx.db, product.id)).toHaveLength(1);
  });

  it("writes no standing rejection", () => {
    const product = insertProduct();
    const point = insertPoint(product.id, 39);

    disregardPricePoint(ctx.db, product.id, point.id, "wrong-product");

    // "This reading was wrong" and "never show me this offer again" are claims
    // of very different size. Making the second on the user's behalf would
    // hide offers with no visible trace — and a later run must stay free to
    // measure the same offer again.
    expect(ctx.db.select().from(matches).all()).toHaveLength(0);
  });

  it("touches nothing else the product owns", () => {
    const product = insertProduct();
    const point = insertPoint(product.id, 39);
    const specBefore = product.specJson;

    ctx.db
      .insert(reviewItems)
      .values({
        productId: product.id,
        candidateJson: "{}",
        question: "Passt das?",
        createdAt: new Date(),
      })
      .run();
    ctx.db
      .insert(alerts)
      .values({
        productId: product.id,
        pricePointId: point.id,
        sentAt: new Date(),
        channel: "ntfy",
      })
      .run();

    disregardPricePoint(ctx.db, product.id, point.id, "other");

    // The alert survives — which is the entire reason this marks instead of
    // deleting, since the reference cascades.
    expect(ctx.db.select().from(alerts).all()).toHaveLength(1);
    expect(ctx.db.select().from(reviewItems).all()).toHaveLength(1);
    expect(
      ctx.db.select().from(products).where(eq(products.id, product.id)).get()
        ?.specJson,
    ).toBe(specBefore);
  });
});

describe("excluding the offer behind a measurement", () => {
  const USED = "https://example.test/gebraucht";

  const counting = (productId: number) =>
    selectPriceHistory(ctx.db, productId).map(({ price }) => price / 100);

  it("withdraws every reading of it, and stands", () => {
    const product = insertProduct();
    insertPoint(product.id, 159, 2, USED);
    const today = insertPoint(product.id, 155, 1, USED);
    insertPoint(product.id, 269, 1);

    expect(
      excludeOffer(ctx.db, product.id, { pricePointId: today.id }),
    ).toEqual({ ok: true });

    expect(counting(product.id)).toEqual([269]);
    expect(selectAnswers(ctx.db, product.id).get(USED)?.decision).toBe(
      "rejected",
    );
  });

  it("finds the readings Google filed under another product", () => {
    const product = insertProduct();
    const filedUnder = (catalogue: number) =>
      "https://www.google.de/search?q=Sony" +
      `&prds=catalogid:${catalogue},headlineOfferDocid:7,pvt:hg`;
    insertPoint(product.id, 159, 2, filedUnder(1));
    const today = insertPoint(product.id, 155, 1, filedUnder(2));

    excludeOffer(ctx.db, product.id, { pricePointId: today.id });
    expect(counting(product.id)).toEqual([]);

    resetOffer(ctx.db, product.id, { pricePointId: today.id });
    expect(counting(product.id)).toEqual([159, 155]);
  });

  it("takes back exactly what it withdrew", () => {
    const product = insertProduct();
    const misread = insertPoint(product.id, 16, 3, USED);
    insertPoint(product.id, 159, 2, USED);
    const today = insertPoint(product.id, 155, 1, USED);
    disregardPricePoint(ctx.db, product.id, misread.id, "implausible-price");

    excludeOffer(ctx.db, product.id, { pricePointId: today.id });
    expect(counting(product.id)).toEqual([]);

    // From any of its readings, not only the one it was excluded by.
    expect(
      resetOffer(ctx.db, product.id, { pricePointId: misread.id }),
    ).toEqual({ ok: true });

    // The one that was wrong before is wrong still, for the reason given then.
    expect(counting(product.id)).toEqual([159, 155]);
    expect(selectAllPricePoints(ctx.db, product.id)[0]).toMatchObject({
      id: misread.id,
      disregardedReason: "implausible-price",
    });
    expect(selectAnswers(ctx.db, product.id).size).toBe(0);
  });

  it("recognises one without an address by shop and title", () => {
    const product = insertProduct();
    const point = insertPoint(product.id, 155, 1, null);
    insertPoint(product.id, 149, 0, null);

    excludeOffer(ctx.db, product.id, { pricePointId: point.id });
    expect(counting(product.id)).toEqual([]);
  });

  it("stays with the product it was said about", () => {
    const mine = insertProduct();
    const other = insertProduct();
    const point = insertPoint(mine.id, 155, 1, USED);
    const same = insertPoint(other.id, 155, 1, USED);

    expect(excludeOffer(ctx.db, mine.id, { pricePointId: same.id }).ok).toBe(
      false,
    );
    excludeOffer(ctx.db, mine.id, { pricePointId: point.id });

    expect(counting(mine.id)).toEqual([]);
    expect(counting(other.id)).toEqual([155]);
    expect(selectAnswers(ctx.db, other.id).size).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Every derived figure moves together
// ---------------------------------------------------------------------------

describe("what a withdrawal moves", () => {
  it("moves every figure on the detail screen at once", () => {
    const product = insertProduct();
    insertPoint(product.id, 299, 3);
    insertPoint(product.id, 289, 2);
    const wrong = insertPoint(product.id, 39, 1);

    const before = loadProductDetail(ctx.db, product.id)!;
    const figure = (v: typeof before, label: string) =>
      v.keyFigures.find((f) => f.label === label);

    // The wrong reading is currently the best price and the lowest price, and
    // it is on the chart.
    expect(figure(before, "Bester Preis")?.kind === "price").toBe(true);
    expect(before.chart.points).toHaveLength(3);
    expect(before.measurements.latest).toHaveLength(1);

    disregardPricePoint(ctx.db, product.id, wrong.id, "implausible-price");
    const after = loadProductDetail(ctx.db, product.id)!;

    // One assertion block, on purpose: a surface that kept counting while its
    // neighbour did not is the silent failure this change exists to prevent.
    expect(after.chart.points).toHaveLength(2);
    expect(after.summary.currentComparisonValue).toBe(289);
    expect(after.summary.sparkline).not.toBe(before.summary.sparkline);
    expect(figure(after, "Händler")?.kind === "text").toBe(true);

    // The measurement stays listed, with what reverses it.
    expect(after.measurements.latest).toMatchObject([
      { state: "counts", figures: ["Bester Preis", "Tiefstpreis"] },
      {
        pricePointId: wrong.id,
        state: "withdrawn",
        disregarded: { reason: "Preis nicht plausibel" },
      },
    ]);
  });

  it("does not let a withdrawn point prop up the history test", () => {
    const product = insertProduct();
    insertPoint(product.id, 299, 2);
    const wrong = insertPoint(product.id, 39, 1);

    expect(loadProductDetail(ctx.db, product.id)!.chart.tooFewPoints).toBe(
      false,
    );

    disregardPricePoint(ctx.db, product.id, wrong.id, "implausible-price");

    // Excluding a point while still counting it toward "enough history" would
    // claim a trend the chart does not draw.
    expect(loadProductDetail(ctx.db, product.id)!.chart.tooFewPoints).toBe(
      true,
    );
  });

  it("names the state a user produced rather than blaming the search", () => {
    const product = insertProduct();
    const only = insertPoint(product.id, 39, 1);

    disregardPricePoint(ctx.db, product.id, only.id, "wrong-product");

    // It was searched, offers came back, they matched and were measured. None
    // of "never searched", "nothing found" or "nothing matched" is true.
    expect(loadProductDetail(ctx.db, product.id)!.absence).toEqual({
      kind: "all-disregarded",
      withdrawn: 1,
    });
  });

  it("moves the list row too", () => {
    const product = insertProduct();
    const only = insertPoint(product.id, 39, 1);

    expect(loadProductSummaries(ctx.db)[0]!.price).not.toBeNull();

    disregardPricePoint(ctx.db, product.id, only.id, "wrong-product");

    const row = loadProductSummaries(ctx.db)[0]!;
    expect(row.price).toBeNull();
    expect(row.sparkline).toBeNull();
  });

  it("is not reversed for a measurement a rule has turned away since", () => {
    const product = insertProduct();
    const point = insertPoint(product.id, 279, 1);
    disregardPricePoint(ctx.db, product.id, point.id, "other");
    excludeOffer(ctx.db, product.id, { pricePointId: point.id });

    // The user's own mark is lifted. What they said about the offer stands.
    expect(reinstatePricePoint(ctx.db, product.id, point.id).ok).toBe(true);
    expect(selectPriceHistory(ctx.db, product.id)).toEqual([]);

    // And the mark a rule has set is not theirs to lift.
    expect(reinstatePricePoint(ctx.db, product.id, point.id).ok).toBe(false);
  });

  it("restores every figure on reversal", () => {
    const product = insertProduct();
    insertPoint(product.id, 299, 2);
    const point = insertPoint(product.id, 279, 1);

    const before = loadProductDetail(ctx.db, product.id)!;
    disregardPricePoint(ctx.db, product.id, point.id, "other");
    reinstatePricePoint(ctx.db, product.id, point.id);
    const after = loadProductDetail(ctx.db, product.id)!;

    // Not just the mark — the state the product would have been in had the
    // judgement never been made.
    expect(after.chart.points).toEqual(before.chart.points);
    expect(after.summary.currentComparisonValue).toBe(
      before.summary.currentComparisonValue,
    );
    expect(after.summary.sparkline).toBe(before.summary.sparkline);
    expect(after.absence).toBeNull();
    expect(after.measurements).toEqual(before.measurements);
  });
});
