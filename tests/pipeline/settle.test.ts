/** What is on record is judged by today's rules, each entry by what it says. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  acceptOffer,
  confirmReviewItem,
  disregardPricePoint,
} from "../../src/db/decisions";
import { markBought, updateSpec } from "../../src/db/mutations";
import { retireUnseen, selectOffers } from "../../src/db/offers";
import { selectPriceHistory } from "../../src/db/queries";
import {
  offers,
  pricePoints,
  products,
  reviewItems,
  RULED_OUT,
} from "../../src/db/schema";
import { settle, settleAll } from "../../src/lib/pipeline/settle";
import { readStanding } from "../../src/lib/pipeline/situation";
import { toMinorUnits } from "../../src/lib/price/money";
import { serializeCandidate } from "../../src/lib/review/candidate";
import { validateSpec } from "../../src/lib/spec";
import { createTempDatabase, type TempDatabase } from "../db/helpers";
import {
  aPage,
  aReading,
  euroOffer,
  find,
  onRecord,
  track,
} from "../helpers/finds";

const headphones = validateSpec({
  type: "concrete",
  title: "Sony WH-1000XM5",
  category: "Kopfhörer",
  condition: "new",
  priceThreshold: { scope: "total", amount: 250 },
  searchQueries: ["Sony WH-1000XM5"],
  matchRules: { mustInclude: ["WH-1000XM5"] },
});

const DAY = 24 * 60 * 60 * 1000;
const MONDAY = new Date("2027-01-04T06:00:00Z");
const daysLater = (days: number) => new Date(MONDAY.getTime() + days * DAY);

let ctx: TempDatabase;
let productId: number;

beforeEach(() => {
  ctx = createTempDatabase();
  productId = track(ctx.db, headphones);
});
afterEach(() => {
  ctx.cleanup();
});

const settleAgain = (now = new Date()) =>
  ctx.db.transaction((tx) => settle(tx, readStanding(tx, productId)!, now));
const prices = () =>
  selectPriceHistory(ctx.db, productId).map(({ price }) => price / 100);
const titles = () =>
  selectOffers(ctx.db, productId).map(({ offer }) => offer.rawTitle);
const points = () => ctx.db.select().from(pricePoints).all();
const questions = () => ctx.db.select().from(reviewItems).all();

const fits = euroOffer("Sony WH-1000XM5 schwarz", 239);

// ---------------------------------------------------------------------------

it("changes nothing when it is done a second time", () => {
  find(
    ctx.db,
    productId,
    [
      fits,
      euroOffer("Tasche für WH-1000XM5", 19),
      euroOffer("Sony WH-1000XM5 2er Set (3 Stück)", 199),
    ],
    MONDAY,
  );
  const before = [ctx.db.select().from(offers).all(), points(), questions()];

  expect(settleAgain(MONDAY)).toMatchObject({ pricePoints: 0, questions: 0 });
  expect([ctx.db.select().from(offers).all(), points(), questions()]).toEqual(
    before,
  );
});

describe("a measurement from an earlier day", () => {
  it("is judged by what stood there then, not by what stands there now", () => {
    // The last new one is sold, and a used one takes its place behind the same
    // address. Yesterday's price was right all the same.
    find(ctx.db, productId, [fits], MONDAY);
    find(
      ctx.db,
      productId,
      [{ ...fits, price: 149, secondHand: true }],
      daysLater(1),
    );

    expect(onRecord(ctx.db, productId, fits.rawTitle).verdict).toBe("rejected");
    expect(prices()).toEqual([239]);
  });

  it("is not judged by the page of what stands there under another title", () => {
    const next = {
      ...fits,
      rawTitle: "Sony WH-1000XM5",
      price: 149,
      page: aPage({ title: "Sony WH-1000XM5 gebraucht" }),
    };
    find(ctx.db, productId, [fits], MONDAY);
    find(ctx.db, productId, [next], daysLater(1));

    expect(onRecord(ctx.db, productId, next.rawTitle).verdict).toBe("rejected");
    expect(prices()).toEqual([239]);
  });

  it("stays withdrawn when the user withdrew it, whatever the rules say", () => {
    find(ctx.db, productId, [fits], MONDAY);
    disregardPricePoint(
      ctx.db,
      productId,
      points()[0]!.id,
      "implausible-price",
    );

    settleAgain();
    expect(prices()).toEqual([]);
    expect(points()[0]?.disregardedReason).toBe("implausible-price");
  });

  it("is left alone where nothing is known to judge it by", () => {
    // Written before titles and counts were kept.
    ctx.db
      .insert(pricePoints)
      .values([
        { productId, timestamp: MONDAY, price: toMinorUnits(260) },
        {
          productId,
          timestamp: MONDAY,
          price: toMinorUnits(255),
          rawTitle: "Kopfhörer",
        },
      ])
      .run();

    settleAgain();
    expect(points().map(({ disregardedAt }) => disregardedAt)).toEqual([
      null,
      null,
    ]);
  });

  it("goes by a rule that has come since, and comes back with it", () => {
    find(ctx.db, productId, [fits], MONDAY);
    const rule = (mustExclude: string[]) =>
      updateSpec(ctx.db, productId, {
        matchRules: { ...headphones.matchRules, mustExclude },
      });

    rule(["schwarz"]);
    expect(points()[0]?.disregardedReason).toBe(RULED_OUT);
    rule([]);
    expect(points()[0]).toMatchObject({
      disregardedAt: null,
      disregardedReason: null,
    });
  });
});

it("asks about an unclear offer once its price comes near the target", () => {
  // The target is 250 €.
  const unclear = (price: number): Parameters<typeof find>[2] => [
    [fits, aReading()],
    [
      euroOffer("Sony WH-1000XM5 Restposten", price),
      aReading({ fits: "unsure", reason: "Nennt den Zustand nicht." }),
    ],
  ];

  expect(find(ctx.db, productId, unclear(390), MONDAY).questions).toBe(0);
  expect(find(ctx.db, productId, unclear(360), daysLater(1)).questions).toBe(1);
  expect(questions()).toMatchObject([
    { status: "open", question: "Nennt den Zustand nicht." },
  ]);
  // And takes it back when it gets dearer again.
  find(ctx.db, productId, unclear(390), daysLater(2));
  expect(questions()).toEqual([]);
});

it("says so in the question once the page was of no help either", () => {
  const tyres = track(
    ctx.db,
    validateSpec({
      type: "category",
      title: "Winterreifen 205/55 R16",
      category: "Winterreifen",
      requiredAttributes: { size: "205/55 R16" },
      searchQueries: ["Winterreifen 205/55 R16"],
    }),
  );
  const silent = euroOffer("Norda Winterreifen", 90);

  find(ctx.db, tyres, [silent], MONDAY);
  const [asked] = questions();
  expect(asked?.question).toMatch(/^Der Titel sagt nichts zu „Größe“/);

  const again = [{ ...silent, page: aPage() }];
  expect(find(ctx.db, tyres, again, daysLater(1)).questions).toBe(0);
  expect(questions()).toMatchObject([
    {
      id: asked!.id,
      question: expect.stringMatching(/^Weder der Titel noch die Seite/),
    },
  ]);
});

describe("a price far below what the others ask", () => {
  const others = [239, 245, 249, 255, 260].map((price, index) =>
    euroOffer(`Sony WH-1000XM5 Shop ${index}`, price),
  );
  // Judged by the target of 250 € alone it may cost 37,50 €.
  const odd = euroOffer("Sony WH-1000XM5 Sonderposten", 45);
  const ofTheOdd = () => onRecord(ctx.db, productId, odd.rawTitle);

  it("is not believed, and neither is what was measured of it before", () => {
    // On the first day nobody knows yet what is usual.
    find(ctx.db, productId, [odd], MONDAY);
    expect(prices()).toEqual([45]);

    find(ctx.db, productId, [odd, ...others], daysLater(1));
    expect(ofTheOdd()).toMatchObject({ verdict: "rejected", rule: "price" });
    expect(Math.min(...prices())).toBe(239);

    // Another search brings another selection, and nothing changes with it.
    find(ctx.db, productId, [odd, others[0]!], daysLater(2));
    expect(ofTheOdd().verdict).toBe("rejected");
    expect(settleAgain(daysLater(2)).pricePoints).toBe(0);
    expect(Math.min(...prices())).toBe(239);
  });

  it("counts where the user says that it is the product all the same", () => {
    find(ctx.db, productId, [odd, ...others], MONDAY);
    acceptOffer(ctx.db, productId, ofTheOdd().id, undefined, MONDAY);
    expect(ofTheOdd().verdict).toBe("match");
    expect(prices()).toContain(45);

    find(ctx.db, productId, [odd, ...others], daysLater(1));
    expect(ofTheOdd().verdict).toBe("match");
  });
});

describe("a new version with other rules", () => {
  /** As an older version left it: what does not fit counts as the price. */
  const wronglyMeasured = (id: number) => {
    find(ctx.db, id, [euroOffer("Tasche für WH-1000XM5", 59)], MONDAY);
    ctx.db
      .insert(pricePoints)
      .values({
        productId: id,
        timestamp: MONDAY,
        price: toMinorUnits(59),
        rawTitle: "Tasche für WH-1000XM5",
        bundleCount: 1,
      })
      .run();
  };

  it("applies them to what is on record, without a search", () => {
    wronglyMeasured(productId);
    expect(prices()).toEqual([59]);

    expect(settleAll(ctx.db)).toEqual([]);
    expect(prices()).toEqual([]);
    expect(points()[0]?.disregardedReason).toBe(RULED_OUT);
  });

  it("leaves alone what was bought, and names what it cannot read", () => {
    wronglyMeasured(productId);
    markBought(ctx.db, productId, { price: null, from: null });
    ctx.db
      .insert(products)
      .values({ title: "Unlesbar", type: "concrete", specJson: "{}" })
      .run();
    const other = track(ctx.db, headphones);
    wronglyMeasured(other);

    const [problem, ...more] = settleAll(ctx.db);
    expect(problem).toMatch(/^Unlesbar: /);
    expect(more).toEqual([]);
    expect(prices()).toEqual([59]);
    expect(selectPriceHistory(ctx.db, other)).toEqual([]);
  });
});

