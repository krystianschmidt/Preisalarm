import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  confirmReviewItem,
  excludeOffer,
  rejectReviewItems,
  reopenReviewItems,
  resetOffer,
} from "../../src/db/decisions";
import { selectOffers } from "../../src/db/offers";
import { closeRun, openRun } from "../../src/db/runs";
import {
  alerts,
  matches,
  pricePoints,
  products,
  reviewItems,
} from "../../src/db/schema";
import type { OfferReader } from "../../src/lib/assistant/read-offers";
import { parseUncertainReason } from "../../src/lib/match/reason";
import {
  runPipeline,
  runPipelineForProduct,
  type PipelineDeps,
} from "../../src/lib/pipeline/run";
import { toMinorUnits } from "../../src/lib/price/money";
import { anOffer, type RawOffer } from "../../src/lib/search/offer";
import {
  SerpApiQuotaExhaustedError,
  SerpApiResponseError,
} from "../../src/lib/search/serpapi";
import type { Sources } from "../../src/lib/search/sources";
import { serializeSpec, validateSpec } from "../../src/lib/spec";
import { createTempDatabase, type TempDatabase } from "../db/helpers";
import { aProductPage, aReading, euroOffer } from "../helpers/finds";
import { sourcesWith } from "../helpers/sources";

const CORPUS = join(
  resolve(dirname(fileURLToPath(import.meta.url)), "../.."),
  "fixtures",
  "offers",
);

interface CorpusEntry {
  rawTitle: string;
  price: number;
  expect: { verdict: string; rule?: string };
}

const corpus = JSON.parse(
  readFileSync(join(CORPUS, "tyre-offers.json"), "utf8"),
) as CorpusEntry[];

/** Corpus entry to the shape a search returns. */
const toOffer = ({ rawTitle, price }: CorpusEntry, index: number): RawOffer =>
  anOffer({
    rawTitle,
    price,
    currency: "EUR",
    merchant: "ReifenDirekt",
    url: `https://example.test/offer/${index}`,
  });

function offersWithVerdict(verdict: string): RawOffer[] {
  return corpus
    .map(toOffer)
    .filter((_, index) => corpus[index]?.expect.verdict === verdict);
}

const TITLE = "4x Continental WinterContact TS860 205/55 R16 91H";
/** The same tyre, without a word about how many the price covers. */
const UNCLEAR = "Continental WinterContact TS860 205/55 R16 91H";

/** An offer the tyre specification accepts, at a chosen price. */
const tyreOffer = (
  price: number | null,
  merchant = "Reifen24",
  facts: Partial<RawOffer> = {},
): RawOffer =>
  anOffer({
    rawTitle: TITLE,
    price,
    currency: "EUR",
    merchant,
    url: `https://example.test/${merchant.toLowerCase()}`,
    ...facts,
  });

const tyreSpec = validateSpec({
  type: "category",
  title: "Winterreifen 205/55 R16",
  category: "Winterreifen",
  requiredAttributes: { size: "205/55 R16", season: "winter" },
  brandAllowlist: ["Continental", "Michelin", "Goodyear"],
  quantity: 4,
  condition: "new",
  priceThreshold: { scope: "total", amount: 480 },
  searchQueries: ["Winterreifen 205/55 R16 Continental"],
  matchRules: { mustInclude: ["205/55", "R16"], mustMatchBrand: true },
});

const threeQueries = validateSpec({
  ...tyreSpec,
  searchQueries: ["eins", "zwei", "drei"],
});

/** Accepts every notification without a network, so delivery is never the news. */
const quietDelivery = {
  env: { NTFY_TOPIC: "test-topic", NTFY_SERVER: "https://ntfy.test" },
  fetch: (async () =>
    new Response("ok", { status: 200 })) as unknown as typeof fetch,
};

type Shopping = readonly RawOffer[] | Sources["shopping"];

/** What Google Shopping answers. No other source is asked unless a test says so. */
function deps(
  shopping: Shopping,
  overrides: Partial<PipelineDeps> = {},
): PipelineDeps {
  return {
    sources: sourcesWith({
      shopping:
        typeof shopping === "function"
          ? shopping
          : () => Promise.resolve([...shopping]),
    }),
    ...quietDelivery,
    ...overrides,
  };
}

const DAY_MS = 86_400_000;

let ctx: TempDatabase;

beforeEach(() => {
  ctx = createTempDatabase();
  vi.useFakeTimers({
    toFake: ["Date"],
    now: new Date("2026-12-01T06:00:00Z"),
  });
});
afterEach(() => {
  vi.useRealTimers();
  ctx.cleanup();
});

function insertProduct(spec = tyreSpec, overrides = {}) {
  return ctx.db
    .insert(products)
    .values({
      title: spec.title,
      type: spec.type,
      specJson: serializeSpec(spec),
      thresholdAmount: spec.priceThreshold
        ? toMinorUnits(spec.priceThreshold.amount)
        : null,
      thresholdScope: spec.priceThreshold?.scope ?? null,
      createdAt: new Date(),
      ...overrides,
    })
    .returning()
    .get();
}

type Product = ReturnType<typeof insertProduct>;

/** Searches for one product, a day after whatever happened last. */
function runNextDay(
  product: Product,
  shopping: Shopping,
  overrides?: Partial<PipelineDeps>,
) {
  vi.setSystemTime(Date.now() + DAY_MS);
  return runPipelineForProduct(ctx.db, product, deps(shopping, overrides));
}

const rows = {
  pricePoints: () => ctx.db.select().from(pricePoints).all(),
  matches: () => ctx.db.select().from(matches).all(),
  reviews: () => ctx.db.select().from(reviewItems).all(),
  open: () => rows.reviews().filter(({ status }) => status === "open"),
  alerts: () => ctx.db.select().from(alerts).all(),
};

/** What is on record about a product's offers, by title. */
const onRecord = ({ id }: Product) =>
  Object.fromEntries(
    selectOffers(ctx.db, id).map(({ offer, verdict, isCurrent }) => [
      offer.rawTitle,
      isCurrent ? verdict : "gone",
    ]),
  );

/** Makes the database refuse one product's rows, the way a full disk would. */
function refuseInserts(table: "price_points" | "alerts", productId: number) {
  ctx.sqlite.exec(
    `CREATE TRIGGER refuse BEFORE INSERT ON ${table}
     WHEN NEW.product_id = ${productId}
     BEGIN SELECT RAISE(ABORT, 'kein Platz'); END`,
  );
}

// ---------------------------------------------------------------------------
// End to end
// ---------------------------------------------------------------------------

