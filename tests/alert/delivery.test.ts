import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { runAlertForProduct } from "../../src/lib/alert/run";
import { alerts, pricePoints, products } from "../../src/db/schema";
import {
  NtfyConfigError,
  sendNotification,
  sendTestMessage,
  type Notification,
} from "../../src/lib/notify/ntfy";
import { disregardPricePoint } from "../../src/db/decisions";
import { updateThreshold } from "../../src/db/mutations";
import { writeSetting } from "../../src/db/settings";
import {
  asMinorUnits,
  fromMinorUnits,
  toMinorUnits,
} from "../../src/lib/price/money";
import { serializeSpec, validateSpec } from "../../src/lib/spec";
import { createTempDatabase, type TempDatabase } from "../db/helpers";

const TOPIC = "preisalarm-7f3k9x2q";
const ENV = { NTFY_TOPIC: TOPIC, NTFY_SERVER: "https://ntfy.test" };

const tyreSpec = validateSpec({
  type: "category",
  title: "Winterreifen 205/55 R16",
  category: "Winterreifen",
  quantity: 4,
  priceThreshold: { scope: "total", amount: 480 },
  searchQueries: ["Winterreifen 205/55 R16"],
});

const notification: Notification = {
  title: "Preisalarm: Winterreifen 205/55 R16",
  message: "472,00 € für 4 Stück bei ReifenDirekt",
  priority: 4,
  tags: ["tada"],
  click: "https://example.test/offer",
};

// ---------------------------------------------------------------------------
// Delivery
// ---------------------------------------------------------------------------

/**
 * Builds the request the way `fetch` does before sending it.
 *
 * `new Request` applies the same rules, so a header `fetch` would refuse fails
 * here too — which a fake that only records its arguments never notices.
 */
