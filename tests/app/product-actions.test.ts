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
  type SpecInput,
} from "../../app/produkte/actions";
import { createProduct } from "../../src/db/mutations";
import { products } from "../../src/db/schema";
import { parseSpec, validateSpec } from "../../src/lib/spec";
import { loadProductDetail } from "../../src/lib/view/detail";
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

describe("saving the specification", () => {
  /** What the browser sends for a form nobody touched. */
  function untouchedForm(): SpecInput {
    const form = loadProductDetail(ctx.db, productId)!.specEdit;
    return {
      title: form.title,
      category: form.category,
      requiredAttributes: form.requiredAttributes,
      optionalAttributes: form.optionalAttributes,
      brandAllowlist: form.brandAllowlist,
      quantity: form.quantity,
      condition: form.condition,
      searchQueries: form.searchQueries,
      mustInclude: form.mustInclude,
      ...(form.mustMatchBrand ? { mustMatchBrand: "1" } : {}),
    };
  }

  it("changes nothing when nothing was changed", async () => {
    // „1,5 TB“ was split at its comma, into two tokens and two searches.
    expect(await saveSpecAction(productId, untouchedForm())).toEqual({
      ok: true,
    });
    expect(stored().spec).toEqual(spec);
  });

  it("accepts brands separated by commas or lines", async () => {
    await saveSpecAction(productId, {
      ...untouchedForm(),
      brandAllowlist: "Samsung, SanDisk\nCrucial,",
    });

    expect(stored().spec.brandAllowlist).toEqual([
      "Samsung",
      "SanDisk",
      "Crucial",
    ]);
  });

  it.each([
    ["quantity", { quantity: "2.5" }],
    ["quantity", { quantity: "4 Stück" }],
    ["quantity", { quantity: "" }],
    ["condition", { condition: "neuwertig" }],
    ["requiredAttributes", { requiredAttributes: "size" }],
  ])("refuses an unreadable %s and says so", async (field, change) => {
    const result = await saveSpecAction(productId, {
      ...untouchedForm(),
      ...change,
    });

    expect(result).toMatchObject({ ok: false, fieldPaths: [field] });
    expect(stored().spec).toEqual(spec);
  });
});
