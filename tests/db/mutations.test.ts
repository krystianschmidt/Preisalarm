import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { selectOpenJob } from "../../src/db/jobs";
import {
  deleteProduct,
  markBought,
  requestLook,
  requestSearch,
  setAlertWishes,
  setStatus,
  updateThreshold,
} from "../../src/db/mutations";
import {
  alerts,
  matches,
  pricePoints,
  products,
  reviewItems,
  runProductOutcomes,
  runProductRejections,
  runs,
} from "../../src/db/schema";
import {
  asMinorUnits,
  fromMinorUnits,
  toMinorUnits,
} from "../../src/lib/price/money";
import { parseSpec, serializeSpec, validateSpec } from "../../src/lib/spec";
import { aPage, aReading, euroOffer, find } from "../helpers/finds";
import { createTempDatabase, type TempDatabase } from "./helpers";

const tyreSpec = validateSpec({
  type: "category",
  title: "Winterreifen 205/55 R16",
  category: "Winterreifen",
  requiredAttributes: { size: "205/55 R16", season: "winter" },
  optionalAttributes: { load_index: "91" },
  brandAllowlist: ["Continental", "Michelin", "Goodyear"],
  quantity: 4,
  condition: "new",
  priceThreshold: { scope: "total", amount: 480 },
  searchQueries: [
    "Winterreifen 205/55 R16 Continental",
    "Winterreifen 205/55 R16 Michelin",
  ],
  matchRules: { mustInclude: ["205/55", "R16"], mustMatchBrand: true },
});

let ctx: TempDatabase;

beforeEach(() => {
  ctx = createTempDatabase();
});
afterEach(() => {
  ctx.cleanup();
});

function insertProduct(overrides = {}) {
  return ctx.db
    .insert(products)
    .values({
      title: tyreSpec.title,
      type: tyreSpec.type,
      specJson: serializeSpec(tyreSpec),
      thresholdAmount: toMinorUnits(480),
      thresholdScope: "total",
      createdAt: new Date(),
      ...overrides,
    })
    .returning()
    .get();
}

function reload(id: number) {
  return ctx.db.select().from(products).where(eq(products.id, id)).get();
}

// ---------------------------------------------------------------------------

describe("pausing and resuming", () => {
  it("pauses without discarding history or matches", () => {
    const product = insertProduct();
    ctx.db
      .insert(pricePoints)
      .values({
        productId: product.id,
        timestamp: new Date(),
        price: toMinorUnits(512.4),
        rawTitle: "4x Continental TS860",
        bundleCount: 4,
      })
      .run();
    ctx.db
      .insert(matches)
      .values({
        productId: product.id,
        offerKey: "https://example.test/1",
        lastSeen: new Date(),
        decision: "accepted",
      })
      .run();

    expect(setStatus(ctx.db, product.id, "paused")).toEqual({ ok: true });

    expect(reload(product.id)?.status).toBe("paused");
    expect(ctx.db.select().from(pricePoints).all()).toHaveLength(1);
    expect(ctx.db.select().from(matches).all()).toHaveLength(1);
  });

  it("resumes a paused product", () => {
    const product = insertProduct({ status: "paused" });

    expect(setStatus(ctx.db, product.id, "active")).toEqual({ ok: true });
    expect(reload(product.id)?.status).toBe("active");
  });

  it("affects one product only", () => {
    const a = insertProduct({ title: "A" });
    const b = insertProduct({ title: "B" });

    setStatus(ctx.db, a.id, "paused");

    expect(reload(a.id)?.status).toBe("paused");
    expect(reload(b.id)?.status).toBe("active");
  });

  it("reports a missing product instead of silently succeeding", () => {
    const result = setStatus(ctx.db, 9999, "paused");
    expect(result.ok).toBe(false);
  });
});

