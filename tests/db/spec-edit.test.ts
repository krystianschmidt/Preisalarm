import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  excludeOffer,
  readmitOffer,
  reopenReviewItem,
  resolveReviewItem,
  updateSpec,
  updateThreshold,
} from "../../src/db/mutations";
import { recordAnswer } from "../../src/db/queries";
import {
  matches,
  pricePoints,
  products,
  reviewItems,
} from "../../src/db/schema";
import { toMinorUnits } from "../../src/lib/price/money";
import {
  runPipelineForProduct,
  type PipelineDeps,
  type SearchFn,
} from "../../src/lib/pipeline/run";
import type { RawOffer } from "../../src/lib/search/serpapi";
import { parseSpec, serializeSpec, validateSpec } from "../../src/lib/spec";
import { createTempDatabase, type TempDatabase } from "./helpers";

/**
 * The product the review queue cannot otherwise settle: no required
 * attributes, no brand constraint, no tokens — so nothing discriminates and
 * every candidate comes back `not-discriminating`.
 */
const vagueSpec = validateSpec({
  type: "category",
  title: "Winterreifen",
  category: "Winterreifen",
  quantity: 4,
  condition: "new",
  priceThreshold: { scope: "total", amount: 480 },
  searchQueries: ["Winterreifen 205/55 R16"],
});

const offer: RawOffer = {
  title: "Pirelli Sottozero 3 205/55 R16 91H Winterreifen 4er Satz",
  rawTitle: "Pirelli Sottozero 3 205/55 R16 91H Winterreifen 4er Satz",
  price: 412,
  currency: "EUR",
  merchant: "ReifenDirekt",
  url: "https://example.test/offer/pirelli",
  thumbnail: null,
  secondHand: false,
  monthlyRate: false,
};

const noDelivery = {
  env: { NTFY_TOPIC: "test-topic", NTFY_SERVER: "https://ntfy.test" },
  fetch: (async () => {
    throw new Error("kein Versand im Test");
  }) as unknown as typeof fetch,
};

function deps(search: SearchFn): PipelineDeps {
  return { search, ...noDelivery };
}

let ctx: TempDatabase;

beforeEach(() => {
  ctx = createTempDatabase();
});
afterEach(() => {
  ctx.cleanup();
});

function insertProduct(spec = vagueSpec) {
  return ctx.db
    .insert(products)
    .values({
      title: spec.title,
      type: spec.type,
      specJson: serializeSpec(spec),
      thresholdAmount: spec.priceThreshold
        ? toMinorUnits(spec.priceThreshold.amount)
        : null,
      thresholdScope: spec.priceThreshold?.scope ?? null,
      createdAt: new Date(),
    })
    .returning()
    .get();
}

function storedSpec(productId: number) {
  return parseSpec(
    ctx.db.select().from(products).where(eq(products.id, productId)).get()!
      .specJson,
  );
}

const rows = {
  matches: () => ctx.db.select().from(matches).all(),
  reviews: () => ctx.db.select().from(reviewItems).all(),
  pricePoints: () => ctx.db.select().from(pricePoints).all(),
};

// ---------------------------------------------------------------------------
// The failure this whole mechanism exists to prevent
// ---------------------------------------------------------------------------

