import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { disregardPricePoint } from "../../src/db/decisions";
import { updateThreshold } from "../../src/db/mutations";
import { alerts, pricePoints, products } from "../../src/db/schema";
import { toMinorUnits } from "../../src/lib/price/money";
import { serializeSpec, validateSpec } from "../../src/lib/spec";
import { groupFor, loadAlertHistory } from "../../src/lib/view/alerts";
import { createTempDatabase, type TempDatabase } from "../db/helpers";

const spec = validateSpec({
  type: "concrete",
  title: "Sony WH-1000XM5",
  category: "Kopfhörer",
  quantity: 1,
  priceThreshold: { scope: "total", amount: 279, currency: "EUR" },
  searchQueries: ["Sony WH-1000XM5"],
});

const NOW = new Date("2026-07-30T12:00:00");
const DAY = 24 * 60 * 60 * 1000;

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
      thresholdAmount: toMinorUnits(279),
      thresholdScope: "total",
      createdAt: new Date(),
    })
    .returning()
    .get();
}

function insertAlert(
  productId: number,
  options: {
    sentAt?: Date;
    price?: number;
    threshold?: number | null;
    comparison?: number | null;
    quantity?: number | null;
    scope?: "total" | "per_unit";
    url?: string | null;
  } = {},
) {
  const point = ctx.db
    .insert(pricePoints)
    .values({
      productId,
      timestamp: options.sentAt ?? NOW,
      source: "MediaShop",
      url:
        options.url === undefined ? "https://example.test/sony" : options.url,
      price: toMinorUnits(options.price ?? 268.99),
      rawTitle: "Sony WH-1000XM5 schwarz",
      bundleCount: 1,
    })
    .returning()
    .get();

  return ctx.db
    .insert(alerts)
    .values({
      productId,
      pricePointId: point.id,
      sentAt: options.sentAt ?? NOW,
      channel: "ntfy",
      thresholdAmount:
        options.threshold === null
          ? null
          : toMinorUnits(options.threshold ?? 279),
      thresholdScope:
        options.threshold === null ? null : (options.scope ?? "total"),
      comparisonValue:
        options.comparison === null
          ? null
          : toMinorUnits(options.comparison ?? 268.99),
      quantity: options.quantity === null ? null : (options.quantity ?? 1),
    })
    .returning()
    .get();
}

// ---------------------------------------------------------------------------

describe("what an entry shows", () => {
  it("carries the product, the triggering price and when it was sent", () => {
    const product = insertProduct();
    insertAlert(product.id);

    const entry = loadAlertHistory(ctx.db, NOW)[0]!.entries[0]!;

    expect(entry.productTitle).toBe("Sony WH-1000XM5");
    expect(entry.productId).toBe(product.id);
    expect(entry.triggeringPrice?.formatted).toContain("268,99");
    expect(entry.sentAt).not.toBe("");
  });

  it("shows the threshold that fired and the difference to it", () => {
    const product = insertProduct();
    insertAlert(product.id);

    const entry = loadAlertHistory(ctx.db, NOW)[0]!.entries[0]!;

    expect(entry.threshold?.formatted).toContain("279");
    // Signed, so how far under the target is visible at a glance.
    expect(entry.delta).toMatch(/^-/);
    expect(entry.reasonUnknown).toBe(false);
  });

  it("stays, and says so, when its measurement was withdrawn later", () => {
    const product = insertProduct();
    const alert = insertAlert(product.id);
    const entry = () => loadAlertHistory(ctx.db, NOW)[0]!.entries[0]!;
    const before = entry();

    disregardPricePoint(
      ctx.db,
      product.id,
      alert.pricePointId!,
      "wrong-product",
    );

    // The notification went out. What it said is not touched by what was
    // found out about it afterwards.
    expect(before.withdrawn).toBeNull();
    expect(entry()).toEqual({
      ...before,
      withdrawn: { reason: "Falsches Produkt", at: expect.any(String) },
    });
  });

  it("names the channel and claims nothing about receipt", () => {
    const product = insertProduct();
    insertAlert(product.id);

    const entry = loadAlertHistory(ctx.db, NOW)[0]!.entries[0]!;

    expect(entry.channel).toBe("ntfy");
    // No delivery field exists to be misread as confirmation.
    expect(Object.keys(entry)).not.toContain("delivered");
  });

  it("links the offer when the price point carries a URL", () => {
    const product = insertProduct();
    insertAlert(product.id);

    expect(loadAlertHistory(ctx.db, NOW)[0]!.entries[0]!.offerUrl).toContain(
      "example.test",
    );
  });

  it("has no link when the price point carries none", () => {
    const product = insertProduct();
    insertAlert(product.id, { url: null });

    expect(loadAlertHistory(ctx.db, NOW)[0]!.entries[0]!.offerUrl).toBeNull();
  });
});

