/** What every screen says about something that is bought. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { markBought, setStatus } from "../../src/db/mutations";
import { validateSpec } from "../../src/lib/spec";
import { loadDashboard } from "../../src/lib/view/dashboard";
import { loadProductDetail } from "../../src/lib/view/detail";
import { loadProductSummaries } from "../../src/lib/view/product";
import { countOpenReviews, loadReviewQueue } from "../../src/lib/view/review";
import { createTempDatabase, type TempDatabase } from "../db/helpers";
import { euroOffer, find, track } from "../helpers/finds";
import { normalizeSpaces } from "../helpers/text";

/** Per item, so that what was paid for all of them is not mistaken for it. */
const bulbs = validateSpec({
  type: "category",
  title: "LED-Lampen E27",
  category: "LED-Lampe",
  quantity: 6,
  priceThreshold: { scope: "per_unit", amount: 4.5 },
  searchQueries: ["LED-Lampe E27"],
  matchRules: { mustInclude: ["E27"] },
});

const BOUGHT_AT = new Date(2027, 0, 5, 14, 30);

let ctx: TempDatabase;
let productId: number;

beforeEach(() => {
  ctx = createTempDatabase();
  productId = track(ctx.db, bulbs);
  find(ctx.db, productId, [
    euroOffer("6x LED-Lampe E27 8 W", 32.94),
    // Nobody can tell how many that is, so it is asked about.
    euroOffer("LED-Lampe E27 Vorteilspack", 24),
  ]);
});
afterEach(() => ctx.cleanup());

const buy = (purchase: { price: number | null; from: string | null }) =>
  markBought(ctx.db, productId, purchase, BOUGHT_AT);
const listed = () => loadProductSummaries(ctx.db)[0]!;
const detail = () => loadProductDetail(ctx.db, productId)!;
const figure = (label: string) =>
  detail().keyFigures.find((entry) => entry.label === label);

describe("a product that is bought", () => {
  it("says when, where and for how much, all of them together", () => {
    buy({ price: 24.99, from: "Baumarkt" });

    const { purchase, statusToken, measuredLabel } = listed();
    expect({ statusToken, measuredLabel }).toEqual({
      statusToken: "gekauft",
      measuredLabel: "gekauft am 05.01.2027",
    });
    expect(purchase).toMatchObject({ on: "05.01.2027", from: "Baumarkt" });
    expect(normalizeSpaces(purchase!.price!.formatted)).toBe("24,99 €");
    expect(purchase!.price!.unitLabel).toBe("für 6 Stück");
    // 24,99 € for six against 27 €, which is what 4,50 € each come to.
    expect(purchase!.delta).toMatchObject({ targetReached: true });
  });

  it("compares what was paid with the target, not what it costs today", () => {
    expect(figure("Abstand zum Ziel")).toMatchObject({ tone: "bad" });

    buy({ price: 24.99, from: null });

    expect(figure("Bester Preis")).toBeUndefined();
    expect(figure("Bezahlt")).toMatchObject({ kind: "price" });
    expect(figure("Abstand zum Ziel")).toMatchObject({ tone: "good" });
  });

  it("does not make up a price nobody gave", () => {
    buy({ price: null, from: null });

    expect(listed().purchase).toEqual({
      on: "05.01.2027",
      price: null,
      delta: null,
      from: null,
    });
    expect(figure("Bezahlt")).toMatchObject({
      view: null,
      emptyLabel: "nicht angegeben",
    });
    expect(figure("Abstand zum Ziel")).toMatchObject({
      value: null,
      emptyLabel: "nicht angegeben",
    });
  });

  it("asks nothing any more, until it is watched again", () => {
    expect(countOpenReviews(ctx.db)).toBe(1);
    expect(loadReviewQueue(ctx.db).openCount).toBe(1);

    buy({ price: 24.99, from: null });
    expect(countOpenReviews(ctx.db)).toBe(0);
    expect(loadReviewQueue(ctx.db).openCount).toBe(0);
    expect(listed().hasOpenReview).toBe(false);

    setStatus(ctx.db, productId, "active");
    expect(countOpenReviews(ctx.db)).toBe(1);
    expect(listed()).toMatchObject({ hasOpenReview: true, purchase: null });
  });

  it("is in no figure of the start page", () => {
    expect(loadDashboard(ctx.db)).toMatchObject({ isEmpty: false });
    expect(loadDashboard(ctx.db).watchlist).toHaveLength(1);

    buy({ price: 24.99, from: null });

    const { watchlist, kpis } = loadDashboard(ctx.db);
    expect(watchlist).toEqual([]);
    expect(kpis[0]?.value).toBe("0");
  });
});

it("starts from the best offer, for all of them", () => {
  expect(detail().purchase).toEqual({ price: "32,94", from: "Beispielshop" });
});