function acceptingServer() {
  const requests: { url: string; method: string; body: unknown }[] = [];
  return {
    requests,
    fetch: (async (url: string, init?: RequestInit) => {
      const request = new Request(url, init);
      requests.push({
        url: request.url,
        method: request.method,
        body: await request.json(),
      });
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch,
  };
}

describe("a test message", () => {
  it("takes the way of a real one and cannot be taken for it", async () => {
    const server = acceptingServer();

    expect(
      await sendTestMessage(null, { env: ENV, fetch: server.fetch }),
    ).toEqual({ delivered: true });
    expect(server.requests[0]?.body).toMatchObject({
      topic: TOPIC,
      title: "Preiswächter: Testnachricht",
    });
    expect(server.requests[0]?.body).not.toHaveProperty("click");
    expect(server.requests[0]?.body).not.toHaveProperty("actions");
  });

  it("carries the button that leads back, so that it can be tried", async () => {
    const server = acceptingServer();

    await sendTestMessage("https://preise.example", {
      env: ENV,
      fetch: server.fetch,
    });
    expect(server.requests[0]?.body).toMatchObject({
      actions: [{ action: "view", url: "https://preise.example" }],
    });
  });
});

describe("ntfy delivery", () => {
  it("publishes to the configured server, naming the topic in the body", async () => {
    const server = acceptingServer();

    const result = await sendNotification(notification, {
      env: ENV,
      fetch: server.fetch,
    });

    expect(result).toEqual({ delivered: true });
    expect(server.requests).toHaveLength(1);
    // The server's root, which is where ntfy expects a JSON message. The topic
    // is the access control and stays out of the address.
    expect(server.requests[0]?.url).toBe("https://ntfy.test/");
    expect(server.requests[0]?.method).toBe("POST");
    // Exactly this: an empty field would be one more thing for ntfy to refuse.
    expect(server.requests[0]?.body).toEqual({ topic: TOPIC, ...notification });
  });

  it("asks for a button and for a later hour in ntfy's own words", async () => {
    const server = acceptingServer();
    const deliverAt = new Date("2027-01-05T06:00:00.900Z");

    await sendNotification(
      {
        ...notification,
        button: { label: "Ansehen", url: "https://preise.example/produkte/7" },
        deliverAt,
      },
      { env: ENV, fetch: server.fetch },
    );

    const { body } = server.requests[0]!;
    expect(body).toMatchObject({
      actions: [
        {
          action: "view",
          label: "Ansehen",
          url: "https://preise.example/produkte/7",
        },
      ],
      // Text, and whole seconds: that is how ntfy's documentation has it.
      delay: "1799128800",
    });
    expect(body).not.toHaveProperty("button");
    expect(body).not.toHaveProperty("deliverAt");
  });

  it("delivers a title with a dash, a euro sign and umlauts", async () => {
    // The title used to travel as an HTTP header. A header holds Latin-1 at
    // best, so `fetch` refused „–" and „€" outright: a product with either in
    // its name could never send an alert, and nothing said so.
    const server = acceptingServer();
    const title = "Preisalarm: Kühlschrank – 60 cm, bis 300 €";

    const result = await sendNotification(
      { ...notification, title },
      { env: ENV, fetch: server.fetch },
    );

    expect(result).toEqual({ delivered: true });
    expect(server.requests[0]?.body).toMatchObject({ title });
  });

  it("does not wait forever for a server that never answers", async () => {
    let signal: AbortSignal | null | undefined;
    const silent = (async (_url: string, init?: RequestInit) => {
      signal = init?.signal;
      throw new DOMException("aborted due to timeout", "TimeoutError");
    }) as unknown as typeof fetch;

    const result = await sendNotification(notification, {
      env: ENV,
      fetch: silent,
    });

    // Without a limit, one hanging connection holds the run — and with it
    // every product after this one.
    expect(signal).toBeInstanceOf(AbortSignal);
    expect(result).toMatchObject({ delivered: false });
    expect(!result.delivered && result.reason).toContain("keine Antwort");
  });

  it("names the actual network problem", async () => {
    // `fetch` says "fetch failed" for everything and keeps the reason aside.
    const unknownHost = (async () => {
      throw new TypeError("fetch failed", {
        cause: new Error("getaddrinfo ENOTFOUND ntfy.test"),
      });
    }) as unknown as typeof fetch;

    const result = await sendNotification(notification, {
      env: ENV,
      fetch: unknownHost,
    });
    expect(!result.delivered && result.reason).toContain("ENOTFOUND");
  });

  it("refuses a server address it cannot use, before any request", async () => {
    const server = acceptingServer();

    await expect(
      sendNotification(notification, {
        env: { ...ENV, NTFY_SERVER: "ntfy.sh" },
        fetch: server.fetch,
      }),
    ).rejects.toThrow("NTFY_SERVER");
    expect(server.requests).toHaveLength(0);
  });

  it("raises a configuration error before any request when no topic is set", async () => {
    let called = false;
    const spy = (async () => {
      called = true;
      return new Response("ok");
    }) as unknown as typeof fetch;

    await expect(
      sendNotification(notification, { env: {}, fetch: spy }),
    ).rejects.toBeInstanceOf(NtfyConfigError);
    expect(called).toBe(false);
  });

  it("reports a non-success status without throwing", async () => {
    const failing = (async () =>
      new Response("nope", { status: 503 })) as unknown as typeof fetch;

    const result = await sendNotification(notification, {
      env: ENV,
      fetch: failing,
    });

    expect(result).toMatchObject({ delivered: false, status: 503 });
  });

  it("reports an unreachable server without throwing", async () => {
    const broken = (async () => {
      throw new Error("connect ECONNREFUSED");
    }) as unknown as typeof fetch;

    const result = await sendNotification(notification, {
      env: ENV,
      fetch: broken,
    });
    expect(result.delivered).toBe(false);
  });
});

describe("the topic stays out of diagnostics", () => {
  it("is stripped from a transport error", async () => {
    // A transport error can carry the request URL, and the URL contains the
    // topic. Anyone who reads a log line must not learn it.
    const leaky = (async () => {
      throw new Error(`request to https://ntfy.test/${TOPIC} failed`);
    }) as unknown as typeof fetch;

    const result = await sendNotification(notification, {
      env: ENV,
      fetch: leaky,
    });

    expect(result.delivered).toBe(false);
    if (!result.delivered) {
      expect(result.reason).not.toContain(TOPIC);
      expect(result.reason).toContain("[REDACTED]");
    }
  });

  it("is absent from the configuration error", async () => {
    try {
      await sendNotification(notification, { env: {} });
    } catch (error) {
      expect((error as Error).message).toContain("NTFY_TOPIC");
      expect((error as Error).message).not.toContain(TOPIC);
    }
  });
});

// ---------------------------------------------------------------------------
// Ordering: deliver, then record
// ---------------------------------------------------------------------------

/** Two hours before and after whatever hour this test runs at. */
const QUIET_NOW = (() => {
  const minute = (offset: number) =>
    new Intl.DateTimeFormat("de-DE", {
      timeZone: "Europe/Berlin",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(Date.now() + offset * 60_000));
  return { from: minute(-120), to: minute(120) };
})();

describe("record only after delivery", () => {
  let ctx: TempDatabase;

  beforeEach(() => {
    ctx = createTempDatabase();
  });
  afterEach(() => {
    ctx.cleanup();
  });

  function seedProduct(overrides = {}) {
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

  /** Each call is a run of its own, a day after the one before. */
  let day = 0;
  function seedPoint(productId: number, amount: number, bundleCount = 4) {
    return ctx.db
      .insert(pricePoints)
      .values({
        productId,
        timestamp: new Date(
          Date.parse("2026-11-01T05:00:00Z") + 86_400_000 * day++,
        ),
        source: "ReifenDirekt",
        url: "https://example.test/offer",
        price: toMinorUnits(amount),
        rawTitle: "4x Continental TS860",
        bundleCount,
      })
      .returning()
      .get();
  }

  const ok = (async () =>
    new Response("ok", { status: 200 })) as unknown as typeof fetch;
  const broken = (async () => {
    throw new Error("connect ECONNREFUSED");
  }) as unknown as typeof fetch;

  it("records a delivered alert", async () => {
    const product = seedProduct();
    const point = seedPoint(product.id, 472);

    const outcome = await runAlertForProduct(ctx.db, product, point.timestamp, {
      env: ENV,
      fetch: ok,
    });

    expect(outcome).toMatchObject({ sent: true, comparisonValue: 472 });

    const row = ctx.db
      .select()
      .from(alerts)
      .where(eq(alerts.pricePointId, point.id))
      .get();
    expect(row).toMatchObject({
      channel: "ntfy",
      kind: "target",
      heldUntil: null,
    });
    // What the user was sent, word for word.
    expect(row?.message).toContain("472,00\u00a0€ für 4 Stück");
  });

  it("has a message held back at night and knows until when", async () => {
    writeSetting(ctx.db, "quietHours", QUIET_NOW);
    const product = seedProduct();
    const point = seedPoint(product.id, 472);
    const server = acceptingServer();

    await runAlertForProduct(ctx.db, product, point.timestamp, {
      env: ENV,
      fetch: server.fetch,
    });

    const { delay } = server.requests[0]?.body as { delay: string };
    const heldUntil = ctx.db.select().from(alerts).get()!.heldUntil!;
    expect(heldUntil.getTime()).toBe(Number(delay) * 1000);
    expect(heldUntil.getTime()).toBeGreaterThan(Date.now());
  });

  it("leads back to the product where the user has given the address", async () => {
    writeSetting(ctx.db, "appAddress", "https://preise.example");
    const product = seedProduct();
    const point = seedPoint(product.id, 472);
    const server = acceptingServer();

    await runAlertForProduct(ctx.db, product, point.timestamp, {
      env: ENV,
      fetch: server.fetch,
    });

    expect(server.requests[0]?.body).toMatchObject({
      click: "https://example.test/offer",
      actions: [{ url: `https://preise.example/produkte/${product.id}` }],
    });
  });

  it.each([
    [4, 472, null],
    [1, 118, "Im Angebot: 1 Stück für 118,00\u00a0€"],
    [2, 236, "Im Angebot: 2 Stück für 236,00\u00a0€"],
  ])(
    "tells what is sold when an offer covers %i of four",
    async (bundleCount, price, offered) => {
      const product = seedProduct();
      const point = seedPoint(product.id, price, bundleCount);
      const server = acceptingServer();

      await runAlertForProduct(ctx.db, product, point.timestamp, {
        env: ENV,
        fetch: server.fetch,
      });

      // 472 € is on no page of a shop that sells the tyre for 118 €.
      const { message } = server.requests[0]?.body as { message: string };
      const lines = message.split("\n");
      expect(lines[0]).toBe("472,00\u00a0€ für 4 Stück bei ReifenDirekt");
      expect(lines.find((line) => line.startsWith("Im Angebot")) ?? null).toBe(
        offered,
      );
    },
  );

  it("records the threshold the decision compared against", async () => {
    const product = seedProduct();
    const point = seedPoint(product.id, 472);

    await runAlertForProduct(ctx.db, product, point.timestamp, {
      env: ENV,
      fetch: ok,
    });

    const row = ctx.db
      .select()
      .from(alerts)
      .where(eq(alerts.pricePointId, point.id))
      .get();

    expect(fromMinorUnits(asMinorUnits(row!.thresholdAmount!))).toBeCloseTo(
      480,
    );
    expect(row?.thresholdScope).toBe("total");
  });

  it("keeps that threshold after the product's target is edited", async () => {
    // The reason an alert fired must not be rewritten by a later decision.
    // Reading the product's current target to explain a past alert would
    // produce a reason that was never the reason.
    const product = seedProduct();
    const point = seedPoint(product.id, 472);

    await runAlertForProduct(ctx.db, product, point.timestamp, {
      env: ENV,
      fetch: ok,
    });
    const edited = updateThreshold(ctx.db, product.id, {
      scope: "total",
      amount: 300,
      currency: "EUR",
    });
    expect(edited.ok).toBe(true);

    const row = ctx.db
      .select()
      .from(alerts)
      .where(eq(alerts.pricePointId, point.id))
      .get();

    expect(fromMinorUnits(asMinorUnits(row!.thresholdAmount!))).toBeCloseTo(
      480,
    );
  });

  it("records nothing when delivery fails, leaving the product eligible", async () => {
    const product = seedProduct();
    const point = seedPoint(product.id, 472);

    const outcome = await runAlertForProduct(ctx.db, product, point.timestamp, {
      env: ENV,
      fetch: broken,
    });

    expect(outcome).toMatchObject({ sent: false });
    expect(ctx.db.select().from(alerts).all()).toHaveLength(0);

    // Eligible again: the next run measures the same price and retries
    // naturally, which is why there is no retry loop.
    const next = seedPoint(product.id, 472);
    const retry = await runAlertForProduct(ctx.db, product, next.timestamp, {
      env: ENV,
      fetch: ok,
    });
    expect(retry).toMatchObject({ sent: true });
    expect(ctx.db.select().from(alerts).all()).toHaveLength(1);
  });

  it("declines on the second run, because the record now exists", async () => {
    const product = seedProduct();
    const first = seedPoint(product.id, 472);
    await runAlertForProduct(ctx.db, product, first.timestamp, {
      env: ENV,
      fetch: ok,
    });

    const next = seedPoint(product.id, 470);
    const second = await runAlertForProduct(ctx.db, product, next.timestamp, {
      env: ENV,
      fetch: ok,
    });

    expect(second).toEqual({ sent: false, declined: "already-announced" });
    expect(ctx.db.select().from(alerts).all()).toHaveLength(1);
  });

  it("alerts again after the price rose above the target and fell", async () => {
    const product = seedProduct();
    const first = seedPoint(product.id, 472);
    await runAlertForProduct(ctx.db, product, first.timestamp, {
      env: ENV,
      fetch: ok,
    });

    seedPoint(product.id, 520);
    const fell = seedPoint(product.id, 468);

    const again = await runAlertForProduct(ctx.db, product, fell.timestamp, {
      env: ENV,
      fetch: ok,
    });

    expect(again).toMatchObject({ sent: true });
    expect(ctx.db.select().from(alerts).all()).toHaveLength(2);
  });

  it("does not deliver for a paused product", async () => {
    const product = seedProduct({ status: "paused" });
    const point = seedPoint(product.id, 472);

    let called = false;
    const spy = (async () => {
      called = true;
      return new Response("ok");
    }) as unknown as typeof fetch;

    const outcome = await runAlertForProduct(ctx.db, product, point.timestamp, {
      env: ENV,
      fetch: spy,
    });

    expect(outcome).toEqual({ sent: false, declined: "inactive" });
    expect(called).toBe(false);
  });

  it("keeps recording price points while notification is off", async () => {
    const product = seedProduct({ alertsEnabled: false });
    const point = seedPoint(product.id, 472);

    const outcome = await runAlertForProduct(ctx.db, product, point.timestamp, {
      env: ENV,
      fetch: ok,
    });

    expect(outcome).toEqual({ sent: false, declined: "alerts-disabled" });
    // Tracking and notifying are separate decisions.
    expect(ctx.db.select().from(pricePoints).all()).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Withdrawn measurements and the dedup rule
// ---------------------------------------------------------------------------

describe("a withdrawn measurement and alerting", () => {
  let ctx: TempDatabase;

  beforeEach(() => {
    ctx = createTempDatabase();
  });
  afterEach(() => {
    ctx.cleanup();
  });

  const ok = (async () =>
    new Response("ok", { status: 200 })) as unknown as typeof fetch;

  function seedProduct() {
    return ctx.db
      .insert(products)
      .values({
        title: tyreSpec.title,
        type: tyreSpec.type,
        specJson: serializeSpec(tyreSpec),
        thresholdAmount: toMinorUnits(480),
        thresholdScope: "total",
        createdAt: new Date(),
      })
      .returning()
      .get();
  }

  function seedPoint(productId: number, amount: number, daysAgo = 0) {
    return ctx.db
      .insert(pricePoints)
      .values({
        productId,
        timestamp: new Date(Date.now() - daysAgo * 86_400_000),
        source: "ReifenDirekt",
        url: `https://example.test/offer/${amount}`,
        price: toMinorUnits(amount),
        rawTitle: "4x Continental TS860",
        bundleCount: 4,
      })
      .returning()
      .get();
  }

  it("stops suppressing once the alerted measurement is withdrawn", async () => {
    const product = seedProduct();
    const wrong = seedPoint(product.id, 39, 2);

    // The wrong reading fires, and then keeps the product silent: the dedup
    // rule walks back to the first point above the threshold and finds an
    // already-alerted one in between.
    const deps = { env: ENV, fetch: ok };
    await runAlertForProduct(ctx.db, product, wrong.timestamp, deps);
    const { timestamp } = seedPoint(product.id, 472, 1);
    expect(
      (await runAlertForProduct(ctx.db, product, timestamp, deps)).sent,
    ).toBe(false);

    disregardPricePoint(ctx.db, product.id, wrong.id, "implausible-price");

    // With the withdrawn reading out of the walk, the genuine good price is
    // owed an alert — the silence had no visible cause, which is exactly why
    // the filtered history has to reach here too.
    expect(
      (await runAlertForProduct(ctx.db, product, timestamp, deps)).sent,
    ).toBe(true);
  });

  it("sends nothing as part of withdrawing", () => {
    const product = seedProduct();
    const point = seedPoint(product.id, 472);

    // No fetch is injected at all: if withdrawing reached the delivery path,
    // this would throw on the suite's blocked global fetch.
    expect(
      disregardPricePoint(ctx.db, product.id, point.id, "wrong-product"),
    ).toEqual({ ok: true });
    expect(ctx.db.select().from(alerts).all()).toHaveLength(0);
  });

  it("leaves a sent alert and its recorded comparison untouched", async () => {
    const product = seedProduct();
    const point = seedPoint(product.id, 472);

    await runAlertForProduct(ctx.db, product, point.timestamp, {
      env: ENV,
      fetch: ok,
    });
    const before = ctx.db.select().from(alerts).get()!;

    disregardPricePoint(ctx.db, product.id, point.id, "wrong-quantity");

    // The push arrived. Nothing here can take it back, and the record says
    // what happened rather than what should have.
    const after = ctx.db.select().from(alerts).get()!;
    expect(after).toEqual(before);
    expect(after.pricePointId).toBe(point.id);
  });
});
