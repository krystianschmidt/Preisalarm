import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  claimNextJob,
  finishJob,
  isAnythingRequested,
  requestJob,
  selectAnswersSince,
  selectLastAnswer,
  selectOpenJob,
  settleJobs,
} from "../../src/db/jobs";
import {
  deleteProduct,
  requestSearch,
  requestSearchOfAll,
  setSearchInterval,
  setStatus,
} from "../../src/db/mutations";
import { selectDueProducts, selectLastSearched } from "../../src/db/queries";
import { closeRun, openRun } from "../../src/db/runs";
import { jobs, products } from "../../src/db/schema";
import { seed } from "../../src/db/seed";
import { makeRunSummary } from "../helpers/summary";
import { createTempDatabase, type TempDatabase } from "./helpers";

const now = new Date("2027-01-05T06:00:00+01:00");
const minutesAgo = (minutes: number) =>
  new Date(now.getTime() - minutes * 60_000);

let ctx: TempDatabase;
let first: number;
let second: number;

beforeEach(() => {
  ctx = createTempDatabase();
  seed(ctx.db);
  const active = ctx.db
    .select({ id: products.id })
    .from(products)
    .where(eq(products.status, "active"))
    .all();
  first = active[0]!.id;
  second = active[1]!.id;
});
afterEach(() => ctx.cleanup());

const search = (productId: number | null) =>
  ({ kind: "search", productId }) as { kind: "search"; productId: null };
const look = (productId: number) => ({ kind: "look", productId }) as const;
const test = { kind: "test-message", productId: null } as const;

describe("asking for something", () => {
  it("asks once, however often the button is pressed", () => {
    const one = requestJob(ctx.db, search(first));
    const two = requestJob(ctx.db, search(first));

    expect(two.id).toBe(one.id);
    expect(ctx.db.select().from(jobs).all()).toHaveLength(1);
  });

  it("counts a search of everything as one of this product too", () => {
    const all = requestJob(ctx.db, search(null));

    expect(requestJob(ctx.db, search(first)).id).toBe(all.id);
    expect(selectOpenJob(ctx.db, search(first))?.id).toBe(all.id);
  });

  it("does not count one product as everything", () => {
    const one = requestJob(ctx.db, search(first));

    expect(requestJob(ctx.db, search(null)).id).not.toBe(one.id);
    expect(selectOpenJob(ctx.db, search(second))?.productId).toBeNull();
  });

  it("keeps a test message apart from a search of everything", () => {
    requestJob(ctx.db, search(null));

    expect(selectOpenJob(ctx.db, test)).toBeNull();
  });

  it("keeps a look at a product's questions apart from its search", () => {
    requestJob(ctx.db, search(null));

    expect(selectOpenJob(ctx.db, look(first))).toBeNull();
    const one = requestJob(ctx.db, look(first));
    expect(requestJob(ctx.db, look(first)).id).toBe(one.id);
    expect(requestJob(ctx.db, look(second)).id).not.toBe(one.id);
  });

  it("can be repeated once it was answered", () => {
    const one = requestJob(ctx.db, search(first));
    finishJob(ctx.db, one.id, { outcome: "done", message: "Nichts gefunden." });

    expect(requestJob(ctx.db, search(first)).id).not.toBe(one.id);
  });
});