describe("a purchase", () => {
  const now = new Date("2027-01-05T10:00:00Z");

  it("ends the watch and keeps what was paid", () => {
    const product = insertProduct();

    expect(
      markBought(
        ctx.db,
        product.id,
        { price: 459.5, from: "ReifenDirekt" },
        now,
      ),
    ).toEqual({ ok: true });

    expect(reload(product.id)).toMatchObject({
      status: "done",
      boughtAt: now,
      boughtPrice: toMinorUnits(459.5),
      boughtFrom: "ReifenDirekt",
    });
    // And nothing is searched any more, not on request either.
    expect(requestSearch(ctx.db, product.id)).toMatchObject({ ok: false });
  });

  it("need not say what was paid, and where", () => {
    const product = insertProduct();
    markBought(ctx.db, product.id, { price: null, from: null }, now);

    expect(reload(product.id)).toMatchObject({
      status: "done",
      boughtPrice: null,
      boughtFrom: null,
    });
  });

  it("is forgotten once the product is watched again", () => {
    const product = insertProduct();
    markBought(ctx.db, product.id, { price: 459.5, from: "ReifenDirekt" }, now);
    setStatus(ctx.db, product.id, "active");

    expect(reload(product.id)).toEqual(product);
  });

  it("reports a missing product", () => {
    expect(markBought(ctx.db, 9999, { price: null, from: null })).toMatchObject(
      { ok: false },
    );
  });
});

describe("what a product reports", () => {
  it("is the target and nothing else until somebody wants more", () => {
    expect(insertProduct()).toMatchObject({
      alertsEnabled: true,
      alertMode: "once",
      alertOnLow: false,
      alertOnFall: null,
    });
  });

  it("switches off without pausing tracking", () => {
    const product = insertProduct();

    expect(
      setAlertWishes(ctx.db, product.id, { alertsEnabled: false }),
    ).toEqual({ ok: true });

    const row = reload(product.id);
    expect(row?.alertsEnabled).toBe(false);
    expect(row?.status).toBe("active");
  });

  it("changes in one respect and keeps the others", () => {
    const product = insertProduct();
    setAlertWishes(ctx.db, product.id, { alertMode: "every-new" });
    setAlertWishes(ctx.db, product.id, { alertOnFall: 20 });

    expect(reload(product.id)).toMatchObject({
      alertMode: "every-new",
      alertOnFall: 20,
      alertOnLow: false,
    });
  });

  it("is independent of status", () => {
    const product = insertProduct();

    setStatus(ctx.db, product.id, "paused");

    // Pausing must not silently clear the flag — suppression is a rule applied
    // at alert time, not a stored side effect.
    expect(reload(product.id)?.alertsEnabled).toBe(true);
  });
});

