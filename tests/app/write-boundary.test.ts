import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const boundary = vi.hoisted(() => ({
  db: null as unknown,
  refreshed: [] as unknown[][],
}));

vi.mock(import("@/db/index"), async (importOriginal) => ({
  ...(await importOriginal()),
  getDb: () => boundary.db as never,
}));
vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => boundary.refreshed.push(args),
}));

import {
  deleteProductAction,
  disregardMeasurementAction,
  excludeOfferAction,
  pauseProductAction,
  readmitOfferAction,
  reinstateMeasurementAction,
  resumeProductAction,
  saveThresholdAction,
  searchAllAction,
  searchNowAction,
  setAlertsEnabledAction,
  setSearchIntervalAction,
} from "../../app/produkte/actions";
import {
  requestTestMessageAction,
  saveSearchTimesAction,
} from "../../app/einstellungen/actions";
import {
  confirmReviewAction,
  rejectReviewAction,
  reopenReviewAction,
} from "../../app/review/actions";
import {
  OFFER_EXCLUDED,
  pricePoints,
  products,
  reviewItems,
} from "../../src/db/schema";
import { seed } from "../../src/db/seed";
import { coerceId } from "../../src/lib/actions";
import { createTempDatabase, type TempDatabase } from "../db/helpers";

/** Everything at once: any write shows on more screens than its own. */
const ALL_SCREENS = [["/", "layout"]];

let ctx: TempDatabase;

beforeEach(() => {
  ctx = createTempDatabase();
  boundary.db = ctx.db;
  boundary.refreshed = [];
  seed(ctx.db);
});
afterEach(() => ctx.cleanup());

const tyres = () =>
  ctx.db
    .select()
    .from(products)
    .where(eq(products.title, "Winterreifen 205/55 R16"))
    .get()!.id;

const measurement = (withdrawn: boolean) =>
  ctx.db
    .select()
    .from(pricePoints)
    .where(eq(pricePoints.productId, tyres()))
    .all()
    .find((point) => (point.disregardedAt !== null) === withdrawn)!.id;

const question = (rule: string) =>
  ctx.db
    .select()
    .from(reviewItems)
    .where(eq(reviewItems.reasonRule, rule))
    .get()!.id;

describe("a write", () => {
  it.each([
    ["pausing", () => pauseProductAction(tyres())],
    ["resuming", () => resumeProductAction(tyres())],
    ["muting", () => setAlertsEnabledAction(tyres(), false)],
    [
      "changing the target",
      () => saveThresholdAction(tyres(), { amount: "450", scope: "total" }),
    ],
    [
      "removing the target",
      () =>
        saveThresholdAction(tyres(), { amount: "", scope: "", remove: "1" }),
    ],
    [
      "withdrawing a measurement",
      () => disregardMeasurementAction(tyres(), measurement(false), "other"),
    ],
    [
      "counting it again",
      () => reinstateMeasurementAction(tyres(), measurement(true)),
    ],
    [
      "excluding an offer",
      () => excludeOfferAction(tyres(), measurement(false)),
    ],
    [
      "letting the offer count again",
      () => readmitOfferAction(tyres(), measurement(true)),
    ],
    ["asking for a search", () => searchNowAction(tyres())],
    ["asking for a search of all", () => searchAllAction()],
    [
      "changing the rhythm",
      () => setSearchIntervalAction(tyres(), "every-2-days"),
    ],
    ["changing the times", () => saveSearchTimesAction(["07:00", "19:00"])],
    ["asking for a test message", () => requestTestMessageAction()],
    ["deleting", () => deleteProductAction(tyres())],
    ["confirming", () => confirmReviewAction(question("unstated-attribute"))],
    ["rejecting", () => rejectReviewAction(question("unresolved-unit"))],
  ])("refreshes every screen after %s", async (_name, write) => {
    expect(await write()).toEqual({ ok: true });
    expect(boundary.refreshed).toEqual(ALL_SCREENS);
  });

  it("refreshes every screen after taking an answer back", async () => {
    const id = question("unresolved-unit");
    await rejectReviewAction(id);
    boundary.refreshed = [];

    expect(await reopenReviewAction(id)).toEqual({ ok: true });
    expect(boundary.refreshed).toEqual(ALL_SCREENS);
  });

  it.each([
    ["an unknown product", () => pauseProductAction(4711)],
    ["an unknown question", () => rejectReviewAction(4711)],
    ["an id that is none", () => deleteProductAction("1; drop table")],
    [
      "an unknown reason",
      () => disregardMeasurementAction(tyres(), measurement(false), "weil"),
    ],
    [
      // It would mark the reading and leave the offer to be measured again.
      "an exclusion passed off as a reason",
      () =>
        disregardMeasurementAction(tyres(), measurement(false), OFFER_EXCLUDED),
    ],
    ["a measurement that is none", () => excludeOfferAction(tyres(), "alle")],
    ["a search of nothing", () => searchNowAction(4711)],
    ["a rhythm that is none", () => setSearchIntervalAction(tyres(), "oft")],
    ["times that are none", () => saveSearchTimesAction(["25:00"])],
    ["times in another shape", () => saveSearchTimesAction({ times: 1 })],
    [
      "a count that is none",
      () =>
        confirmReviewAction(question("unresolved-unit"), {
          bundleCount: "vier",
        }),
    ],
  ])("says why and refreshes nothing for %s", async (_name, write) => {
    const result = await write();

    expect(result).toMatchObject({ ok: false, message: expect.any(String) });
    expect(boundary.refreshed).toEqual([]);
  });
});

describe("an id from outside", () => {
  it.each([
    [7, 7],
    ["7", 7],
  ])("accepts %j", (given, expected) => {
    expect(coerceId(given)).toBe(expected);
  });

  it.each([
    "7abc",
    "7.5",
    " 7",
    "",
    "0",
    "-7",
    "1e3",
    "99999999999999999999",
    0,
    -7,
    7.5,
    Number.NaN,
    null,
    undefined,
    [7],
    { id: 7 },
  ])("refuses %j", (given) => {
    expect(coerceId(given)).toBeNull();
  });
});