describe("working through the requests", () => {
  it("takes them in order and each once", () => {
    const one = requestJob(ctx.db, search(second));
    const two = requestJob(ctx.db, search(first));

    expect(claimNextJob(ctx.db, now)).toMatchObject({
      id: one.id,
      startedAt: now,
    });
    expect(claimNextJob(ctx.db, now)?.id).toBe(two.id);
    expect(claimNextJob(ctx.db, now)).toBeNull();
    // Taken is not finished: whoever asked is still waiting.
    expect(isAnythingRequested(ctx.db)).toBe(true);
  });

  it("answers in the same row, and once", () => {
    const { id } = requestJob(ctx.db, search(first));
    claimNextJob(ctx.db, now);
    finishJob(
      ctx.db,
      id,
      { outcome: "failed", message: "Kein Schlüssel" },
      now,
    );
    finishJob(ctx.db, id, { outcome: "done", message: "Doch" }, now);

    expect(isAnythingRequested(ctx.db)).toBe(false);
    expect(selectLastAnswer(ctx.db, search(first))).toMatchObject({
      outcome: "failed",
      message: "Kein Schlüssel",
    });
    expect(selectLastAnswer(ctx.db, search(second))).toBeNull();
  });

  it("finds the answers of one kind since a moment, the latest first", () => {
    const answer = (
      request: Parameters<typeof requestJob>[1],
      minutes: number,
      message: string,
    ) =>
      finishJob(
        ctx.db,
        requestJob(ctx.db, request).id,
        { outcome: "done", message },
        minutesAgo(minutes),
      );
    answer(look(first), 20, "vorhin");
    answer(look(first), 10, "erst");
    answer(look(second), 5, "zuletzt");
    answer(search(first), 1, "etwas anderes");
    requestJob(ctx.db, look(first));

    expect(
      selectAnswersSince(ctx.db, "look", minutesAgo(15)).map(
        ({ productId, message }) => [productId, message],
      ),
    ).toEqual([
      [second, "zuletzt"],
      [first, "erst"],
    ]);
  });

  it("goes with its product", () => {
    requestJob(ctx.db, search(first));
    deleteProduct(ctx.db, first);

    expect(claimNextJob(ctx.db, now)).toBeNull();
  });
});

describe("what an earlier worker left behind", () => {
  it("is settled by its age and by how far it got", () => {
    const begun = requestJob(ctx.db, search(first), minutesAgo(3));
    claimNextJob(ctx.db, minutesAgo(3));
    const old = requestJob(ctx.db, test, minutesAgo(11));
    const fresh = requestJob(ctx.db, search(second), minutesAgo(9));

    expect(settleJobs(ctx.db, now)).toBe(2);

    const outcome = (id: number) =>
      ctx.db.select().from(jobs).where(eq(jobs.id, id)).get()?.outcome;
    expect(outcome(begun.id)).toBe("interrupted");
    // A search asked for yesterday would spend what nobody expects any more.
    expect(outcome(old.id)).toBe("expired");
    // Somebody who asked just before a restart is still waiting.
    expect(claimNextJob(ctx.db, now)?.id).toBe(fresh.id);
  });
});

describe("asking for a search from a screen", () => {
  it("refuses what would search nothing", () => {
    setStatus(ctx.db, first, "paused");
    expect(requestSearch(ctx.db, first)).toMatchObject({ ok: false });
    expect(requestSearch(ctx.db, 4711)).toMatchObject({ ok: false });

    ctx.db.update(products).set({ status: "paused" }).run();
    expect(requestSearchOfAll(ctx.db)).toMatchObject({ ok: false });

    expect(isAnythingRequested(ctx.db)).toBe(false);
  });
});

describe("what a planned run searches", () => {
  function searched(productId: number, at: Date, searchesUsed = 1): void {
    closeRun(
      ctx.db,
      openRun(ctx.db, at),
      makeRunSummary({
        searchesUsed: 1,
        perProduct: [
          {
            productId,
            searchesUsed,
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

  const due = () =>
    selectDueProducts(ctx.db, now, "Europe/Berlin").map(({ id }) => id);

  it("leaves out the paused, the manual and those whose turn has not come", () => {
    const everyone = due();
    expect(everyone).toContain(first);
    expect(everyone).toContain(second);

    setSearchInterval(ctx.db, first, "manual");
    expect(due()).not.toContain(first);

    setSearchInterval(ctx.db, second, "weekly");
    searched(second, new Date("2027-01-01T06:00:00+01:00"));
    expect(due()).not.toContain(second);
  });

  it("tries again where no search was answered", () => {
    setSearchInterval(ctx.db, second, "weekly");
    searched(second, new Date("2027-01-04T06:00:00+01:00"), 0);

    expect(selectLastSearched(ctx.db).has(second)).toBe(false);
    expect(due()).toContain(second);
  });
});