describe("threshold editing", () => {
  it("updates both the specification and the lifted column", () => {
    const product = insertProduct();

    const result = updateThreshold(ctx.db, product.id, {
      scope: "total",
      amount: 450,
      currency: "EUR",
    });
    expect(result).toEqual({ ok: true });

    const row = reload(product.id);
    expect(parseSpec(row!.specJson).priceThreshold?.amount).toBe(450);
    expect(fromMinorUnits(asMinorUnits(row!.thresholdAmount!))).toBe(450);
  });

  it("updates the scope in both representations without rescaling the amount", () => {
    const product = insertProduct();

    updateThreshold(ctx.db, product.id, {
      scope: "per_unit",
      amount: 480,
      currency: "EUR",
    });

    const row = reload(product.id);
    expect(parseSpec(row!.specJson).priceThreshold?.scope).toBe("per_unit");
    expect(row!.thresholdScope).toBe("per_unit");
    // The number itself must not be quietly divided by the quantity.
    expect(fromMinorUnits(asMinorUnits(row!.thresholdAmount!))).toBe(480);
  });

  it("keeps the currency the product is tracked in", () => {
    // The form sends a number. Written as euros, a product tracked in francs
    // would have turned every one of its offers away from then on.
    const product = insertProduct({ currency: "CHF" });

    updateThreshold(ctx.db, product.id, { scope: "total", amount: 450 });

    const row = reload(product.id);
    expect(row?.currency).toBe("CHF");
    expect(parseSpec(row!.specJson).priceThreshold?.currency).toBe("CHF");
  });

  it("removes the threshold from both representations", () => {
    const product = insertProduct();

    expect(updateThreshold(ctx.db, product.id, null)).toEqual({ ok: true });

    const row = reload(product.id);
    expect(parseSpec(row!.specJson).priceThreshold).toBeUndefined();
    expect(row!.thresholdAmount).toBeNull();
    expect(row!.thresholdScope).toBeNull();
  });

  it("preserves every other field of the specification", () => {
    const product = insertProduct();

    updateThreshold(ctx.db, product.id, {
      scope: "total",
      amount: 450,
      currency: "EUR",
    });

    const stored = parseSpec(reload(product.id)!.specJson);

    expect(stored.searchQueries).toEqual(tyreSpec.searchQueries);
    expect(stored.matchRules).toEqual(tyreSpec.matchRules);
    expect(stored.requiredAttributes).toEqual(tyreSpec.requiredAttributes);
    expect(stored.optionalAttributes).toEqual(tyreSpec.optionalAttributes);
    expect(stored.brandAllowlist).toEqual(tyreSpec.brandAllowlist);
    expect(stored.quantity).toBe(4);
    expect(stored.condition).toBe("new");
  });

  it("writes nothing when the amendment is invalid", () => {
    const product = insertProduct();
    const before = reload(product.id);

    const result = updateThreshold(ctx.db, product.id, {
      scope: "total",
      amount: -5,
      currency: "EUR",
    });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.fieldPaths.join(",")).toContain("amount");

    const after = reload(product.id);
    expect(after?.specJson).toBe(before?.specJson);
    expect(after?.thresholdAmount).toBe(before?.thresholdAmount);
  });

  it("rejects a zero amount", () => {
    const product = insertProduct();
    expect(
      updateThreshold(ctx.db, product.id, {
        scope: "total",
        amount: 0,
        currency: "EUR",
      }).ok,
    ).toBe(false);
  });

  it("leaves a written specification readable", () => {
    const product = insertProduct();

    updateThreshold(ctx.db, product.id, {
      scope: "per_unit",
      amount: 120,
      currency: "EUR",
    });

    expect(() => parseSpec(reload(product.id)!.specJson)).not.toThrow();
  });

  it("reports a missing product", () => {
    expect(
      updateThreshold(ctx.db, 9999, {
        scope: "total",
        amount: 1,
        currency: "EUR",
      }).ok,
    ).toBe(false);
  });
});

describe("asking for a look at the pages", () => {
  const unsure = aReading({ fits: "unsure", reason: "Zustand offen." });
  const offer = euroOffer("4x Continental Winterreifen 205/55 R16 91H", 470, {
    pageToken: "eins",
  });
  const requested = (productId: number) =>
    selectOpenJob(ctx.db, { kind: "look", productId });

  it("is a request while there is one to open", () => {
    const { id } = insertProduct();
    find(ctx.db, id, [[offer, unsure]]);

    expect(requestLook(ctx.db, id)).toEqual({ ok: true });
    expect(requested(id)).toMatchObject({ startedAt: null });
  });

  it("is refused where all have been opened, or there is none", () => {
    const { id } = insertProduct();
    find(ctx.db, id, [
      [{ ...offer, page: aPage() }, unsure],
      [euroOffer("4x Michelin Winterreifen 205/55 R16 91H", 480), unsure],
    ]);

    expect(requestLook(ctx.db, id)).toMatchObject({ ok: false });
    expect(requestLook(ctx.db, 4711)).toMatchObject({ ok: false });
    expect(requested(id)).toBeNull();
  });
});