describe("the whole corpus through the whole pipeline", () => {
  it("measures what fits, asks about what is unclear, keeps the rest apart", async () => {
    const product = insertProduct();

    const summary = await runNextDay(product, corpus.map(toOffer));

    const expected = (verdict: string) => offersWithVerdict(verdict).length;
    expect(summary).toMatchObject({
      offersSeen: corpus.length,
      pricePointsCreated: expected("accept"),
      matchesRecorded: expected("accept"),
      reviewItemsCreated: expected("uncertain"),
    });
    expect(rows.pricePoints()).toHaveLength(expected("accept"));
    expect(rows.reviews()).toHaveLength(expected("uncertain"));

    // Kept with the reason, so they can be looked at and taken in after all.
    const rejected = selectOffers(ctx.db, product.id).filter(
      ({ verdict }) => verdict === "rejected",
    );
    expect(rejected).toHaveLength(expected("reject"));
    for (const { reason, offer } of rejected) {
      expect.soft(reason, offer.rawTitle).not.toBeNull();
    }
  });

  it("stores the reason of a question as well as its wording", async () => {
    await runNextDay(insertProduct(), offersWithVerdict("uncertain"));

    for (const row of rows.reviews()) {
      expect(row.question.length).toBeGreaterThan(10);
      // Prose cannot be grouped or compared.
      expect(
        parseUncertainReason(row.reasonRule, row.reasonDetail),
      ).not.toBeNull();
    }
  });

  it("stores the bundle count the offer was judged with", async () => {
    await runNextDay(insertProduct(), [tyreOffer(498)]);

    expect(rows.pricePoints()[0]).toMatchObject({
      bundleCount: 4,
      unresolvedReason: null,
    });
  });

  it("measures what has to be paid, shipping included", async () => {
    await runNextDay(insertProduct(), [
      tyreOffer(460, "Reifen24", { shipping: 19.9 }),
    ]);

    expect(rows.pricePoints()[0]).toMatchObject({
      price: 47_990,
      shipping: 1_990,
    });
  });

  it("adds a measurement with every run", async () => {
    // The whole point of a price history.
    const product = insertProduct();

    await runNextDay(product, [tyreOffer(498)]);
    await runNextDay(product, [tyreOffer(498)]);

    expect(rows.pricePoints()).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// Questions
// ---------------------------------------------------------------------------

describe("the same question is not asked twice", () => {
  const unclear = () => [tyreOffer(470, "Reifen24", { rawTitle: UNCLEAR })];

  it("keeps one open, however often the offer turns up", async () => {
    const product = insertProduct(threeQueries);

    await runNextDay(product, unclear());
    await runNextDay(product, unclear());

    expect(rows.reviews()).toHaveLength(1);
  });

  it("does so without an address as well", async () => {
    // There was nothing to compare by, so three queries asked three times and
    // the next day asked three times more.
    const product = insertProduct(threeQueries);
    const search = unclear().map((offer) => ({ ...offer, url: null }));

    await runNextDay(product, search);
    await runNextDay(product, search);

    expect(rows.reviews()).toHaveLength(1);
  });

  it("does not ask again once it was answered", async () => {
    // Answering leaves no open item. Compared with those alone, the queue
    // would refill the faster the more diligently it is worked through.
    const product = insertProduct();

    await runNextDay(product, unclear());
    expect(rejectReviewItems(ctx.db, [rows.reviews()[0]!.id])).toEqual({
      ok: true,
    });
    const later = await runNextDay(product, unclear());

    expect(rows.reviews()).toHaveLength(1);
    expect(rows.pricePoints()).toHaveLength(0);
    expect(later.perProduct[0]).toMatchObject({
      offersDecided: 1,
      offersRejected: 0,
    });
  });

  it("goes on measuring what was confirmed, by the count that was given", async () => {
    // Silencing the question alone would open a gap in the price history that
    // starts on the day the user was helpful.
    const product = insertProduct();

    await runNextDay(product, unclear());
    confirmReviewItem(ctx.db, rows.reviews()[0]!.id, { bundleCount: 2 });
    await runNextDay(product, unclear());

    expect(rows.pricePoints().map(({ bundleCount }) => bundleCount)).toEqual([
      2, 2,
    ]);
    expect(rows.reviews()).toHaveLength(1);
  });

  it("drops the question with the offer", async () => {
    const product = insertProduct();

    await runNextDay(product, unclear());
    await runNextDay(product, []);

    expect(rows.reviews()).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// A known offer is checked again
// ---------------------------------------------------------------------------

describe("an offer already on record", () => {
  it("is not measured at a price nobody would believe", async () => {
    // Judged on the first day only, a price of 30 € for four tyres went into
    // the history and out as an alert.
    const product = insertProduct();

    await runNextDay(product, [tyreOffer(498)]);
    const later = await runNextDay(product, [tyreOffer(30)]);

    expect(rows.pricePoints()).toHaveLength(1);
    expect(later.perProduct[0]?.rejections).toMatchObject([
      { rule: "price", count: 1 },
    ]);
    expect(rows.alerts()).toHaveLength(0);
  });

  it("is asked about once its unit is no longer clear", async () => {
    const product = insertProduct();

    await runNextDay(product, [tyreOffer(498)]);
    await runNextDay(product, [
      tyreOffer(498, "Reifen24", { rawTitle: UNCLEAR }),
    ]);

    expect(rows.pricePoints()).toHaveLength(1);
    expect(rows.open()).toHaveLength(1);
  });

  it("is simply not measured on a day it shows no price", async () => {
    const product = insertProduct();

    await runNextDay(product, [tyreOffer(498)]);
    await runNextDay(product, [tyreOffer(null)]);

    expect(rows.pricePoints()).toHaveLength(1);
    expect(rows.reviews()).toHaveLength(0);
  });

  it("is dropped when a confirmed one turns into something else", async () => {
    // The confirmation answered what the title left open. It did not promise
    // that whatever appears on that page later is still the product.
    const product = insertProduct();
    const unclear = tyreOffer(498, "Reifen24", { rawTitle: UNCLEAR });

    await runNextDay(product, [unclear]);
    confirmReviewItem(ctx.db, rows.reviews()[0]!.id, { bundleCount: 4 });
    const later = await runNextDay(product, [{ ...unclear, secondHand: true }]);

    expect(rows.pricePoints()).toHaveLength(1);
    expect(later.perProduct[0]?.rejections).toMatchObject([
      { rule: "condition" },
    ]);
  });

  it("trusts a count in the title over the one the user once gave", async () => {
    // The answer was about a title that named none. One that says "2x" now is
    // the better witness, and reading it as four would halve its price.
    const product = insertProduct();

    await runNextDay(product, [
      tyreOffer(498, "Reifen24", { rawTitle: UNCLEAR }),
    ]);
    confirmReviewItem(ctx.db, rows.reviews()[0]!.id, { bundleCount: 4 });
    await runNextDay(product, [
      tyreOffer(250, "Reifen24", { rawTitle: `2x ${UNCLEAR}` }),
    ]);

    expect(rows.pricePoints().at(-1)?.bundleCount).toBe(2);
  });

  it("is known by its number when Google files it elsewhere", async () => {
    // The address contains the product an offer is filed under, and within an
    // hour that had changed for two of 38.
    const product = insertProduct();
    const filedUnder = (catalogue: number) => [
      tyreOffer(498, "Reifen24", {
        rawTitle: UNCLEAR,
        url:
          "https://www.google.de/search?ibp=oshop&q=Winterreifen" +
          `&prds=catalogid:${catalogue},headlineOfferDocid:7,pvt:hg`,
      }),
    ];

    await runNextDay(product, filedUnder(1));
    await runNextDay(product, filedUnder(2));
    expect(rows.reviews()).toHaveLength(1);

    const asked = [rows.reviews()[0]!.id];
    rejectReviewItems(ctx.db, asked);
    const later = await runNextDay(product, filedUnder(3));
    expect(later.perProduct[0]?.offersDecided).toBe(1);
    expect(rows.open()).toHaveLength(0);

    reopenReviewItems(ctx.db, asked);
    expect(rows.matches()).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// One measurement per offer per run
// ---------------------------------------------------------------------------

describe("an offer returned by several queries", () => {
  it("is measured once, and every repeat is counted", async () => {
    const summary = await runNextDay(insertProduct(threeQueries), [
      tyreOffer(498),
    ]);

    expect(rows.pricePoints()).toHaveLength(1);
    // The summary is the only evidence a scheduled run leaves: what was
    // written once must not be reported three times.
    expect(summary).toMatchObject({
      searchesUsed: 3,
      offersSeen: 3,
      duplicatesSkipped: 2,
      matchesRecorded: 1,
      pricePointsCreated: 1,
    });
  });

  it("is measured once although every search gives it another address", async () => {
    // Google's contains the search the offer was found with.
    const summary = await runNextDay(
      insertProduct(threeQueries),
      async (query) => [
        tyreOffer(498, "Reifen24", {
          url:
            `https://www.google.de/search?ibp=oshop&q=${query}` +
            "&prds=productid:2,headlineOfferDocid:3,pvt:hg",
        }),
      ],
    );

    expect(summary.offersSeen).toBe(3);
    expect(rows.pricePoints()).toHaveLength(1);
  });

  it("is told from others by its merchant, on a page they share", async () => {
    // The link leads to Google's page for the product. Treating the page as
    // the offer kept whichever price came first and dropped the cheaper one.
    const url = "https://www.google.com/shopping/product/123?gl=de";

    const summary = await runNextDay(insertProduct(), [
      tyreOffer(520, "Teuer", { url }),
      tyreOffer(459, "Günstig", { url }),
    ]);

    expect(rows.pricePoints().map((point) => point.source)).toEqual([
      "Teuer",
      "Günstig",
    ]);
    expect(summary.duplicatesSkipped).toBe(0);
  });

  it("is told from others by merchant and title where it has no address", async () => {
    const without = (merchant: string, rawTitle = TITLE) =>
      tyreOffer(498, merchant, { rawTitle, url: null });

    await runNextDay(insertProduct(threeQueries), [
      without("ReifenDirekt"),
      without("ReifenDirekt", "4x Michelin Alpin 6 205/55 R16 91H"),
      without("PneuStore"),
    ]);

    expect(rows.pricePoints()).toHaveLength(3);
  });
});

// ---------------------------------------------------------------------------
// The other places to look
// ---------------------------------------------------------------------------

describe("looking elsewhere than at Google Shopping", () => {
  const everywhere = validateSpec({
    ...tyreSpec,
    condition: "any",
    usedQuery: "Winterreifen 16 Zoll",
    sources: { ebay: true, classifieds: true, stores: true },
  });

  const page = (stores: RawOffer[]) => aProductPage({ title: TITLE, stores });

  it("asks with the words for used goods and in the wanted condition", async () => {
    const ebay = vi
      .fn<Sources["ebay"]>()
      .mockResolvedValue([
        tyreOffer(210, "eBay", { origin: "ebay", secondHand: true }),
      ]);
    const classifieds = vi.fn<Sources["classifieds"]>().mockResolvedValue([
      anOffer({
        origin: "classifieds",
        rawTitle: TITLE,
        merchant: "Kleinanzeigen",
        url: "https://anzeigen.example/1",
      }),
    ]);

    const product = insertProduct(everywhere);
    const summary = await runNextDay(product, [tyreOffer(498)], {
      sources: sourcesWith({
        shopping: async () => [tyreOffer(498)],
        ebay,
        classifieds,
      }),
    });

    expect(ebay).toHaveBeenCalledExactlyOnceWith({
      query: "Winterreifen 16 Zoll",
      condition: "any",
    });
    expect(classifieds).toHaveBeenCalledExactlyOnceWith("Winterreifen 16 Zoll");
    expect(summary).toMatchObject({ searchesUsed: 3, failures: [] });
    // An advertisement names no price, so it is on record and not measured.
    expect(rows.pricePoints().map(({ source }) => source)).toEqual([
      "Reifen24",
      "eBay",
    ]);
    expect(summary.matchesRecorded).toBe(2);
  });

  it("opens the page of the best offer and learns shops and shipping", async () => {
    const productPage = vi.fn<Sources["productPage"]>().mockResolvedValue(
      page([
        // Known from the search, without its shipping.
        tyreOffer(498, "Reifen24", {
          origin: "stores",
          shipping: 12,
          url: "https://reifen24.example/ts860",
        }),
        tyreOffer(471, "Pneuhaus", { origin: "stores", shipping: 0 }),
      ]),
    );

    const product = insertProduct(everywhere);
    const summary = await runNextDay(product, [], {
      sources: sourcesWith({
        shopping: async () => [
          tyreOffer(498, "Reifen24", { pageToken: "best" }),
          tyreOffer(560, "Teuer", { pageToken: "dear" }),
          // Cheaper and something else: its page is of no use.
          tyreOffer(380, "Falsch", {
            rawTitle: "4x Radzierblende 205/55 R16",
            pageToken: "wrong",
          }),
        ],
        ebay: async () => [],
        classifieds: async () => [],
        productPage,
      }),
    });

    expect(productPage).toHaveBeenCalledExactlyOnceWith("best");
    expect(summary).toMatchObject({ searchesUsed: 4, failures: [] });
    expect(
      rows.pricePoints().map(({ source, price }) => [source, price / 100]),
    ).toEqual([
      ["Reifen24", 510],
      ["Teuer", 560],
      ["Pneuhaus", 471],
    ]);
  });

  describe("shops on one page that word their titles differently", () => {
    const silent = "4x Michelin Winterreifen 205/55 R16";
    const listed = (rawTitle: string, price: number, merchant: string) =>
      tyreOffer(price, merchant, { origin: "stores", rawTitle });

    const modelsAfter = async (found: RawOffer[], stores: RawOffer[]) => {
      const product = insertProduct(everywhere);
      await runNextDay(product, [], {
        sources: sourcesWith({
          shopping: async () => found,
          ebay: async () => [],
          classifieds: async () => [],
          productPage: async () => page(stores),
        }),
      });
      return Object.fromEntries(
        selectOffers(ctx.db, product.id).map(({ offer, modelKey }) => [
          offer.merchant,
          modelKey,
        ]),
      );
    };

    const opened = tyreOffer(400, "Erster", {
      rawTitle: silent,
      pageToken: "best",
    });

    it("are one model, by the name one of them gives it", async () => {
      expect(
        await modelsAfter(
          [opened, tyreOffer(450, "Andere", { rawTitle: `${silent} 91H` })],
          [
            listed(`${silent} gut`, 410, "Zweiter"),
            listed("4x Michelin ALPIN7X 205/55 R16", 420, "Dritter"),
          ],
        ),
      ).toEqual({
        Erster: "ALPIN7X",
        Zweiter: "ALPIN7X",
        Dritter: "ALPIN7X",
        // Not on the page, so nobody has said what it is.
        Andere: null,
      });
    });

    it("go by the name at Google where none of them names it", async () => {
      expect(
        await modelsAfter([opened], [listed(`${silent} gut`, 410, "Zweiter")]),
      ).toEqual({ Erster: "TS860", Zweiter: "TS860" });
    });
  });

  it("opens the page most people have rated when it is one model", async () => {
    // That is where Google files the shops.
    const productPage = vi
      .fn<Sources["productPage"]>()
      .mockResolvedValue(page([]));
    const phone = validateSpec({
      type: "concrete",
      title: "Lumora Phone 7",
      category: "Smartphones",
      searchQueries: ["Lumora Phone 7"],
      sources: { stores: true },
      matchRules: { mustInclude: ["Phone 7"] },
    });
    const offer = (price: number, reviews: number, pageToken: string) =>
      anOffer({
        rawTitle: `Lumora Phone 7 ${price}`,
        price,
        currency: "EUR",
        merchant: `Händler ${price}`,
        reviews,
        rating: 4.5,
        pageToken,
      });

    await runNextDay(insertProduct(phone), [], {
      sources: sourcesWith({
        shopping: async () => [offer(499, 3, "few"), offer(549, 900, "many")],
        productPage,
      }),
    });

    expect(productPage).toHaveBeenCalledExactlyOnceWith("many");
  });

  it("opens no page when nothing fits", async () => {
    const spec = validateSpec({ ...tyreSpec, sources: { stores: true } });

    const summary = await runNextDay(
      insertProduct(spec),
      offersWithVerdict("reject").map((offer) => ({
        ...offer,
        pageToken: "any",
      })),
    );

    expect(summary).toMatchObject({ searchesUsed: 1, failures: [] });
  });

  it("names the place that did not answer and uses the others", async () => {
    const summary = await runNextDay(insertProduct(everywhere), [], {
      sources: sourcesWith({
        shopping: async () => [tyreOffer(498)],
        ebay: () => Promise.reject(new Error("HTTP 503")),
        classifieds: async () => [],
      }),
    });

    expect(summary.failures).toMatchObject([
      { query: "eBay: Winterreifen 16 Zoll", message: "HTTP 503" },
    ]);
    expect(rows.pricePoints()).toHaveLength(1);
  });

  it("takes what is gone off the page, unless its source did not answer", async () => {
    const product = insertProduct(everywhere);
    const used = { ...tyreOffer(210, "eBay"), rawTitle: `${TITLE} gebraucht` };
    const ad = anOffer({
      origin: "classifieds",
      rawTitle: "4x Goodyear 205/55 R16 Winterreifen",
      merchant: "Kleinanzeigen",
    });
    await runNextDay(product, [], {
      sources: sourcesWith({
        shopping: async () => [tyreOffer(498)],
        ebay: async () => [{ ...used, origin: "ebay" }],
        classifieds: async () => [ad],
      }),
    });
    expect(onRecord(product)).toEqual({
      [TITLE]: "match",
      [`${TITLE} gebraucht`]: "match",
      [ad.rawTitle]: "listed",
    });

    await runNextDay(product, [], {
      sources: sourcesWith({
        shopping: async () => [],
        ebay: () => Promise.reject(new Error("HTTP 503")),
        classifieds: async () => [],
      }),
    });

    expect(onRecord(product)).toEqual({
      [TITLE]: "gone",
      [`${TITLE} gebraucht`]: "match",
      [ad.rawTitle]: "gone",
    });
    // Still there, but nobody saw its price today.
    expect(rows.pricePoints()).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// The assistant
// ---------------------------------------------------------------------------

describe("what the assistant reads", () => {
  // No rule knows the word.
  const POSTER = "4x Continental Poster Winterreifen 205/55 R16";

  /** Says no to posters and yes to everything else. */
  const reader = () =>
    vi.fn<OfferReader>(async ({ offers }) => ({
      readings: new Map(
        offers.map((offer) => [
          offer,
          offer.rawTitle === POSTER
            ? aReading({ fits: "no", reason: "Das ist ein Poster." })
            : aReading({ brand: "Continental" }),
        ]),
      ),
      problem: null,
    }));

  const found = () => [
    tyreOffer(498),
    tyreOffer(120, "Druckhaus", { rawTitle: POSTER }),
  ];

  it("keeps out what the rules let through", async () => {
    const product = insertProduct();

    const without = await runNextDay(product, found());
    expect(without.pricePointsCreated).toBe(2);
    await runNextDay(product, found(), { read: reader() });

    expect(onRecord(product)).toEqual({
      [TITLE]: "match",
      [POSTER]: "rejected",
    });
    // The poster's earlier measurement is not a price of the tyres either.
    expect(
      rows
        .pricePoints()
        .filter(({ disregardedAt }) => disregardedAt === null)
        .map(({ source }) => source),
    ).toEqual(["Reifen24", "Reifen24"]);
  });

  it("is asked about each title once, and about none the rules turn away", async () => {
    const product = insertProduct();
    const read = reader();
    const offers = [...found(), ...offersWithVerdict("reject")];

    await runNextDay(product, offers, { read });
    expect(read).toHaveBeenCalledOnce();
    expect(
      read.mock.calls[0]![0].offers.map(({ rawTitle }) => rawTitle),
    ).toEqual([TITLE, POSTER]);

    await runNextDay(product, offers, { read });
    expect(read).toHaveBeenCalledOnce();
  });

  it("leaves the decision to the rules when it does not answer", async () => {
    const product = insertProduct();

    const summary = await runNextDay(product, found(), {
      read: async () => ({ readings: new Map(), problem: "HTTP 529" }),
    });

    expect(summary.pricePointsCreated).toBe(2);
    expect(summary.failures).toMatchObject([
      { message: "Die KI-Hilfe hat nicht alles gelesen: HTTP 529" },
    ]);
  });
});

// ---------------------------------------------------------------------------
// The page of an offer
// ---------------------------------------------------------------------------

describe("what a title leaves open and the page of the offer says", () => {
  const cards = validateSpec({
    type: "category",
    title: "Grafikkarte ab 12 GB",
    category: "Grafikkarten",
    priceThreshold: { scope: "total", amount: 500 },
    searchQueries: ["Grafikkarte 12 GB"],
    matchRules: { mustInclude: ["Norda"] },
  });
  const withStores = validateSpec({ ...cards, sources: { stores: true } });

  const card = (rawTitle: string, price: number): RawOffer =>
    euroOffer(rawTitle, price, { merchant: rawTitle, pageToken: rawTitle });

  /** What each page says about the memory. Nothing where none is given. */
  const pagesSaying = (memory: Record<string, string>) =>
    vi.fn<Sources["productPage"]>(async (token) => {
      const value = memory[token];
      return aProductPage({
        title: "Grafikkarte",
        facts: value === undefined ? [] : [{ name: "Speicher", value }],
      });
    });
  const noPage = sourcesWith({}).productPage;

  /** Goes by the memory on the page, or else by the one in the title. */
  const read: OfferReader = async ({ offers }) => ({
    readings: new Map(
      offers.map((offer) => {
        const said = offer.page?.facts[0]?.value ?? offer.rawTitle;
        return [
          offer,
          said.includes("12 GB")
            ? aReading()
            : said.includes("8 GB")
              ? aReading({ fits: "no", reason: "Hat nur 8 GB." })
              : aReading({ fits: "unsure", reason: "Speicher offen." }),
        ];
      }),
    ),
    problem: null,
  });

  const search = (
    product: Product,
    shopping: RawOffer[],
    productPage: Sources["productPage"],
    overrides: Partial<PipelineDeps> = {},
  ) =>
    runNextDay(product, [], {
      sources: sourcesWith({ shopping: async () => shopping, productPage }),
      read,
      maxPages: 10,
      ...overrides,
    });

  it("is looked up before anybody is asked, and for the cheapest offer", async () => {
    const product = insertProduct(cards);
    const productPage = pagesSaying({
      "Norda Uno": "12 GB",
      "Norda Due": "8 GB",
      "Norda Tre 12 GB": "12 GB",
    });

    const summary = await search(
      product,
      [
        card("Norda Tre 12 GB", 430),
        card("Norda Uno", 480),
        card("Norda Due", 450),
        // Neither unclear nor the cheapest.
        card("Norda Quattro 12 GB", 470),
      ],
      productPage,
    );

    expect(productPage.mock.calls.flat()).toEqual([
      "Norda Due",
      "Norda Uno",
      "Norda Tre 12 GB",
    ]);
    expect(summary).toMatchObject({
      searchesUsed: 4,
      pagesOpened: 3,
      reviewItemsCreated: 0,
      failures: [],
    });
    expect(onRecord(product)).toEqual({
      "Norda Uno": "match",
      "Norda Due": "rejected",
      "Norda Tre 12 GB": "match",
      "Norda Quattro 12 GB": "match",
    });
  });

  it.each([
    ["says nothing about it", pagesSaying({})],
    ["is not there", vi.fn(async () => null)],
  ])(
    "is asked about where the page %s, and looked up once",
    async (_, page) => {
      const product = insertProduct(cards);

      await search(product, [card("Norda Uno", 480)], page);
      expect(rows.open()).toMatchObject([{ question: "Speicher offen." }]);

      await search(product, [card("Norda Uno", 470)], page);
      expect(page).toHaveBeenCalledOnce();
      expect(rows.open()).toHaveLength(1);
    },
  );

  it.each([{ maxPages: 0 }, { maxSearches: 1 }])(
    "is asked about where no page may be opened: %o",
    async (limit) => {
      expect(
        await search(
          insertProduct(cards),
          [card("Norda Uno", 480)],
          noPage,
          limit,
        ),
      ).toMatchObject({
        searchesUsed: 1,
        pagesOpened: 0,
        reviewItemsCreated: 1,
        budgetExhausted: false,
        failures: [],
      });
    },
  );

  it("is looked up within one limit for the whole run", async () => {
    insertProduct(cards);
    insertProduct(cards);

    const summary = await runPipeline(ctx.db, {
      ...deps([]),
      sources: sourcesWith({
        shopping: async () => [card("Norda Uno", 480)],
        productPage: pagesSaying({ "Norda Uno": "12 GB" }),
      }),
      read,
      maxPages: 1,
    });

    expect(summary).toMatchObject({
      searchesUsed: 3,
      pagesOpened: 1,
      pricePointsCreated: 1,
      reviewItemsCreated: 1,
    });
  });

  it("is looked up the next time where the page does not answer", async () => {
    const product = insertProduct(cards);

    expect(
      await search(product, [card("Norda Uno", 480)], () =>
        Promise.reject(new Error("HTTP 503")),
      ),
    ).toMatchObject({
      pagesOpened: 0,
      reviewItemsCreated: 1,
      failures: [{ query: "Angebotsseite", message: "HTTP 503" }],
    });

    await search(
      product,
      [card("Norda Uno", 480)],
      pagesSaying({ "Norda Uno": "12 GB" }),
    );
    expect(onRecord(product)).toEqual({ "Norda Uno": "match" });
    expect(rows.open()).toEqual([]);
  });

  it("comes with the shops, and the page is opened once for both", async () => {
    const product = insertProduct(withStores);
    const productPage = vi.fn(async () =>
      aProductPage({
        title: "Norda Uno",
        facts: [{ name: "Speicher", value: "12 GB" }],
        stores: [
          euroOffer("Norda Uno im Karton", 465, {
            origin: "stores",
            merchant: "Andere",
          }),
        ],
      }),
    );

    const summary = await search(
      product,
      [card("Norda Uno", 480)],
      productPage,
    );

    expect(productPage).toHaveBeenCalledOnce();
    expect(summary).toMatchObject({ searchesUsed: 2, pagesOpened: 1 });
    // The other shop's title leaves it open as well, and it is on that page.
    expect(onRecord(product)).toEqual({
      "Norda Uno": "match",
      "Norda Uno im Karton": "match",
    });
  });

  it("is read off the page with the shops even where none may be opened", async () => {
    const product = insertProduct(withStores);
    const uno = card("Norda Uno", 480);
    const productPage = vi.fn(async () =>
      aProductPage({
        title: "Norda",
        facts: [{ name: "Speicher", value: "12 GB" }],
        stores: [{ ...uno, origin: "stores" }],
      }),
    );

    const summary = await search(
      product,
      [card("Norda Tre 12 GB", 430), uno],
      productPage,
      { maxPages: 0 },
    );

    expect(productPage).toHaveBeenCalledExactlyOnceWith("Norda Tre 12 GB");
    expect(summary).toMatchObject({ searchesUsed: 2, pagesOpened: 0 });
    expect(onRecord(product)).toEqual({
      "Norda Tre 12 GB": "match",
      "Norda Uno": "match",
    });
  });

  it("counts for the cheapest before its price does", async () => {
    const product = insertProduct(cards);
    const delivery = recordingDelivery();
    const productPage = pagesSaying({
      "Norda Uno 12 GB": "8 GB",
      "Norda Due 12 GB": "12 GB",
    });

    await search(
      product,
      [
        card("Norda Uno 12 GB", 300),
        card("Norda Due 12 GB", 420),
        card("Norda Tre 12 GB", 430),
      ],
      productPage,
      { fetch: delivery.fetch },
    );

    expect(productPage.mock.calls.flat()).toEqual([
      "Norda Uno 12 GB",
      "Norda Due 12 GB",
    ]);
    expect(onRecord(product)).toEqual({
      "Norda Uno 12 GB": "rejected",
      "Norda Due 12 GB": "match",
      "Norda Tre 12 GB": "match",
    });
    expect(delivery.sent).toHaveLength(1);
    expect(delivery.sent[0]).toContain("420,00");
  });

  it("is looked up for three of the cheapest at most", async () => {
    const offers = [1, 2, 3, 4, 5].map((number) =>
      card(`Norda ${number}000 12 GB`, 300 + number),
    );
    const productPage = pagesSaying(
      Object.fromEntries(offers.map(({ rawTitle }) => [rawTitle, "8 GB"])),
    );

    await search(insertProduct(cards), offers, productPage);

    expect(productPage.mock.calls.flat()).toEqual(
      offers.slice(0, 3).map(({ rawTitle }) => rawTitle),
    );
  });

  it("is not looked up against the word of the user", async () => {
    const product = insertProduct(cards);
    await search(product, [card("Norda Uno", 480)], noPage, { maxPages: 0 });
    confirmReviewItem(ctx.db, rows.reviews()[0]!.id);

    expect(
      await search(product, [card("Norda Uno", 480)], noPage),
    ).toMatchObject({ pagesOpened: 0, pricePointsCreated: 1, failures: [] });
  });

  it("is not looked up where only the rules have judged", async () => {
    // They found what they ask for, and nobody would read the page.
    expect(
      await search(insertProduct(cards), [card("Norda Uno", 480)], noPage, {
        read: undefined,
      }),
    ).toMatchObject({ pagesOpened: 0, pricePointsCreated: 1, failures: [] });
  });
});

// ---------------------------------------------------------------------------
// Failure isolation
// ---------------------------------------------------------------------------

describe("a failure is contained to the smallest scope that failed", () => {
  it("keeps the other queries running when one fails", async () => {
    const summary = await runNextDay(
      insertProduct(threeQueries),
      async (query) => {
        if (query === "zwei") throw new Error("Anbieter nicht erreichbar");
        return [tyreOffer(498)];
      },
    );

    // A failed search costs nothing with the provider, and one that was never
    // sent — a missing key — costs nothing either. The figure is shown as a
    // lower bound, so it may only hold what was certainly spent.
    expect(summary).toMatchObject({
      searchesUsed: 2,
      searchesFailed: 1,
      offersSeen: 2,
      // One bad answer says nothing about the next run.
      obstacle: null,
    });
    expect(summary.failures).toMatchObject([{ query: "zwei" }]);
  });

  it("keeps the other products running when one fails", async () => {
    insertProduct(tyreSpec, { title: "Erstes" });
    insertProduct(tyreSpec, { title: "Zweites" });

    let call = 0;
    const summary = await runPipeline(
      ctx.db,
      deps(async () => {
        call += 1;
        if (call === 1) throw new Error("Anbieter meldet 503");
        return offersWithVerdict("accept");
      }),
    );

    expect(summary.failures).toMatchObject([
      { productTitle: "Erstes", message: expect.stringContaining("503") },
    ]);
    // The second product was still processed.
    expect(summary.pricePointsCreated).toBeGreaterThan(0);
  });

  it("keeps the other products running when storing one goes wrong", async () => {
    const broken = insertProduct(tyreSpec, { title: "Erstes" });
    const sound = insertProduct(tyreSpec, { title: "Zweites" });
    refuseInserts("price_points", broken.id);

    const summary = await runPipeline(
      ctx.db,
      deps(offersWithVerdict("accept")),
    );

    expect(summary.failures).toEqual([
      {
        productId: broken.id,
        productTitle: "Erstes",
        message: expect.stringContaining("kein Platz"),
      },
    ]);
    const measured = new Set(rows.pricePoints().map((row) => row.productId));
    expect([...measured]).toEqual([sound.id]);
    // All or nothing: an offer on record without its measurement would look
    // like one that was never cheap.
    expect(selectOffers(ctx.db, broken.id)).toEqual([]);
  });

  it("treats an invalid stored specification as a product-level failure", async () => {
    const { id } = insertProduct();
    ctx.db
      .update(products)
      .set({ specJson: JSON.stringify({ type: "category" }) })
      .where(eq(products.id, id))
      .run();

    const summary = await runNextDay(ctx.db.select().from(products).get()!, []);

    expect(summary.failures).toHaveLength(1);
    expect(summary.searchesUsed).toBe(0);
  });

  it("writes nothing for a product deleted while it was searched", async () => {
    const product = insertProduct();

    const summary = await runNextDay(product, async () => {
      ctx.db.delete(products).where(eq(products.id, product.id)).run();
      return [tyreOffer(459)];
    });

    expect(summary).toMatchObject({ failures: [], perProduct: [] });
    expect(rows.pricePoints()).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Budget
// ---------------------------------------------------------------------------

describe("a run cannot exceed its search budget", () => {
  it("stops at the ceiling and names what it did not reach", async () => {
    insertProduct(threeQueries, { title: "A" });
    insertProduct(threeQueries, { title: "B" });
    const third = insertProduct(threeQueries, { title: "C" });

    const summary = await runPipeline(ctx.db, deps([], { maxSearches: 4 }));

    expect(summary).toMatchObject({
      searchesUsed: 4,
      budgetExhausted: true,
      unprocessedProductIds: [third.id],
    });
  });

  it("counts failed attempts against the ceiling", async () => {
    // The ceiling guards against a loop, and a loop that only fails is one.
    insertProduct(threeQueries, { title: "A" });
    insertProduct(threeQueries, { title: "B" });

    let attempts = 0;
    await runPipeline(
      ctx.db,
      deps(
        async () => {
          attempts += 1;
          throw new Error("kaputt");
        },
        { maxSearches: 4 },
      ),
    );

    expect(attempts).toBe(4);
  });

  it("starts the next run with the products it did not reach", async () => {
    // In a fixed order the ceiling always cuts off the same products, and they
    // are never searched at all — while the others are, every single time.
    insertProduct(threeQueries, { title: "A" });
    const second = insertProduct(threeQueries, { title: "B" });
    const run = async () => {
      const id = openRun(ctx.db);
      const summary = await runPipeline(ctx.db, deps([], { maxSearches: 3 }));
      closeRun(ctx.db, id, summary);
      return summary.perProduct.map((outcome) => outcome.productId);
    };

    await run();

    expect(await run()).toEqual([second.id]);
  });

  it("processes everything when within budget", async () => {
    insertProduct(threeQueries);

    const summary = await runPipeline(ctx.db, deps([], { maxSearches: 20 }));

    expect(summary).toMatchObject({
      searchesUsed: 3,
      budgetExhausted: false,
      unprocessedProductIds: [],
    });
  });

  it("stops asking once the provider has no searches left", async () => {
    // Every further one is refused the same way, product after product.
    insertProduct(threeQueries, { title: "A" });
    const second = insertProduct(threeQueries, { title: "B" });
    const search = vi.fn<Sources["shopping"]>().mockResolvedValueOnce([]);
    search.mockRejectedValue(new SerpApiQuotaExhaustedError("leer"));

    const summary = await runPipeline(ctx.db, deps(search));

    expect(search).toHaveBeenCalledTimes(2);
    expect(summary).toMatchObject({
      searchesUsed: 1,
      searchesFailed: 1,
      obstacle: "quota",
      budgetExhausted: true,
      unprocessedProductIds: [second.id],
    });
    expect(summary.failures).toHaveLength(1);
  });

  it("says so when the provider refuses the key", async () => {
    insertProduct(tyreSpec, { title: "A" });
    insertProduct(tyreSpec, { title: "B" });

    const summary = await runPipeline(
      ctx.db,
      deps(() =>
        Promise.reject(new SerpApiResponseError(401, "Invalid API key.")),
      ),
    );

    expect(summary).toMatchObject({
      searchesUsed: 0,
      searchesFailed: 2,
      obstacle: "key",
    });
  });

  it("spends nothing on a paused product", async () => {
    insertProduct(threeQueries, { status: "paused" });

    expect((await runPipeline(ctx.db, deps([]))).searchesUsed).toBe(0);
  });
});

describe("a run of chosen products", () => {
  it("searches those and says where it is", async () => {
    insertProduct(tyreSpec, { title: "A" });
    const second = insertProduct(tyreSpec, { title: "B" });
    const third = insertProduct(tyreSpec, { title: "C" });
    const seen: unknown[] = [];

    const summary = await runPipeline(
      ctx.db,
      deps([], {
        products: [third, second],
        onProduct: (product, position, total) =>
          seen.push([product.title, position, total]),
      }),
    );

    expect(seen).toEqual([
      ["C", 1, 2],
      ["B", 2, 2],
    ]);
    expect(summary.perProduct.map(({ productId }) => productId)).toEqual([
      third.id,
      second.id,
    ]);
  });
});

describe("a run that is asked to stop", () => {
  const twoQueries = validateSpec({
    ...tyreSpec,
    searchQueries: ["eins", "zwei"],
  });

  /** Asks the run to stop from within its first search. */
  function stopDuringFirstSearch() {
    let stopping = false;
    const searched: string[] = [];
    return {
      searched,
      deps: deps(
        async (query) => {
          searched.push(query);
          stopping = true;
          return query === "zwei" ? [tyreOffer(450)] : [];
        },
        { shouldStop: () => stopping },
      ),
    };
  }

  it("finishes the product in hand, alert included, and begins no other", async () => {
    // Stopping in the middle would leave prices written that nobody compared
    // with the target — and the next run only looks at what it measures itself.
    const first = insertProduct(twoQueries, { title: "A" });
    const second = insertProduct(twoQueries, { title: "B" });
    const stop = stopDuringFirstSearch();

    const summary = await runPipeline(ctx.db, stop.deps);

    expect(stop.searched).toEqual(["eins", "zwei"]);
    expect(summary.perProduct.map((p) => p.productId)).toEqual([first.id]);
    expect(rows.alerts()).toHaveLength(1);

    expect(summary.stopped).toBe(true);
    expect(summary.unprocessedProductIds).toEqual([second.id]);
    // The search budget had nothing to do with it.
    expect(summary.budgetExhausted).toBe(false);
  });

  it("counts as finished when nothing was left to do", async () => {
    insertProduct(twoQueries);

    const summary = await runPipeline(ctx.db, stopDuringFirstSearch().deps);

    expect(summary.stopped).toBe(false);
    expect(summary.unprocessedProductIds).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Alerting
// ---------------------------------------------------------------------------

/** Counts notifications and keeps what they said. */
function recordingDelivery(status = 200) {
  const sent: string[] = [];
  return {
    sent,
    fetch: (async (_url: string, init?: RequestInit) => {
      sent.push(String(init?.body));
      return new Response("", { status });
    }) as unknown as typeof fetch,
  };
}

describe("alerting runs once per product", () => {
  it("announces the cheapest offer of the run, and only that one", async () => {
    // Every measurement of a run shares one timestamp. Read as "the newest",
    // that was whichever offer the provider listed last, and 459 € next to a
    // 512 € straggler went unsaid.
    const delivery = recordingDelivery();

    const summary = await runNextDay(
      insertProduct(),
      [
        tyreOffer(470, "Reifen24"),
        tyreOffer(459, "PneuStore"),
        tyreOffer(512, "ReifenDirekt"),
      ],
      { fetch: delivery.fetch },
    );

    expect(summary.alertsSent).toBe(1);
    expect(delivery.sent).toHaveLength(1);
    expect(delivery.sent[0]).toContain("459,00");
    expect(delivery.sent[0]).toContain("PneuStore");
    expect(delivery.sent[0]).toContain("https://example.test/pneustore");

    // The record names the offer that caused it, not another one of that run.
    const announced = rows
      .pricePoints()
      .find((row) => row.id === rows.alerts()[0]?.pricePointId);
    expect(announced?.source).toBe("PneuStore");
  });

  it("says nothing about a price an earlier run measured", async () => {
    // Everything this run found was turned away, so it learned nothing about
    // the price. Announcing yesterday's as though it were today's is a claim
    // nobody checked.
    const product = insertProduct();
    const delivery = recordingDelivery();
    ctx.db
      .insert(pricePoints)
      .values({
        productId: product.id,
        timestamp: new Date(),
        source: "Reifen24",
        url: "https://example.test/reifen24",
        price: toMinorUnits(459),
        rawTitle: TITLE,
        bundleCount: 4,
      })
      .run();

    await runNextDay(product, offersWithVerdict("reject"), {
      fetch: delivery.fetch,
    });

    expect(delivery.sent).toEqual([]);
    expect(rows.alerts()).toHaveLength(0);
  });

  it("moves on to the next best price once an offer is excluded", async () => {
    // Withdrawing the measurement helps for a day. The rules have no reason to
    // think differently tomorrow, and the same wrong price went out as an
    // alert every morning.
    const product = insertProduct();
    const delivery = recordingDelivery();
    const search = () =>
      runNextDay(product, [tyreOffer(430, "Falsch"), tyreOffer(470)], {
        fetch: delivery.fetch,
      });

    await search();
    expect(delivery.sent[0]).toContain("430,00");

    const wrong = rows.pricePoints().find(({ source }) => source === "Falsch")!;
    expect(
      excludeOffer(ctx.db, product.id, { pricePointId: wrong.id }),
    ).toEqual({ ok: true });

    const second = await search();
    expect(second.pricePointsCreated).toBe(1);
    expect(second.perProduct[0]).toMatchObject({
      offersDecided: 1,
      offersRejected: 0,
    });
    expect(delivery.sent).toHaveLength(2);
    expect(delivery.sent[1]).toContain("470,00");

    await search();
    expect(delivery.sent).toHaveLength(2);

    resetOffer(ctx.db, product.id, { pricePointId: wrong.id });
    expect((await search()).pricePointsCreated).toBe(2);
  });

  it("reports a notification that did not get out", async () => {
    // Silence is the whole product when it fails. The outcome was computed and
    // then dropped, so a dead ntfy server looked like a quiet night.
    const product = insertProduct(tyreSpec, { title: "Winterreifen" });

    const summary = await runNextDay(product, [tyreOffer(459)], {
      fetch: recordingDelivery(503).fetch,
    });

    expect(summary.alertsSent).toBe(0);
    expect(summary.failures).toHaveLength(1);
    expect(summary.failures[0]).toMatchObject({
      productId: product.id,
      productTitle: "Winterreifen",
    });
    expect(summary.failures[0]?.message).toContain("Alarm nicht zugestellt");
    expect(summary.failures[0]?.message).toContain("503");
    // Not tied to a query: no search went wrong.
    expect(summary.failures[0]?.query).toBeUndefined();
    expect(rows.alerts()).toHaveLength(0);
  });

  it("keeps the measurements when alerting itself goes wrong", async () => {
    const product = insertProduct();
    refuseInserts("alerts", product.id);

    const summary = await runNextDay(product, [tyreOffer(459)]);

    expect(summary.alertsSent).toBe(0);
    expect(summary.failures).toHaveLength(1);
    expect(summary.failures[0]?.message).toMatch(
      /^Alarm fehlgeschlagen: .*kein Platz/,
    );
    expect(rows.pricePoints()).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// What the run keeps about each product
// ---------------------------------------------------------------------------

describe("per-product outcome", () => {
  it("records a product whose every offer was turned away", async () => {
    const product = insertProduct();
    const rejected = offersWithVerdict("reject");

    const summary = await runNextDay(product, rejected);

    // Nothing failed, nothing was measured, and without this entry the product
    // is indistinguishable from one created five minutes ago.
    expect(summary.failures).toEqual([]);
    expect(rows.pricePoints()).toHaveLength(0);
    expect(summary.perProduct).toHaveLength(1);
    const outcome = summary.perProduct[0]!;
    expect(outcome).toMatchObject({
      productId: product.id,
      offersSeen: rejected.length,
      offersRejected: rejected.length,
      pricePointsWritten: 0,
      reviewItemsCreated: 0,
    });

    // The tally covers every one of them, most frequent first.
    const counts = outcome.rejections.map((entry) => entry.count);
    expect(counts.reduce((a, b) => a + b, 0)).toBe(rejected.length);
    expect([...counts].sort((a, b) => b - a)).toEqual(counts);
  });

  it("tells no offers at all from offers that were all turned away", async () => {
    const summary = await runNextDay(insertProduct(), []);

    expect(summary.failures).toEqual([]);
    expect(summary.perProduct).toMatchObject([
      { searchesUsed: 1, offersSeen: 0, offersRejected: 0, rejections: [] },
    ]);
  });

  it("stores nothing from the offer's side of the comparison", async () => {
    const rejected = offersWithVerdict("reject");

    const summary = await runNextDay(insertProduct(), rejected);

    // Keyed by the specification, the tally stays bounded by the product's
    // rules instead of growing with the market.
    for (const { detail } of summary.perProduct[0]!.rejections) {
      expect(detail).not.toContain("ReifenDirekt");
      for (const offer of rejected) {
        expect(detail).not.toBe(offer.rawTitle);
        expect(detail).not.toContain(String(offer.price));
      }
    }
  });

  it("gives a product the budget never reached no entry at all", async () => {
    const reached = insertProduct(tyreSpec, { title: "Erreicht" });
    const skipped = insertProduct(tyreSpec, { title: "Nie erreicht" });

    const summary = await runPipeline(ctx.db, deps([], { maxSearches: 1 }));

    expect(summary.unprocessedProductIds).toEqual([skipped.id]);
    // Not an entry of zeros: zeros would state it was searched and found
    // nothing, which is the one conclusion these records must never invent.
    expect(summary.perProduct.map((o) => o.productId)).toEqual([reached.id]);
  });

  it("agrees with the run totals it was folded out of", async () => {
    insertProduct(tyreSpec, { title: "Eins" });
    insertProduct(tyreSpec, { title: "Zwei" });

    const summary = await runPipeline(ctx.db, deps(corpus.map(toOffer)));

    expect(summary.perProduct).toHaveLength(2);
    const sum = (pick: (o: (typeof summary.perProduct)[number]) => number) =>
      summary.perProduct.reduce((total, o) => total + pick(o), 0);

    // Report and record derive from the same value, so they cannot disagree
    // about one run.
    expect(sum((o) => o.searchesUsed)).toBe(summary.searchesUsed);
    expect(sum((o) => o.offersSeen)).toBe(summary.offersSeen);
    expect(sum((o) => o.pricePointsWritten)).toBe(summary.pricePointsCreated);
    expect(sum((o) => o.reviewItemsCreated)).toBe(summary.reviewItemsCreated);
    expect(sum((o) => o.duplicatesSkipped)).toBe(summary.duplicatesSkipped);
  });
});