describe("history is not rewritten by later edits", () => {
  it("keeps the threshold that fired after the target changes", () => {
    // The reason this screen stores the threshold at all: reading the
    // product's present target would state a reason that was never the reason.
    const product = insertProduct();
    insertAlert(product.id, { threshold: 279 });

    updateThreshold(ctx.db, product.id, {
      scope: "total",
      amount: 199,
      currency: "EUR",
    });

    const entry = loadAlertHistory(ctx.db, NOW)[0]!.entries[0]!;
    expect(entry.threshold?.formatted).toContain("279");
    expect(entry.threshold?.formatted).not.toContain("199");
  });
});

describe("an amount is never shown without what it covers", () => {
  it("labels a set price with the quantity recorded at the time", () => {
    const product = insertProduct();
    insertAlert(product.id, { quantity: 4, scope: "total" });

    const entry = loadAlertHistory(ctx.db, NOW)[0]!.entries[0]!;

    expect(entry.triggeringPrice?.unitLabel).toBe("für 4 Stück");
    expect(entry.threshold?.unitLabel).toBe("für 4 Stück");
  });

  it("labels a per-item price as such", () => {
    const product = insertProduct();
    insertAlert(product.id, { quantity: 4, scope: "per_unit" });

    expect(
      loadAlertHistory(ctx.db, NOW)[0]!.entries[0]!.triggeringPrice?.unitLabel,
    ).toBe("pro Stück");
  });

  it("keeps the recorded quantity after the product's set size changes", () => {
    // Same reason as the threshold: relabelling a past amount from today's
    // specification is off by a factor of four, and looks right.
    const product = insertProduct();
    insertAlert(product.id, { quantity: 4, scope: "total" });

    ctx.db
      .update(products)
      .set({ specJson: serializeSpec(validateSpec({ ...spec, quantity: 2 })) })
      .run();

    expect(
      loadAlertHistory(ctx.db, NOW)[0]!.entries[0]!.triggeringPrice?.unitLabel,
    ).toBe("für 4 Stück");
  });

  it("labels the merchant's listing with the offer's own bundle count", () => {
    const product = insertProduct();
    insertAlert(product.id);

    expect(
      loadAlertHistory(ctx.db, NOW)[0]!.entries[0]!.listedPrice?.unitLabel,
    ).toBe("1 Stück");
  });
});

describe("a record without a stored reason", () => {
  it("says the target is unknown rather than borrowing the current one", () => {
    const product = insertProduct();
    insertAlert(product.id, { threshold: null, comparison: null });

    const entry = loadAlertHistory(ctx.db, NOW)[0]!.entries[0]!;

    expect(entry.reasonUnknown).toBe(true);
    expect(entry.threshold).toBeNull();
    expect(entry.delta).toBeNull();
    expect(entry.triggeringPrice).toBeNull();
  });

  it("still shows the listed price, which is a fact about the offer", () => {
    const product = insertProduct();
    insertAlert(product.id, { threshold: null, comparison: null });

    expect(
      loadAlertHistory(ctx.db, NOW)[0]!.entries[0]!.listedPrice?.formatted,
    ).toContain("268,99");
  });

  it("offers no delta when only one side was recorded", () => {
    // A delta mixing a recorded value with a current one is the falsehood
    // this screen exists to avoid.
    const product = insertProduct();
    insertAlert(product.id, { comparison: null });

    const entry = loadAlertHistory(ctx.db, NOW)[0]!.entries[0]!;
    expect(entry.delta).toBeNull();
    expect(entry.reasonUnknown).toBe(true);
  });

  it("treats a missing quantity the same way — the basis is half the claim", () => {
    const product = insertProduct();
    insertAlert(product.id, { quantity: null });

    const entry = loadAlertHistory(ctx.db, NOW)[0]!.entries[0]!;
    expect(entry.reasonUnknown).toBe(true);
    expect(entry.threshold).toBeNull();
  });
});