describe("offers that are gone", () => {
  const never = euroOffer("Sony WH-1000XM5 Ersatzpolster", 19);
  const gone = () =>
    ctx.db.transaction((tx) =>
      retireUnseen(tx, productId, new Set(["shopping"]), daysLater(1)),
    );

  it("are forgotten after two months, unless a price was measured", () => {
    find(ctx.db, productId, [fits, never], MONDAY);
    gone();

    settleAgain(daysLater(60));
    expect(titles()).toEqual([fits.rawTitle, never.rawTitle]);

    // What a measurement was made of is still told on the page of the product.
    settleAgain(daysLater(61));
    expect(titles()).toEqual([fits.rawTitle]);
  });

  it("are kept as long as they are still being found", () => {
    find(ctx.db, productId, [never], MONDAY);

    settleAgain(daysLater(300));
    expect(titles()).toEqual([never.rawTitle]);
  });
});

describe("a question from before offers were kept", () => {
  const asked = {
    title: "Sony WH-1000XM5 2er Set (3 Stück)",
    price: 199,
    currency: "EUR",
    merchant: "Klangwelt",
    url: "https://klangwelt.example/wh-1000xm5",
    secondHand: false,
  };

  beforeEach(() => {
    ctx.db
      .insert(reviewItems)
      .values({
        productId,
        candidateJson: serializeCandidate(asked),
        question: "Wie viele Stück deckt der Preis ab?",
        status: "open",
        createdAt: MONDAY,
      })
      .run();
  });

  it("puts its offer on record, from the day it was asked", () => {
    settleAgain();

    expect(onRecord(ctx.db, productId, asked.title)).toMatchObject({
      verdict: "question",
      firstSeen: MONDAY,
      offer: { price: 199, merchant: "Klangwelt", url: asked.url },
    });
    // The same question still, now with a reason that can be compared.
    expect(questions()).toHaveLength(1);
    expect(questions()[0]).toMatchObject({
      status: "open",
      reasonRule: "unresolved-unit",
    });
  });

  it("can be answered like any other", () => {
    const [question] = questions();
    confirmReviewItem(ctx.db, question!.id, { bundleCount: 1 });

    expect(questions()[0]?.decision).toBe("confirmed");
    // Measured on the day it was seen, not on the day it was answered.
    expect(points()).toMatchObject([{ price: 19900, timestamp: MONDAY }]);
  });
});