describe("deletion", () => {
  function seedDependents(productId: number) {
    const point = ctx.db
      .insert(pricePoints)
      .values({
        productId,
        timestamp: new Date(),
        price: toMinorUnits(512.4),
        rawTitle: "4x Continental TS860",
        bundleCount: 4,
      })
      .returning()
      .get();

    ctx.db
      .insert(matches)
      .values({
        productId,
        offerKey: "https://example.test/offer",
        lastSeen: new Date(),
        decision: "accepted",
      })
      .run();

    // Answered, not just open: the decision and its reason are the records
    // added later, and a cascade that dropped only open items would leave
    // decisions behind pointing at a product that no longer exists.
    ctx.db
      .insert(reviewItems)
      .values({
        productId,
        candidateJson: "{}",
        question: "Passt das?",
        reasonRule: "uncheckable-attribute",
        reasonDetail: JSON.stringify({
          attribute: "load_index",
          required: "91",
        }),
        status: "resolved",
        decision: "confirmed",
        decidedAt: new Date(),
        // The reference a confirmation leaves behind. Without it the cascade
        // test never touches this foreign key, and would pass while deleting
        // a confirmed product failed in reality.
        pricePointId: point.id,
        learnedToken: "205/55",
        createdAt: new Date(),
      })
      .run();

    ctx.db
      .insert(alerts)
      .values({
        productId,
        pricePointId: point.id,
        sentAt: new Date(),
        channel: "ntfy",
      })
      .run();

    // A run's record of this product. Unlike `run_failures`, which keeps a
    // copied title so a failure outlives the product, these rows are read only
    // in the product's own context and go with it.
    const run = ctx.db
      .insert(runs)
      .values({ startedAt: new Date(), outcome: "completed" })
      .returning()
      .all()[0]!;

    ctx.db
      .insert(runProductOutcomes)
      .values({
        runId: run.id,
        productId,
        finishedAt: new Date(),
        searchesUsed: 2,
        offersSeen: 9,
        offersRejected: 9,
        offersDecided: 0,
        duplicatesSkipped: 0,
        pricePointsWritten: 0,
        reviewItemsCreated: 0,
      })
      .run();

    ctx.db
      .insert(runProductRejections)
      .values({
        runId: run.id,
        productId,
        reasonRule: "brand",
        reasonDetail: "",
        count: 9,
      })
      .run();
  }

  it("removes the product with every kind of dependent record", () => {
    const product = insertProduct();
    seedDependents(product.id);

    // The schema declares cascading deletes and the connection enables
    // foreign_keys — but until now nothing has ever deleted a parent row.
    expect(deleteProduct(ctx.db, product.id)).toEqual({ ok: true });

    expect(ctx.db.select().from(products).all()).toHaveLength(0);
    expect(ctx.db.select().from(pricePoints).all()).toHaveLength(0);
    expect(ctx.db.select().from(matches).all()).toHaveLength(0);
    expect(ctx.db.select().from(reviewItems).all()).toHaveLength(0);
    expect(ctx.db.select().from(alerts).all()).toHaveLength(0);
    expect(ctx.db.select().from(runProductOutcomes).all()).toHaveLength(0);
    expect(ctx.db.select().from(runProductRejections).all()).toHaveLength(0);

    // The run itself is not a dependent of the product and must survive: it
    // happened, and deleting one of the products it touched does not unhappen
    // it. Only what the run recorded *about this product* goes.
    expect(ctx.db.select().from(runs).all()).toHaveLength(1);
  });

  it("removes a run's product records when the run is deleted", () => {
    const product = insertProduct();
    seedDependents(product.id);

    const run = ctx.db.select().from(runs).all()[0]!;
    ctx.db.delete(runs).where(eq(runs.id, run.id)).run();

    expect(ctx.db.select().from(runProductOutcomes).all()).toHaveLength(0);
    expect(ctx.db.select().from(runProductRejections).all()).toHaveLength(0);
    // The product is untouched — the record of one run is not its history.
    expect(ctx.db.select().from(products).all()).toHaveLength(1);
    expect(ctx.db.select().from(pricePoints).all()).toHaveLength(1);
  });

  it("leaves other products and their history intact", () => {
    const doomed = insertProduct({ title: "Weg" });
    const keeper = insertProduct({ title: "Bleibt" });
    seedDependents(doomed.id);
    seedDependents(keeper.id);

    deleteProduct(ctx.db, doomed.id);

    expect(ctx.db.select().from(products).all()).toHaveLength(1);
    expect(reload(keeper.id)?.title).toBe("Bleibt");
    expect(ctx.db.select().from(pricePoints).all()).toHaveLength(1);
    expect(ctx.db.select().from(alerts).all()).toHaveLength(1);
  });

  it("reports a missing product", () => {
    expect(deleteProduct(ctx.db, 9999).ok).toBe(false);
  });
});
