/** „Neuigkeiten“: what the last searches have changed. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { markBought, setStatus } from "../../src/db/mutations";
import { retireUnseen } from "../../src/db/offers";
import { closeRun, openRun } from "../../src/db/runs";
import type { RawOffer } from "../../src/lib/search/offer";
import { validateSpec } from "../../src/lib/spec";
import { loadNews } from "../../src/lib/view/news";
import { createTempDatabase, type TempDatabase } from "../db/helpers";
import { euroOffer, find, track } from "../helpers/finds";
import { makeRunSummary } from "../helpers/summary";
import { normalizeSpaces } from "../helpers/text";

const headphones = validateSpec({
  type: "concrete",
  title: "Sony WH-1000XM5",
  category: "Kopfhörer",
  condition: "any",
  priceThreshold: { scope: "total", amount: 300 },
  searchQueries: ["Sony WH-1000XM5"],
  sources: { classifieds: true },
  matchRules: { mustInclude: ["WH-1000XM5"] },
});

const now = new Date(2027, 0, 5, 18, 30);
const on = (day: number, hour = 6) => new Date(2027, 0, day, hour);

const TITLE = "Sony WH-1000XM5 Kopfhörer";
const at = (price: number, merchant = "TonWerk") =>
  euroOffer(TITLE, price, { merchant });
const ad = (place: string, price: number | null = null) =>
  euroOffer(`${TITLE} ${place}`, price, {
    origin: "classifieds",
    merchant: "Kleinanzeigen",
    place,
  });

let ctx: TempDatabase;
let productId: number;

beforeEach(() => {
  ctx = createTempDatabase();
  productId = track(ctx.db, headphones);
});
afterEach(() => ctx.cleanup());

/** One planned search, as the worker leaves it behind. */
function searched(moment: Date, offers: RawOffer[], id = productId): void {
  const run = openRun(ctx.db, moment);
  find(ctx.db, id, offers, moment);
  retireUnseen(ctx.db, id, new Set(["shopping", "classifieds"]), moment);
  closeRun(
    ctx.db,
    run,
    makeRunSummary({
      searchesUsed: 1,
      perProduct: [
        {
          productId: id,
          searchesUsed: 1,
          offersSeen: offers.length,
          offersRejected: 0,
          offersDecided: offers.length,
          duplicatesSkipped: 0,
          pricePointsWritten: offers.length,
          reviewItemsCreated: 0,
          rejections: [],
        },
      ],
    }),
    {},
    moment,
  );
}

const news = (moment = now) => loadNews(ctx.db, moment);
const only = () => {
  const [entry, ...others] = news();
  expect(others).toEqual([]);
  return entry!;
};

describe("a price that has moved", () => {
  it("is told with what it was before", () => {
    searched(on(4), [at(349)]);
    searched(on(5), [at(329)]);

    const entry = only();
    expect(entry).toMatchObject({
      productId,
      title: "Sony WH-1000XM5",
      found: "heute 06:00",
      moved: { fell: true, isLowest: true },
      newOffers: 0,
      newAds: 0,
    });
    expect(normalizeSpaces(entry.price!.formatted)).toBe("329,00 €");
    expect(normalizeSpaces(entry.moved!.before.formatted)).toBe("349,00 €");
  });

  it("is the lowest only if it never was as low", () => {
    searched(on(3), [at(329)]);
    searched(on(4), [at(349)]);
    searched(on(5), [at(329)]);

    expect(only().moved).toMatchObject({ fell: true, isLowest: false });
  });

  it("is told when it has risen", () => {
    searched(on(4), [at(329)]);
    searched(on(5), [at(349)]);

    expect(only().moved).toMatchObject({ fell: false, isLowest: false });
  });

  it("is none for a few cents", () => {
    searched(on(4), [at(329)]);
    searched(on(5), [at(326)]);

    expect(news()).toEqual([]);
  });

  it("is measured over a day, however often it is searched", () => {
    // 40 € since yesterday are news, also when the last search but one has
    // brought them already.
    searched(on(4), [at(349)]);
    searched(on(5), [at(309)]);
    searched(on(5, 18), [at(309)]);

    expect(only()).toMatchObject({
      found: "heute 18:00",
      moved: { fell: true },
    });
  });

  it("is measured from search to search where a week lies between them", () => {
    searched(new Date(2026, 11, 22, 6), [at(349)]);
    searched(new Date(2026, 11, 29, 6), [at(309)]);

    expect(only()).toMatchObject({ found: "29.12., 06:00" });
  });
});

describe("offers that were not there before", () => {
  it("are counted within the target, advertisements apart", () => {
    searched(on(4), [at(299)]);
    searched(on(5), [
      at(299),
      at(298, "KlangHaus"),
      at(330, "HiFi-Hof"),
      ad("Köln"),
      ad("Bonn"),
    ]);

    expect(only()).toMatchObject({
      moved: null,
      newOffers: 1,
      newAds: 2,
      adsFrom: null,
      hasTarget: true,
    });
  });

  it("are advertisements with the lowest of what they ask", () => {
    searched(on(4), [at(299)]);
    searched(on(5), [
      at(299),
      ad("Köln", 220),
      ad("Bonn", 180),
      ad("Ulm"),
      // Above the target.
      ad("Jena", 350),
    ]);

    const entry = only();
    expect(entry.newAds).toBe(3);
    expect(normalizeSpaces(entry.adsFrom!.formatted)).toBe("180,00 €");
  });

  it("are none once they are gone again", () => {
    searched(on(4), [at(299)]);
    searched(on(5), [at(299), at(298, "KlangHaus")]);
    searched(on(5, 18), [at(299)]);

    expect(news()).toEqual([]);
  });

  it("are not every offer there is, on the first day", () => {
    searched(on(5), []);
    searched(on(5, 18), [at(299), ad("Köln")]);

    expect(news()).toEqual([]);
  });
});

describe("no news", () => {
  it("without anything to compare with", () => {
    searched(on(5), [at(299)]);

    expect(news()).toEqual([]);
  });

  it("when nothing was searched for more than a week", () => {
    searched(on(4), [at(349)]);
    searched(on(5), [at(329)]);

    expect(news(on(13))).toHaveLength(1);
    expect(news(on(14))).toEqual([]);
  });

  it("about what is paused or bought", () => {
    searched(on(4), [at(349)]);
    searched(on(5), [at(329)]);

    setStatus(ctx.db, productId, "paused");
    expect(news()).toEqual([]);
    markBought(ctx.db, productId, { price: 329, from: "TonWerk" });
    expect(news()).toEqual([]);
  });
});

it("puts what is good news first", () => {
  const product = (title: string) =>
    track(ctx.db, validateSpec({ ...headphones, title }));
  const dearer = product("A teurer");
  const ads = product("B Anzeige");
  const fresh = product("C neu");
  const cheaper = product("D günstiger");

  for (const id of [dearer, ads, fresh, cheaper]) {
    searched(on(4), [at(299)], id);
  }
  searched(on(5), [at(349)], dearer);
  searched(on(5), [at(299), ad("Köln")], ads);
  searched(on(5), [at(299), at(298, "KlangHaus")], fresh);
  searched(on(5), [at(249)], cheaper);

  expect(news().map(({ title }) => title)).toEqual([
    "D günstiger",
    "C neu",
    "B Anzeige",
    "A teurer",
  ]);
});