describe("messages about something else than the target", () => {
  const only = () => loadAlertHistory(ctx.db, NOW)[0]!.entries[0]!;

  it("say what they were about", () => {
    const product = insertProduct();
    const { id } = insertAlert(product.id);
    expect(only().subject).toBe("Preisziel erreicht");

    for (const [kind, subject] of [
      ["low", "Neuer Tiefstpreis"],
      ["fall", "Preissturz"],
    ] as const) {
      ctx.db.update(alerts).set({ kind }).where(eq(alerts.id, id)).run();
      expect(only().subject).toBe(subject);
    }
  });

  it("can do without a target, and miss nothing then", () => {
    // „Preisziel von damals nicht aufgezeichnet“ would be wrong: there was none.
    const product = insertProduct();
    ctx.db
      .insert(alerts)
      .values({
        productId: product.id,
        kind: "low",
        sentAt: NOW,
        channel: "ntfy",
        thresholdScope: "total",
        comparisonValue: toMinorUnits(268.99),
        quantity: 1,
      })
      .run();

    expect(only()).toMatchObject({
      reasonUnknown: false,
      threshold: null,
      delta: null,
    });
    expect(only().triggeringPrice?.formatted).toContain("268,99");
  });

  it("list the offers they named, without a price of their own", () => {
    const product = insertProduct();
    ctx.db
      .insert(alerts)
      .values({
        productId: product.id,
        kind: "new-offers",
        sentAt: NOW,
        channel: "ntfy",
        message: "289,00 € bei KlangHaus\nKleinanzeige in Köln",
      })
      .run();

    expect(only()).toMatchObject({
      subject: "Neu gefunden",
      named: ["289,00 € bei KlangHaus", "Kleinanzeige in Köln"],
      triggeringPrice: null,
      listedPrice: null,
      merchant: null,
      offerUrl: null,
      withdrawn: null,
      reasonUnknown: false,
    });
  });

  it("say when they were to arrive after the quiet hours", () => {
    const product = insertProduct();
    insertAlert(product.id, { sentAt: new Date("2026-07-30T03:00:00") });
    expect(only().heldUntil).toBeNull();

    const held = (until: string) =>
      ctx.db
        .update(alerts)
        .set({ heldUntil: new Date(until) })
        .run();
    held("2026-07-30T07:00:00");
    expect(only().heldUntil).toBe("nach der Ruhezeit, 07:00");

    // Noon is now: what is still held has not come yet.
    held("2026-07-30T13:00:00");
    expect(only().heldUntil).toBe("kommt nach der Ruhezeit, 13:00");
  });
});

describe("grouping by age", () => {
  it("puts today's alert under Heute", () => {
    expect(groupFor(new Date("2026-07-30T00:30:00"), NOW)).toBe("heute");
    expect(groupFor(NOW, NOW)).toBe("heute");
  });

  it("puts the last six days under Diese Woche", () => {
    expect(groupFor(new Date(NOW.getTime() - DAY), NOW)).toBe("woche");
    expect(groupFor(new Date(NOW.getTime() - 6 * DAY), NOW)).toBe("woche");
  });

  it("puts anything older under Älter", () => {
    expect(groupFor(new Date(NOW.getTime() - 8 * DAY), NOW)).toBe("aelter");
  });

  it("returns groups in order, newest bucket first", () => {
    const product = insertProduct();
    insertAlert(product.id, { sentAt: new Date(NOW.getTime() - 20 * DAY) });
    insertAlert(product.id, { sentAt: NOW });
    insertAlert(product.id, { sentAt: new Date(NOW.getTime() - 2 * DAY) });

    expect(loadAlertHistory(ctx.db, NOW).map((g) => g.key)).toEqual([
      "heute",
      "woche",
      "aelter",
    ]);
  });

  it("omits groups with nothing in them", () => {
    const product = insertProduct();
    insertAlert(product.id, { sentAt: NOW });

    const groups = loadAlertHistory(ctx.db, NOW);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.label).toBe("Heute");
  });

  it("orders newest first within a group", () => {
    const product = insertProduct();
    insertAlert(product.id, {
      sentAt: new Date(NOW.getTime() - 3 * DAY),
      price: 100,
    });
    insertAlert(product.id, {
      sentAt: new Date(NOW.getTime() - 1 * DAY),
      price: 200,
    });

    const entries = loadAlertHistory(ctx.db, NOW)[0]!.entries;
    expect(entries[0]?.listedPrice?.formatted).toContain("200");
  });
});

describe("nothing to show", () => {
  it("returns no groups when no alert was ever sent", () => {
    insertProduct();

    expect(loadAlertHistory(ctx.db, NOW)).toEqual([]);
  });
});
