import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { claimNextJob, finishJob, requestJob } from "../../src/db/jobs";
import { storeQuota } from "../../src/db/quota";
import { closeRun, openRun } from "../../src/db/runs";
import { products, type ProductRow } from "../../src/db/schema";
import { seed } from "../../src/db/seed";
import { writeSetting } from "../../src/db/settings";
import { writeWorkerReport } from "../../src/db/worker-status";
import { MAX_PAGES } from "../../src/lib/pipeline/allowance";
import {
  loadProductSearch,
  loadRequest,
  loadSearchOfAll,
} from "../../src/lib/view/search";
import { createTempDatabase, type TempDatabase } from "../db/helpers";
import { makeRunSummary } from "../helpers/summary";

const now = new Date(2027, 0, 5, 14, 32);
const minutesAgo = (minutes: number) =>
  new Date(now.getTime() - minutes * 60_000);

let ctx: TempDatabase;
let product: ProductRow;

beforeEach(() => {
  ctx = createTempDatabase();
  seed(ctx.db);
  // Without the seed's own runs, so that „nie gesucht“ can be told.
  ctx.sqlite.exec("DELETE FROM runs");
  product = ctx.db
    .select()
    .from(products)
    .where(eq(products.status, "active"))
    .get()!;
  reports();
});
afterEach(() => ctx.cleanup());

function reports(seenAt = now): void {
  writeWorkerReport(ctx.db, {
    startedAt: minutesAgo(900),
    seenAt,
    stoppedAt: null,
    nextRunAt: new Date(2027, 0, 5, 18, 0),
    activity: null,
  });
}

const view = () => loadProductSearch(ctx.db, product, now);
const request = () =>
  requestJob(ctx.db, { kind: "search", productId: product.id }, now);

describe("a search on request", () => {
  it("goes from asked for to running to answered", () => {
    expect(view()).toMatchObject({ state: "idle", answer: null });

    const { id } = request();
    expect(view().state).toBe("waiting");

    claimNextJob(ctx.db, now);
    expect(view().state).toBe("running");

    finishJob(ctx.db, id, { outcome: "done", message: "3 passen." }, now);
    expect(view()).toMatchObject({
      state: "idle",
      answer: { ok: true, message: "3 passen." },
    });
  });

  it("does not show an old answer as if it were news", () => {
    const { id } = request();
    finishJob(
      ctx.db,
      id,
      { outcome: "failed", message: "Kein Schlüssel" },
      minutesAgo(16),
    );
    expect(view().answer).toBeNull();
  });

  it("says why it is no use asking without a worker", () => {
    expect(view().unavailable).toBeNull();

    reports(minutesAgo(30));
    expect(view().unavailable).toContain("meldet sich nicht");
    expect(view().unavailable).toContain("heute 14:02");
  });

  it("says what it costs and what is left", () => {
    expect(view().left).toBeNull();
    storeQuota(ctx.db, {
      searchesLeft: 12,
      searchesPerMonth: 250,
      renewsOn: null,
    });

    expect(view().left).toBe(12);
    expect(view().cost.from).toBeGreaterThan(0);
    // All of them take the sum of each.
    expect(loadSearchOfAll(ctx.db, now).cost.from).toBeGreaterThan(
      view().cost.from,
    );
  });

  it("costs more where pages are opened, as far as there is something left", () => {
    const { from, to } = view().cost;
    expect(to).toBe(from + MAX_PAGES);

    // What is planned until the allowance is filled up again goes first.
    storeQuota(ctx.db, {
      searchesLeft: from,
      searchesPerMonth: 250,
      renewsOn: null,
    });
    expect(view().cost).toEqual({ from, to: from });
  });

  it("costs the same every time where no page is opened", () => {
    writeSetting(ctx.db, "pages", { open: false });

    const { from, to } = view().cost;
    expect(to).toBe(from);
  });

  it("leaves out a product nobody can read instead of failing on it", () => {
    const before = loadSearchOfAll(ctx.db, now).cost.from;
    const own = view().cost.from;
    ctx.db
      .update(products)
      .set({ specJson: "{" })
      .where(eq(products.id, product.id))
      .run();

    expect(loadSearchOfAll(ctx.db, now).cost.from).toBe(before - own);
  });
});

describe("with no searches left", () => {
  const left = (searchesLeft: number, renewsOn: string | null = "2027-01-09") =>
    storeQuota(ctx.db, { searchesLeft, searchesPerMonth: 250, renewsOn });

  it("says so before anybody asks in vain, and until when", () => {
    left(0);

    const message =
      "Die Suchen für diesen Monat sind aufgebraucht. Weiter geht es am 09.01.";
    expect(view().unavailable).toBe(message);
    expect(loadSearchOfAll(ctx.db, now).unavailable).toBe(message);
    for (const request of [
      { kind: "details", productId: product.id, modelKey: "x" },
      { kind: "look", productId: product.id },
    ] as const) {
      expect(loadRequest(ctx.db, request, now).unavailable).toBe(message);
    }
  });

  it("keeps nobody from what takes no search", () => {
    left(0);

    for (const request of [
      { kind: "read", productId: product.id },
      { kind: "test-message", productId: null },
    ] as const) {
      expect(loadRequest(ctx.db, request, now).unavailable).toBeNull();
    }
  });

  it("lets a request in progress speak first", () => {
    request();
    left(0);

    expect(view()).toMatchObject({ state: "waiting", unavailable: null });
  });

  it("does not go by a number from before the new month", () => {
    // Asked for every six hours, so on the day itself it may still be the old
    // one. A search that could succeed must not be refused for it.
    left(0, "2027-01-05");
    expect(view().unavailable).toBeNull();

    left(0, null);
    expect(view().unavailable).toBe(
      "Die Suchen für diesen Monat sind aufgebraucht.",
    );
  });

  it("counts the last one", () => {
    left(1);
    expect(view().unavailable).toBeNull();
  });
});

describe("the rhythm of a product in words", () => {
  function searched(at: Date): void {
    closeRun(
      ctx.db,
      openRun(ctx.db, at),
      makeRunSummary({
        searchesUsed: 1,
        perProduct: [
          {
            productId: product.id,
            searchesUsed: 1,
            offersSeen: 0,
            offersRejected: 0,
            offersDecided: 0,
            duplicatesSkipped: 0,
            pricePointsWritten: 0,
            reviewItemsCreated: 0,
            rejections: [],
          },
        ],
      }),
      {},
      at,
    );
  }

  it("names the last search and the next", () => {
    expect(view().line).toBe("Noch nicht gesucht · nächste Suche heute 18:00");

    searched(minutesAgo(512));
    expect(view().line).toBe(
      "Zuletzt gesucht heute 06:00 · nächste Suche heute 18:00",
    );
  });

  it("names only the day where the hour is not decided yet", () => {
    searched(minutesAgo(512));
    product = { ...product, searchInterval: "weekly" };

    expect(view().line).toContain("nächste Suche 12.01.");
    expect(view().line).not.toMatch(/12\.01\.,/);
  });

  it("promises nothing for a product that waits for a click or is paused", () => {
    product = { ...product, searchInterval: "manual" };
    expect(view().line).toBe("Noch nicht gesucht · nur auf Wunsch");

    product = { ...product, status: "paused" };
    expect(view().line).toBe("Noch nicht gesucht");
  });

  it("promises nothing in the name of a worker that is silent", () => {
    reports(minutesAgo(30));

    expect(view().line).toBe("Noch nicht gesucht");
  });
});
