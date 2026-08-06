import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { selectAllPricePoints, selectPriceHistory } from "../../src/db/queries";
import { pricePoints, products } from "../../src/db/schema";
import { toMinorUnits } from "../../src/lib/price/money";
import { serializeSpec, validateSpec } from "../../src/lib/spec";
import { createTempDatabase, type TempDatabase } from "./helpers";

const spec = validateSpec({
  type: "concrete",
  title: "Sony WH-1000XM5",
  category: "Kopfhörer",
  priceThreshold: { scope: "total", amount: 279 },
  searchQueries: ["Sony WH-1000XM5"],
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

function insertPoint(productId: number, amount: number, daysAgo = 0) {
  return ctx.db
    .insert(pricePoints)
    .values({
      productId,
      timestamp: new Date(Date.now() - daysAgo * 86_400_000),
      source: "Elektrowelt",
      url: `https://example.test/${amount}`,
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
