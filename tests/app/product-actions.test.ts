import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const boundary = vi.hoisted(() => ({ db: null as unknown }));

vi.mock(import("@/db/index"), async (importOriginal) => ({
  ...(await importOriginal()),
  getDb: () => boundary.db as never,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/onboarding-state", () => ({
  markOnboardingComplete: () => Promise.resolve(),
}));

import {
  markBoughtAction,
  saveSpecAction,
  saveThresholdAction,
} from "../../app/produkte/actions";
import { createFromFormAction } from "../../app/produkte/neu/actions";
import { createProduct } from "../../src/db/mutations";
import { products } from "../../src/db/schema";
import { parseSpec, validateSpec } from "../../src/lib/spec";
import { loadSpecCopy, loadSpecEdit } from "../../src/lib/view/spec-form";
import { createTempDatabase, type TempDatabase } from "../db/helpers";

const spec = validateSpec({
  type: "category",
  title: "Externe SSD",
  category: "Festplatten",
  requiredAttributes: { condition: "new" },
  optionalAttributes: { farbe: "schwarz" },
  brandAllowlist: ["Samsung", "SanDisk"],
  quantity: 2,
  priceThreshold: { scope: "per_unit", amount: 89.9 },
  searchQueries: ["Samsung T7 1,5 TB", "SanDisk Extreme 1,5 TB"],
  matchRules: { mustInclude: ["1,5 TB", "USB-C"], mustMatchBrand: true },
});

let ctx: TempDatabase;
let productId: number;

beforeEach(() => {
  ctx = createTempDatabase();
  boundary.db = ctx.db;

  const created = createProduct(ctx.db, spec);
  if (!created.ok) throw new Error(created.message);
  productId = created.productId;
});
afterEach(() => {
  ctx.cleanup();
});

function stored() {
  const row = ctx.db
    .select()
    .from(products)
    .where(eq(products.id, productId))
    .get();
  return { row: row!, spec: parseSpec(row!.specJson) };
}

describe("saving a price target", () => {
  it.each([
    ["480,50", 480.5],
    ["480.50", 480.5],
    ["1.299,00", 1299],
  ])("stores „%s“ as %d", async (amount, expected) => {
    const result = await saveThresholdAction(productId, {
      amount,
      scope: "total",
    });

    expect(result).toEqual({ ok: true });
    expect(stored().spec.priceThreshold).toEqual({
      scope: "total",
      amount: expected,
      currency: "EUR",
    });
  });

  it.each(["", "480abc", "0", "-5"])(
    "refuses „%s“ and leaves the stored target alone",
    async (amount) => {
      const result = await saveThresholdAction(productId, {
        amount,
        scope: "total",
      });

      expect(result.ok).toBe(false);
      expect(stored().spec).toEqual(spec);
    },
  );
});

describe("noting a purchase", () => {
  it.each([
    [{ price: "159,80", from: " MediaMarkt " }, 15980, "MediaMarkt"],
    [{ price: "", from: "" }, null, null],
  ])("keeps %j as it was meant", async (typed, price, from) => {
    expect(await markBoughtAction(productId, typed)).toEqual({ ok: true });
    expect(stored().row).toMatchObject({
      status: "done",
      boughtPrice: price,
      boughtFrom: from,
    });
  });

  it("says which field it cannot read, and ends nothing", async () => {
    const result = await markBoughtAction(productId, {
      price: "etwa 160",
      from: "MediaMarkt",
    });
    expect(result).toMatchObject({ ok: false, fieldPaths: ["price"] });
    expect(stored().row.status).toBe("active");
  });
});

describe("starting from a copy", () => {
  it("fills in the form like the product, under a title of its own", () => {
    const copy = loadSpecCopy(ctx.db, productId)!;

    expect(copy.title).toBe(`${spec.title} (Kopie)`);
    expect({ ...copy, title: spec.title }).toEqual(
      loadSpecEdit(ctx.db, productId)!.initial,
    );
  });

  it("creates a product that owes nothing to the first", async () => {
    const copy = { ...loadSpecCopy(ctx.db, productId)!, title: "Das zweite" };

    expect(await createFromFormAction(copy)).toMatchObject({ ok: true });
    expect(ctx.db.select().from(products).all()).toMatchObject([
      { id: productId, title: spec.title },
      { title: "Das zweite", status: "active", boughtAt: null },
    ]);
  });

  it("is empty for a product that is gone", () => {
    expect(loadSpecCopy(ctx.db, 99)).toBeNull();
  });
});

describe("saving the product", () => {
  /** What the browser sends for a form nobody touched. */
  const untouched = () => loadSpecEdit(ctx.db, productId)!.initial;

  it("changes nothing when nothing was changed", async () => {
    expect(await saveSpecAction(productId, untouched())).toEqual({ ok: true });
    expect(stored().spec).toEqual(spec);
  });

  it("keeps the type, whatever arrives", async () => {
    // It selects which of the fields mean anything, so changing it would make
    // the price history the answer to a different question.
    await saveSpecAction(productId, { ...untouched(), type: "concrete" });

    expect(stored().spec.type).toBe("category");
    expect(stored().row.type).toBe("category");
  });

  it("refuses what cannot be read and says where", async () => {
    const result = await saveSpecAction(productId, {
      ...untouched(),
      quantity: "4 Stück",
    });

    expect(result).toMatchObject({ ok: false, fieldPaths: ["quantity"] });
    expect(stored().spec).toEqual(spec);
  });

  it("refuses what can be read and makes no sense", async () => {
    const result = await saveSpecAction(productId, {
      ...untouched(),
      mustExclude: "USB-C",
    });

    expect(result.ok).toBe(false);
    expect(stored().spec).toEqual(spec);
  });
});
