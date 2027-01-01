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
  acceptOfferAction,
  deleteProductAction,
  disregardMeasurementAction,
  excludeOfferAction,
  markBoughtAction,
  pauseProductAction,
  reinstateMeasurementAction,
  requestDetailsAction,
  resetOfferAction,
  resumeProductAction,
  saveThresholdAction,
  searchAllAction,
  searchNowAction,
  setAlertWishesAction,
  setModelExcludedAction,
  setPriorityAction,
  setSearchIntervalAction,
} from "../../app/produkte/actions";
import {
  requestTestMessageAction,
  saveAppAddressAction,
  saveAssistantAction,
  saveOpensPagesAction,
  saveQuietHoursAction,
  saveSearchTimesAction,
} from "../../app/einstellungen/actions";
import {
  confirmReviewAction,
  rejectReviewsAction,
  reopenReviewsAction,
  requestLookAction,
} from "../../app/review/actions";
import { selectOffers } from "../../src/db/offers";
import {
  pricePoints,
  products,
  reviewItems,
  RULED_OUT,
} from "../../src/db/schema";
import { seed } from "../../src/db/seed";
import { coerceId } from "../../src/lib/actions";
import { createTempDatabase, type TempDatabase } from "../db/helpers";
import { aReading, euroOffer, find } from "../helpers/finds";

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

const idOf = (title: string) =>
  ctx.db.select().from(products).where(eq(products.title, title)).get()!.id;

const tyres = () => idOf("Winterreifen 205/55 R16");
const fryer = () => idOf("Heißluftfritteuse");

/** One of the fryers that ended up like this. */
const offer = (verdict: string) =>
  selectOffers(ctx.db, fryer()).find((row) => row.verdict === verdict)!;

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
    [
      "buying",
      () => markBoughtAction(tyres(), { price: "459,50", from: "Reifen24" }),
    ],
    ["muting", () => setAlertWishesAction(tyres(), { alertsEnabled: false })],
    [
      "asking for falls",
      () => setAlertWishesAction(tyres(), { alertOnFall: 20 }),
    ],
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
    ["changing what counts", () => setPriorityAction(fryer(), "quality")],
    [
      "excluding an offer",
      () => excludeOfferAction(fryer(), { offerId: offer("match").id }),
    ],
    [
      "excluding the offer behind a measurement",
      () => excludeOfferAction(tyres(), { pricePointId: measurement(false) }),
    ],
    [
      "leaving an offer to the rules again",
      () => resetOfferAction(fryer(), { offerId: offer("excluded").id }),
    ],
    [
      "taking in what was sorted out",
      () => acceptOfferAction(fryer(), offer("rejected").id),
    ],
    [
      "excluding a model",
      () => setModelExcludedAction(fryer(), offer("match").modelKey, true),
    ],
    [
      "asking for the details of a model",
      () => requestDetailsAction(fryer(), offer("match").modelKey),
    ],
    ["asking for a search", () => searchNowAction(tyres())],
    ["asking for a search of all", () => searchAllAction()],
    [
      "changing the rhythm",
      () => setSearchIntervalAction(tyres(), "every-2-days"),
    ],
    ["changing the times", () => saveSearchTimesAction(["07:00", "19:00"])],
    ["leaving the pages closed", () => saveOpensPagesAction(false)],
    [
      "asking for a look at a page",
      () => {
        const title = "4x Continental Winterreifen 205/55 R16 91H";
        find(ctx.db, tyres(), [
          [
            euroOffer(title, 470, { pageToken: "eins" }),
            aReading({ fits: "unsure" }),
          ],
        ]);
        return requestLookAction(tyres());
      },
    ],
    ["asking for a test message", () => requestTestMessageAction()],
    [
      "asking for quiet at night",
      () => saveQuietHoursAction({ from: "22:00", to: "07:00" }),
    ],
    ["taking that back", () => saveQuietHoursAction(null)],
    [
      "saying where this is",
      () => saveAppAddressAction("http://nas.fritz.box:3000"),
    ],
    ["taking that back as well", () => saveAppAddressAction(null)],
    [
      "switching the assistant on",
      () =>
        saveAssistantAction({
          enabled: true,
          level: "thrifty",
          monthlyLimit: 2,
        }),
    ],
    ["deleting", () => deleteProductAction(tyres())],
    ["confirming", () => confirmReviewAction(question("unstated-attribute"))],
    ["rejecting", () => rejectReviewsAction([question("unresolved-unit")])],
  ])("refreshes every screen after %s", async (_name, write) => {
    expect(await write()).toEqual({ ok: true });
    expect(boundary.refreshed).toEqual(ALL_SCREENS);
  });

  it("refreshes every screen after taking an answer back", async () => {
    const asked = [question("unresolved-unit")];
    await rejectReviewsAction(asked);
    boundary.refreshed = [];

    expect(await reopenReviewsAction(asked)).toEqual({ ok: true });
    expect(boundary.refreshed).toEqual(ALL_SCREENS);
  });

  it.each([
    ["an unknown product", () => pauseProductAction(4711)],
    ["an unknown question", () => rejectReviewsAction([4711])],
    ["no question at all", () => rejectReviewsAction([])],
    ["a question that is none", () => reopenReviewsAction(["alle"])],
    ["an id that is none", () => deleteProductAction("1; drop table")],
    [
      "an unknown reason",
      () => disregardMeasurementAction(tyres(), measurement(false), "weil"),
    ],
    [
      // It would mark the reading and leave the offer to be measured again.
      "an exclusion passed off as a reason",
      () => disregardMeasurementAction(tyres(), measurement(false), RULED_OUT),
    ],
    ["an offer that is none", () => excludeOfferAction(tyres(), "alle")],
    [
      "an offer of another product",
      () => excludeOfferAction(tyres(), { offerId: offer("match").id }),
    ],
    ["an unknown model", () => setModelExcludedAction(fryer(), "XY", true)],
    ["a model that is none", () => requestDetailsAction(fryer(), 7)],
    ["a weighing that is none", () => setPriorityAction(fryer(), "schön")],
    [
      "a price paid that is none",
      () => markBoughtAction(tyres(), { price: "viel", from: "" }),
    ],
    ["a purchase that is none", () => markBoughtAction(tyres(), "ja")],
    [
      "a fall that cannot be chosen",
      () => setAlertWishesAction(tyres(), { alertOnFall: 1 }),
    ],
    [
      // Everything is in one table. This must not be a way around the others.
      "a wish that is none",
      () => setAlertWishesAction(tyres(), { status: "paused" }),
    ],
    ["no wish at all", () => setAlertWishesAction(tyres(), {})],
    [
      "quiet hours that never end",
      () => saveQuietHoursAction({ from: "22:00", to: "22:00" }),
    ],
    ["quiet hours that are none", () => saveQuietHoursAction("nachts")],
    ["an address that is none", () => saveAppAddressAction("nas")],
    [
      // It would be a button on a phone, and run there.
      "an address that is a script",
      () => saveAppAddressAction("javascript:alert(1)"),
    ],
    [
      "an address only this computer knows",
      () => saveAppAddressAction("http://localhost:3000"),
    ],
    [
      "a limit beyond all reason",
      () =>
        saveAssistantAction({
          enabled: true,
          level: "thrifty",
          monthlyLimit: 5000,
        }),
    ],
    ["a search of nothing", () => searchNowAction(4711)],
    ["a look where no page can be opened", () => requestLookAction(tyres())],
    ["a switch that is none", () => saveOpensPagesAction("aus")],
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
