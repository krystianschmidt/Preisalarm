import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createProduct } from "../../src/db/mutations";
import { selectActiveProducts } from "../../src/db/queries";
import { products } from "../../src/db/schema";
import { asMinorUnits, fromMinorUnits } from "../../src/lib/price/money";
import { parseSpec, validateSpec } from "../../src/lib/spec";
import { loadProductSummaries } from "../../src/lib/view/product";
import { createTempDatabase, type TempDatabase } from "./helpers";

const tyreSpec = validateSpec({
  type: "category",
  title: "Winterreifen 205/55 R16",
  category: "Winterreifen",
  requiredAttributes: { size: "205/55 R16", season: "winter" },
  brandAllowlist: ["Continental", "Michelin"],
  quantity: 4,
  condition: "new",
  priceThreshold: { scope: "total", amount: 480, currency: "EUR" },
  searchQueries: ["Winterreifen 205/55 R16 Continental"],
  matchRules: { mustInclude: ["205/55"], mustMatchBrand: true },
});

let ctx: TempDatabase;

beforeEach(() => {
  ctx = createTempDatabase();
});
afterEach(() => {
  ctx.cleanup();
});

function reload(id: number) {
  return ctx.db.select().from(products).where(eq(products.id, id)).get();
}

describe("creating a product", () => {
  it("stores it so the list can see it", () => {
    const result = createProduct(ctx.db, tyreSpec);

    expect(result.ok).toBe(true);
    expect(loadProductSummaries(ctx.db)).toHaveLength(1);
  });

  it("returns the id, so the caller can navigate to it", () => {
    const result = createProduct(ctx.db, tyreSpec);

    expect(result.productId).toBeGreaterThan(0);
  });

  it("starts active with alerting on", () => {
    // A product that arrived dormant would make the first run look broken;
    // both are one click to reverse on the detail screen.
    const { productId } = createProduct(ctx.db, tyreSpec);
    const row = reload(productId!);

    expect(row?.status).toBe("active");
    expect(row?.alertsEnabled).toBe(true);
  });

  it("is picked up by the worker", () => {
    createProduct(ctx.db, tyreSpec);

    expect(selectActiveProducts(ctx.db)).toHaveLength(1);
  });

  it("stores a specification the worker can read back", () => {
    const { productId } = createProduct(ctx.db, tyreSpec);

    const spec = parseSpec(reload(productId!)!.specJson);
    expect(spec.searchQueries).toEqual(tyreSpec.searchQueries);
    expect(spec.matchRules.mustInclude).toEqual(["205/55"]);
  });
});

describe("the threshold is lifted on creation", () => {
  it("writes the lifted columns, not only the specification", () => {
    // The threshold lives twice — in spec_json and in the columns the worker
    // and the list read. Writing only the specification would show a target
    // the interface reads and the worker cannot see, and since it never
    // worked there would be no "it used to be fine" moment to notice.
    const { productId } = createProduct(ctx.db, tyreSpec);
    const row = reload(productId!);

    expect(fromMinorUnits(asMinorUnits(row!.thresholdAmount!))).toBeCloseTo(
      480,
    );
    expect(row?.thresholdScope).toBe("total");
  });

  it("agrees with what the specification says", () => {
    const { productId } = createProduct(ctx.db, tyreSpec);
    const row = reload(productId!);
    const spec = parseSpec(row!.specJson);

    expect(fromMinorUnits(asMinorUnits(row!.thresholdAmount!))).toBeCloseTo(
      spec.priceThreshold!.amount,
    );
    expect(row?.thresholdScope).toBe(spec.priceThreshold!.scope);
  });

  it("carries the currency from the threshold", () => {
    const { productId } = createProduct(
      ctx.db,
      validateSpec({
        ...tyreSpec,
        priceThreshold: { scope: "total", amount: 480, currency: "CHF" },
      }),
    );

    expect(reload(productId!)?.currency).toBe("CHF");
  });
});

describe("a product without a threshold", () => {
  const noTarget = validateSpec({
    type: "concrete",
    title: "LEGO Technic 42158",
    category: "Spielzeug",
    quantity: 1,
    searchQueries: ["LEGO Technic 42158"],
  });

  it("is tracked", () => {
    const result = createProduct(ctx.db, noTarget);

    expect(result.ok).toBe(true);
    expect(selectActiveProducts(ctx.db)).toHaveLength(1);
  });

  it("leaves both representations empty, not one of them", () => {
    const { productId } = createProduct(ctx.db, noTarget);
    const row = reload(productId!);

    expect(row?.thresholdAmount).toBeNull();
    expect(row?.thresholdScope).toBeNull();
    expect(parseSpec(row!.specJson).priceThreshold).toBeUndefined();
  });
});

describe("what must not be created", () => {
  it("reports a failure rather than throwing", () => {
    // A Server Action that throws surfaces as a silent no-op.
    const result = createProduct(ctx.db, {
      title: "kaputt",
    } as unknown as typeof tyreSpec);

    expect(result.ok).toBe(false);
  });

  it("writes nothing when it fails", () => {
    createProduct(ctx.db, { title: "kaputt" } as unknown as typeof tyreSpec);

    expect(ctx.db.select().from(products).all()).toHaveLength(0);
  });

  it("names the offending field", () => {
    const result = createProduct(ctx.db, {
      ...tyreSpec,
      quantity: -1,
    } as unknown as typeof tyreSpec);

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.fieldPaths.join()).toContain("quantity");
  });
});
