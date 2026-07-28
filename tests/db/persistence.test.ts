import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  asMinorUnits,
  fromMinorUnits,
  toMinorUnits,
} from "../../src/lib/price/money";
import { parseSpec, serializeSpec, validateSpec } from "../../src/lib/spec";
import {
  hasAlertForPricePoint,
  selectActiveProducts,
  upsertMatch,
} from "../../src/db/queries";
import {
  alerts,
  matches,
  pricePoints,
  products,
  reviewItems,
} from "../../src/db/schema";
import { createTempDatabase, type TempDatabase } from "./helpers";

const winterTyres = validateSpec({
  type: "category",
  title: "Winterreifen 205/55 R16",
  category: "Winterreifen",
  requiredAttributes: { size: "205/55 R16", season: "winter" },
  brandAllowlist: ["Continental", "Michelin", "Goodyear"],
  quantity: 4,
  priceThreshold: { scope: "total", amount: 480 },
  searchQueries: ["Winterreifen 205/55 R16 Continental"],
  matchRules: { mustInclude: ["205/55", "R16"], mustMatchBrand: true },
});

let ctx: TempDatabase;

beforeEach(() => {
  ctx = createTempDatabase();
});

afterEach(() => {
  ctx.cleanup();
});

function insertProduct(overrides: Partial<typeof products.$inferInsert> = {}) {
  return ctx.db
    .insert(products)
    .values({
      title: winterTyres.title,
      type: winterTyres.type,
      specJson: serializeSpec(winterTyres),
      thresholdAmount: toMinorUnits(480),
      thresholdScope: "total",
      createdAt: new Date(),
      ...overrides,
    })
    .returning()
    .get();
}

describe("product storage", () => {
  it("reads back an equal specification", () => {
    const row = insertProduct();
    expect(parseSpec(row.specJson)).toEqual(winterTyres);
  });

  it("defaults status to active", () => {
    expect(insertProduct().status).toBe("active");
  });

  it("excludes paused products from active selection", () => {
    insertProduct({ title: "Aktiv" });
    insertProduct({ title: "Pausiert", status: "paused" });

    const active = selectActiveProducts(ctx.db);
    expect(active).toHaveLength(1);
    expect(active[0]?.title).toBe("Aktiv");
  });
});

describe("price history", () => {
  it("appends rather than overwriting on repeated measurement", () => {
    const product = insertProduct();
    const url = "https://example.test/offer/1";

    for (const [day, price] of [
      [1, 512.4],
      [2, 498.0],
    ] as const) {
      ctx.db
        .insert(pricePoints)
        .values({
          productId: product.id,
          timestamp: new Date(2026, 0, day),
          source: "ReifenDirekt",
          url,
          price: toMinorUnits(price),
          rawTitle: "4x Continental TS860 205/55 R16 91H",
          bundleCount: 4,
        })
        .run();
    }

    const rows = ctx.db
      .select()
      .from(pricePoints)
      .where(eq(pricePoints.productId, product.id))
      .all();

    expect(rows).toHaveLength(2);
    expect(rows.map((r) => fromMinorUnits(asMinorUnits(r.price)))).toEqual([
      512.4, 498.0,
    ]);
  });

  it("retains the published title exactly", () => {
    const product = insertProduct();
    const published = "4x Continental TS860 205/55 R16 91H  (Satz)";

    ctx.db
      .insert(pricePoints)
      .values({
        productId: product.id,
        timestamp: new Date(),
        price: toMinorUnits(498),
        rawTitle: published,
      })
      .run();

    const row = ctx.db.select().from(pricePoints).get();
    expect(row?.rawTitle).toBe(published);
  });
});

describe("match deduplication", () => {
  it("updates last-seen instead of creating a second row", () => {
    const product = insertProduct();
    const url = "https://example.test/offer/1";
    const first = new Date(2026, 0, 1);
    const later = new Date(2026, 0, 2);

    upsertMatch(ctx.db, {
      productId: product.id,
      url,
      source: "ReifenDirekt",
      lastSeen: first,
      decision: "accepted",
    });
    upsertMatch(ctx.db, {
      productId: product.id,
      url,
      source: "ReifenDirekt",
      lastSeen: later,
      decision: "accepted",
    });

    const rows = ctx.db.select().from(matches).all();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.lastSeen.getTime()).toBe(later.getTime());
  });

  it("keeps a rejected offer rejected when seen again", () => {
    const product = insertProduct();
    const url = "https://example.test/offer/nope";

    upsertMatch(ctx.db, {
      productId: product.id,
      url,
      source: "Shop",
      lastSeen: new Date(2026, 0, 1),
      decision: "rejected",
    });
    // A later run would naively pass "accepted" — the decision must not move.
    upsertMatch(ctx.db, {
      productId: product.id,
      url,
      source: "Shop",
      lastSeen: new Date(2026, 0, 2),
      decision: "accepted",
    });

    expect(ctx.db.select().from(matches).get()?.decision).toBe("rejected");
  });

  it("keeps the same url separate across products", () => {
    const a = insertProduct({ title: "A" });
    const b = insertProduct({ title: "B" });
    const url = "https://example.test/offer/shared";

    for (const product of [a, b]) {
      upsertMatch(ctx.db, {
        productId: product.id,
        url,
        source: null,
        lastSeen: new Date(),
        decision: "accepted",
      });
    }

    expect(ctx.db.select().from(matches).all()).toHaveLength(2);
  });
});

