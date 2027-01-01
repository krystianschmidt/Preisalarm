import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const boundary = vi.hoisted(() => ({ db: null as unknown }));

vi.mock(import("@/db/index"), async (importOriginal) => ({
  ...(await importOriginal()),
  getDb: () => boundary.db as never,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

import {
  saveSpecAction,
  saveThresholdAction,
} from "../../app/produkte/actions";
import { createProduct } from "../../src/db/mutations";
import { products } from "../../src/db/schema";
import { parseSpec, validateSpec } from "../../src/lib/spec";
import { loadSpecEdit } from "../../src/lib/view/spec-form";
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