describe("a sharpened specification reaches offers already decided", () => {
  it("stops measuring an offer the new specification rejects", async () => {
    // 1. Vague specification: the offer cannot be judged, so it is asked about.
    const product = insertProduct();
    await runPipelineForProduct(
      ctx.db,
      product,
      deps(async () => [offer]),
    );

    const asked = rows.reviews();
    expect(asked).toHaveLength(1);
    expect(asked[0]?.reasonRule).toBe("not-discriminating");

    // 2. The user confirms it, which records an accepted match.
    resolveReviewItem(ctx.db, asked[0]!.id, { decision: "confirmed" });
    expect(rows.matches()[0]?.decision).toBe("accepted");
    const measuredBefore = rows.pricePoints().length;

    // 3. The specification is sharpened so the offer no longer qualifies.
    const sharpened = updateSpec(ctx.db, product.id, {
      brandAllowlist: ["Continental", "Michelin"],
      matchRules: { mustInclude: ["205/55"], mustMatchBrand: true },
    });
    expect(sharpened.ok).toBe(true);

    // 4. Seen again, it must be classified under the new specification.
    const after = ctx.db
      .select()
      .from(products)
      .where(eq(products.id, product.id))
      .get()!;
    await runPipelineForProduct(
      ctx.db,
      after,
      deps(async () => [offer]),
    );

    expect(rows.pricePoints()).toHaveLength(measuredBefore);
    // A filter rejection persists nothing — the offer is simply re-rejected on
    // every run. What must be gone is the accepted row that outranked it.
    expect(rows.matches()).toHaveLength(0);
  });

  it("admits an offer again after the answer that excluded it is withdrawn by an edit", async () => {
    // The loosening direction, and the one that actually persists: a filter
    // rejection writes no row, but a user's "not my product" does — and it is
    // consulted before the filter, so it would hide the offer forever.
    const product = insertProduct();
    await runPipelineForProduct(
      ctx.db,
      product,
      deps(async () => [offer]),
    );

    const asked = rows.reviews();
    expect(asked).toHaveLength(1);
    resolveReviewItem(ctx.db, asked[0]!.id, { decision: "rejected" });
    expect(rows.matches()[0]?.decision).toBe("rejected");

    // The user now defines the product properly, and this offer does qualify.
    updateSpec(ctx.db, product.id, {
      requiredAttributes: { size: "205/55 R16", season: "winter" },
    });

    const after = ctx.db
      .select()
      .from(products)
      .where(eq(products.id, product.id))
      .get()!;
    await runPipelineForProduct(
      ctx.db,
      after,
      deps(async () => [offer]),
    );

    // Without invalidation this offer would appear on no screen at all — the
    // same silence as nothing being on sale.
    expect(rows.pricePoints()).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// What invalidation must not touch
// ---------------------------------------------------------------------------

describe("invalidation is decided by what changed", () => {
  it("keeps decisions when only the title changes", () => {
    const product = insertProduct();
    recordAnswer(ctx.db, {
      productId: product.id,
      source: "ReifenDirekt",
      url: offer.url!,
      lastSeen: new Date(),
      decision: "accepted",
      bundleCount: null,
    });

    updateSpec(ctx.db, product.id, { title: "Winterreifen (neu benannt)" });

    expect(rows.matches()).toHaveLength(1);
    expect(storedSpec(product.id).title).toBe("Winterreifen (neu benannt)");
  });

  it("keeps decisions when only the price target changes", () => {
    // A changed target says nothing about whether an offer is the product.
    const product = insertProduct();
    recordAnswer(ctx.db, {
      productId: product.id,
      source: "ReifenDirekt",
      url: offer.url!,
      lastSeen: new Date(),
      decision: "accepted",
      bundleCount: null,
    });

    updateThreshold(ctx.db, product.id, {
      scope: "total",
      amount: 399,
      currency: "EUR",
    });

    expect(rows.matches()).toHaveLength(1);
    expect(storedSpec(product.id).priceThreshold?.amount).toBe(399);
  });

  it("keeps decisions when only the search queries change", () => {
    // Queries decide what is found, not how a found offer is judged.
    const product = insertProduct();
    recordAnswer(ctx.db, {
      productId: product.id,
      source: "ReifenDirekt",
      url: offer.url!,
      lastSeen: new Date(),
      decision: "accepted",
      bundleCount: null,
    });

    updateSpec(ctx.db, product.id, {
      searchQueries: ["Winterreifen 205/55 R16 Continental"],
    });

    expect(rows.matches()).toHaveLength(1);
  });

  it("keeps an excluded offer out until the user lets it back in", async () => {
    // Lifted by an edit, the exclusion was still shown on the offer's row
    // while the next run measured it and announced its price again.
    const { id } = insertProduct(
      validateSpec({
        ...vagueSpec,
        requiredAttributes: { size: "205/55 R16" },
      }),
    );
    const run = () =>
      runPipelineForProduct(
        ctx.db,
        ctx.db.select().from(products).where(eq(products.id, id)).get()!,
        deps(async () => [offer]),
      );

    await run();
    const [measured] = rows.pricePoints();
    excludeOffer(ctx.db, id, measured!.id);

    expect(updateSpec(ctx.db, id, { condition: "any" }).ok).toBe(true);
    expect((await run()).pricePointsCreated).toBe(0);

    // Let back in, it is an ordinary acceptance and goes with the others.
    readmitOffer(ctx.db, id, measured!.id);
    updateSpec(ctx.db, id, { condition: "new" });
    expect(rows.matches()).toHaveLength(0);
    expect((await run()).pricePointsCreated).toBe(1);
  });

  it("discards decisions when a required attribute is added", () => {
    const product = insertProduct();
    recordAnswer(ctx.db, {
      productId: product.id,
      source: "ReifenDirekt",
      url: offer.url!,
      lastSeen: new Date(),
      decision: "accepted",
      bundleCount: null,
    });

    updateSpec(ctx.db, product.id, {
      requiredAttributes: { size: "205/55 R16" },
    });

    expect(rows.matches()).toHaveLength(0);
  });

  it("discards decisions when the condition changes", () => {
    const product = insertProduct();
    recordAnswer(ctx.db, {
      productId: product.id,
      source: "ReifenDirekt",
      url: offer.url!,
      lastSeen: new Date(),
      decision: "rejected",
      bundleCount: null,
    });

    updateSpec(ctx.db, product.id, { condition: "any" });

    expect(rows.matches()).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// The question the edit answers, and the ones it does not
// ---------------------------------------------------------------------------

describe("the specification question", () => {
  it("closes as spec-amended when the amendment discriminates", async () => {
    const product = insertProduct();
    await runPipelineForProduct(
      ctx.db,
      product,
      deps(async () => [offer]),
    );
    expect(rows.reviews()[0]?.status).toBe("open");

    updateSpec(ctx.db, product.id, {
      requiredAttributes: { size: "205/55 R16" },
    });

    const item = rows.reviews()[0]!;
    expect(item.status).toBe("resolved");
    // Not a verdict on the offer: it was never judged, it was unjudgeable.
    expect(item.decision).toBe("spec-amended");
    expect(item.decidedAt).not.toBeNull();
  });

  it("is not reopened by an undo, which would take back nothing", async () => {
    // The amendment stays, so the question would claim that a specification
    // names no requirement while it does — and no later run would close it.
    const product = insertProduct();
    await runPipelineForProduct(
      ctx.db,
      product,
      deps(async () => [offer]),
    );
    updateSpec(ctx.db, product.id, {
      requiredAttributes: { size: "205/55 R16" },
    });

    const result = reopenReviewItem(ctx.db, rows.reviews()[0]!.id);

    expect(result).toMatchObject({
      ok: false,
      message: expect.stringContaining("Produkt"),
    });
    expect(rows.reviews()[0]?.status).toBe("resolved");
  });

  it("stays open when the amendment does not discriminate", async () => {
    const product = insertProduct();
    await runPipelineForProduct(
      ctx.db,
      product,
      deps(async () => [offer]),
    );

    // Quantity is a field the filter reads, so this invalidates decisions —
    // and still leaves the specification exactly as undecidable as before.
    updateSpec(ctx.db, product.id, { quantity: 2 });

    expect(rows.reviews()[0]?.status).toBe("open");
    expect(rows.reviews()[0]?.decision).toBeNull();
  });

  it("leaves a question about an individual offer alone", () => {
    // An edit does not answer "is the unit of this offer per item or per set".
    const product = insertProduct();
    ctx.db
      .insert(reviewItems)
      .values({
        productId: product.id,
        candidateJson: JSON.stringify({ title: "x", price: 1 }),
        question: "Gilt der Preis pro Stück?",
        reasonRule: "unresolved-unit",
        status: "open",
        createdAt: new Date(),
      })
      .run();

    updateSpec(ctx.db, product.id, {
      requiredAttributes: { size: "205/55 R16" },
    });

    expect(rows.reviews()[0]?.status).toBe("open");
  });
});

// ---------------------------------------------------------------------------
// What an edit must never cost
// ---------------------------------------------------------------------------

describe("an edit does not destroy what the queue taught", () => {
  it("keeps learned mustInclude tokens through an invalidating edit", () => {
    const learned = validateSpec({
      ...vagueSpec,
      matchRules: { mustInclude: ["205/55", "R16"], mustMatchBrand: false },
    });
    const product = insertProduct(learned);

    updateSpec(ctx.db, product.id, { condition: "any" });

    // Invisible if lost: a learned rule shows up only as offers that stop
    // appearing, so nothing would report it.
    expect(storedSpec(product.id).matchRules.mustInclude).toEqual([
      "205/55",
      "R16",
    ]);
  });
});

describe("a refused edit changes nothing at all", () => {
  it("refuses an uncheckable required attribute and names the key", () => {
    const product = insertProduct();
    recordAnswer(ctx.db, {
      productId: product.id,
      source: "ReifenDirekt",
      url: offer.url!,
      lastSeen: new Date(),
      decision: "accepted",
      bundleCount: null,
    });

    const result = updateSpec(ctx.db, product.id, {
      requiredAttributes: { farbe: "schwarz" },
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toContain("farbe");
    expect(result.fieldPaths).toContain("requiredAttributes.farbe");

    // Specification, lifted columns and decisions all untouched.
    expect(storedSpec(product.id).requiredAttributes).toEqual({});
    expect(rows.matches()).toHaveLength(1);
  });

  it("refuses an invalid value without discarding decisions", () => {
    const product = insertProduct();
    recordAnswer(ctx.db, {
      productId: product.id,
      source: "ReifenDirekt",
      url: offer.url!,
      lastSeen: new Date(),
      decision: "accepted",
      bundleCount: null,
    });

    const result = updateSpec(ctx.db, product.id, { quantity: 0 });

    expect(result.ok).toBe(false);
    expect(storedSpec(product.id).quantity).toBe(4);
    expect(rows.matches()).toHaveLength(1);
  });

  it("reports a missing product rather than throwing", () => {
    expect(updateSpec(ctx.db, 9999, { condition: "any" }).ok).toBe(false);
  });
});

describe("the lifted columns stay in step", () => {
  it("after an edit that does not touch the threshold", () => {
    const product = insertProduct();

    updateSpec(ctx.db, product.id, {
      requiredAttributes: { size: "205/55 R16" },
    });

    const row = ctx.db
      .select()
      .from(products)
      .where(eq(products.id, product.id))
      .get()!;

    expect(row.thresholdAmount).toBe(toMinorUnits(480));
    expect(row.thresholdScope).toBe("total");
    expect(parseSpec(row.specJson).priceThreshold?.amount).toBe(480);
  });

  it("after the threshold is removed through the general path", () => {
    const product = insertProduct();

    updateSpec(ctx.db, product.id, { priceThreshold: null });

    const row = ctx.db
      .select()
      .from(products)
      .where(eq(products.id, product.id))
      .get()!;

    expect(row.thresholdAmount).toBeNull();
    expect(row.thresholdScope).toBeNull();
    expect(parseSpec(row.specJson).priceThreshold).toBeUndefined();
  });

  it("carries a renamed title onto the product row", () => {
    // The list and the detail header read `products.title`, not the spec.
    const product = insertProduct();

    updateSpec(ctx.db, product.id, { title: "Winterreifen 205/55 R16" });

    const row = ctx.db
      .select()
      .from(products)
      .where(eq(products.id, product.id))
      .get()!;

    expect(row.title).toBe("Winterreifen 205/55 R16");
  });
});