describe("review queue", () => {
  it("stores an item as open and hides it once resolved", () => {
    const product = insertProduct();

    ctx.db
      .insert(reviewItems)
      .values({
        productId: product.id,
        candidateJson: JSON.stringify({ title: "4x Continental TS860 91H" }),
        question: "Lastindex 91 statt 94 — passt das?",
        createdAt: new Date(),
      })
      .run();

    const open = () =>
      ctx.db
        .select()
        .from(reviewItems)
        .where(eq(reviewItems.status, "open"))
        .all();

    expect(open()).toHaveLength(1);
    expect(open()[0]?.question).toContain("Lastindex");

    ctx.db
      .update(reviewItems)
      .set({ status: "resolved" })
      .where(eq(reviewItems.productId, product.id))
      .run();

    expect(open()).toHaveLength(0);
  });
});

describe("alert history", () => {
  function insertPricePoint(productId: number) {
    return ctx.db
      .insert(pricePoints)
      .values({
        productId,
        timestamp: new Date(),
        price: toMinorUnits(472),
        rawTitle: "Continental TS860",
      })
      .returning()
      .get();
  }

  it("records a sent alert", () => {
    const product = insertProduct();
    const pricePoint = insertPricePoint(product.id);

    ctx.db
      .insert(alerts)
      .values({
        productId: product.id,
        pricePointId: pricePoint.id,
        sentAt: new Date(),
        channel: "ntfy",
      })
      .run();

    const row = ctx.db
      .select()
      .from(alerts)
      .where(
        and(
          eq(alerts.productId, product.id),
          eq(alerts.pricePointId, pricePoint.id),
        ),
      )
      .get();

    expect(row?.channel).toBe("ntfy");
  });

  it("answers the prior-alert question from storage alone", () => {
    const product = insertProduct();
    const pricePoint = insertPricePoint(product.id);

    expect(hasAlertForPricePoint(ctx.db, product.id, pricePoint.id)).toBe(
      false,
    );

    ctx.db
      .insert(alerts)
      .values({
        productId: product.id,
        pricePointId: pricePoint.id,
        sentAt: new Date(),
        channel: "ntfy",
      })
      .run();

    expect(hasAlertForPricePoint(ctx.db, product.id, pricePoint.id)).toBe(true);
  });
});

describe("monetary storage", () => {
  it("stores 498.00 € as the integer 49800 and reads it back exactly", () => {
    const product = insertProduct();

    ctx.db
      .insert(pricePoints)
      .values({
        productId: product.id,
        timestamp: new Date(),
        price: toMinorUnits(498.0),
        rawTitle: "4x Continental TS860",
      })
      .run();

    const raw = ctx.sqlite.prepare("SELECT price FROM price_points").get() as {
      price: number;
    };

    expect(raw.price).toBe(49800);
    expect(Number.isInteger(raw.price)).toBe(true);
    expect(fromMinorUnits(asMinorUnits(raw.price))).toBe(498.0);
  });

  it("stores a minor-unit amount without drift", () => {
    const product = insertProduct();

    ctx.db
      .insert(pricePoints)
      .values({
        productId: product.id,
        timestamp: new Date(),
        price: toMinorUnits(268.99),
        rawTitle: "Sony WH-1000XM5",
      })
      .run();

    const row = ctx.db.select().from(pricePoints).get();
    expect(fromMinorUnits(asMinorUnits(row!.price))).toBe(268.99);
  });

  it("writes no per-unit amount", () => {
    const product = insertProduct();

    ctx.db
      .insert(pricePoints)
      .values({
        productId: product.id,
        timestamp: new Date(),
        price: toMinorUnits(498),
        rawTitle: "4x Continental TS860",
        bundleCount: 4,
      })
      .run();

    const columns = ctx.sqlite
      .prepare("PRAGMA table_info(price_points)")
      .all()
      .map((c) => (c as { name: string }).name);

    // The bundle count is stored so history cannot be silently rewritten by a
    // later rule change; the derived per-unit price is not.
    expect(columns).toContain("bundle_count");
    expect(columns).not.toContain("per_unit_price");

    const row = ctx.db.select().from(pricePoints).get();
    expect(row?.price).toBe(49800);
  });
});
