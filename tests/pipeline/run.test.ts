import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  alerts,
  matches,
  pricePoints,
  products,
  reviewItems,
} from "../../src/db/schema";
import {
  runPipeline,
  runPipelineForProduct,
  type PipelineDeps,
  type SearchFn,
} from "../../src/lib/pipeline/run";
import {
  SerpApiQuotaExhaustedError,
  type RawOffer,
} from "../../src/lib/search/serpapi";
import {
  excludeOffer,
  readmitOffer,
  reopenReviewItem,
  resolveReviewItem,
} from "../../src/db/mutations";
import { closeRun, openRun } from "../../src/db/runs";
import { classifyOffer } from "../../src/lib/match/filter";
import { parseUncertainReason } from "../../src/lib/match/reason";
import { toMinorUnits } from "../../src/lib/price/money";
import { resolveOfferForSpec } from "../../src/lib/price/unit";
import { parseSpec, serializeSpec, validateSpec } from "../../src/lib/spec";
import { createTempDatabase, type TempDatabase } from "../db/helpers";

const CORPUS = join(
  resolve(dirname(fileURLToPath(import.meta.url)), "../.."),
  "fixtures",
  "offers",
);

interface CorpusEntry {
  rawTitle: string;
  price: number;
  expect: { verdict: string; rule?: string };
  note: string;
}

const corpus = JSON.parse(
  readFileSync(join(CORPUS, "tyre-offers.json"), "utf8"),
) as CorpusEntry[];

/** Corpus entry to the shape the search client actually returns. */
function toOffer(entry: CorpusEntry, index: number): RawOffer {
  return {
    title: entry.rawTitle,
    rawTitle: entry.rawTitle,
    price: entry.price,
    currency: "EUR",
    merchant: "ReifenDirekt",
    url: `https://example.test/offer/${index}`,
    thumbnail: null,
    secondHand: false,
    monthlyRate: false,
  };
}

function offersWithVerdict(verdict: string): RawOffer[] {
  return corpus
    .map((entry, index) => ({ entry, index }))
    .filter(({ entry }) => entry.expect.verdict === verdict)
    .map(({ entry, index }) => toOffer(entry, index));
}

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

/** Accepts every notification without a network, so delivery is never the news. */
const quietDelivery = {
  env: { NTFY_TOPIC: "test-topic", NTFY_SERVER: "https://ntfy.test" },
  fetch: (async () =>
    new Response("ok", { status: 200 })) as unknown as typeof fetch,
};

function deps(
  search: SearchFn,
  overrides: Partial<PipelineDeps> = {},
): PipelineDeps {
  return { search, ...quietDelivery, ...overrides };
}

let ctx: TempDatabase;

beforeEach(() => {
  ctx = createTempDatabase();
});
afterEach(() => {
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

const rows = {
  pricePoints: () => ctx.db.select().from(pricePoints).all(),
  matches: () => ctx.db.select().from(matches).all(),
  reviews: () => ctx.db.select().from(reviewItems).all(),
  alerts: () => ctx.db.select().from(alerts).all(),
};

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
  it("routes every verdict to exactly one destination", async () => {
    const product = insertProduct();
    const all = corpus.map(toOffer);

    const summary = await runPipelineForProduct(
      ctx.db,
      product,
      deps(async () => all),
    );

    const accepted = corpus.filter((e) => e.expect.verdict === "accept").length;
    const uncertain = corpus.filter(
      (e) => e.expect.verdict === "uncertain",
    ).length;

    expect(summary.offersSeen).toBe(corpus.length);
    expect(summary.pricePointsCreated).toBe(accepted);
    expect(summary.reviewItemsCreated).toBe(uncertain);

    expect(rows.pricePoints()).toHaveLength(accepted);
    expect(rows.reviews()).toHaveLength(uncertain);
    // Rejected offers leave no trace anywhere.
    expect(rows.pricePoints().length + rows.reviews().length).toBeLessThan(
      corpus.length,
    );
  });

  it("leaves no trace of a rejected offer", async () => {
    const product = insertProduct();
    const rejected = offersWithVerdict("reject");
    expect(rejected.length).toBeGreaterThan(0);

    await runPipelineForProduct(
      ctx.db,
      product,
      deps(async () => rejected),
    );

    expect(rows.pricePoints()).toHaveLength(0);
    expect(rows.matches()).toHaveLength(0);
    expect(rows.reviews()).toHaveLength(0);
  });

  it("writes a review item and no price point for an uncertain offer", async () => {
    const product = insertProduct();
    const uncertain = offersWithVerdict("uncertain");
    expect(uncertain.length).toBeGreaterThan(0);

    await runPipelineForProduct(
      ctx.db,
      product,
      deps(async () => uncertain),
    );

    expect(rows.reviews()).toHaveLength(uncertain.length);
    expect(rows.pricePoints()).toHaveLength(0);
    // The question is the filter's actual reason, not a fixed string.
    expect(rows.reviews()[0]?.question.length).toBeGreaterThan(10);
  });

  it("stores the structured reason, not only the German question", async () => {
    const product = insertProduct();
    const uncertain = offersWithVerdict("uncertain");

    await runPipelineForProduct(
      ctx.db,
      product,
      deps(async () => uncertain),
    );

    for (const row of rows.reviews()) {
      // Prose cannot be grouped or compared. Storing only the question and
      // parsing it back is the defect shape the audit already found once.
      expect(row.reasonRule).not.toBeNull();
      expect(
        parseUncertainReason(row.reasonRule, row.reasonDetail),
      ).not.toBeNull();
    }
  });

  it("stores each offer's own reason rather than one fixed value", async () => {
    const product = insertProduct();
    const uncertain = offersWithVerdict("uncertain");

    await runPipelineForProduct(
      ctx.db,
      product,
      deps(async () => uncertain),
    );

    const stored = rows.reviews().map((row) => row.reasonRule);
    const fromFilter = uncertain.map((offer) => {
      const spec = parseSpec(product.specJson);
      const verdict = classifyOffer(
        spec,
        offer,
        resolveOfferForSpec(spec, offer),
        product.currency,
      );
      return verdict.verdict === "uncertain" ? verdict.reason.rule : null;
    });

    expect(stored).toEqual(fromFilter);
  });

  it("stores the bundle count the classification actually used", async () => {
    const product = insertProduct();
    const offer = toOffer(
      {
        rawTitle: "4x Continental WinterContact TS860 205/55 R16 91H",
        price: 498,
        expect: { verdict: "accept" },
        note: "",
      },
      0,
    );

    await runPipelineForProduct(
      ctx.db,
      product,
      deps(async () => [offer]),
    );

    const point = rows.pricePoints()[0];
    expect(point?.bundleCount).toBe(4);
    // Resolved once: an accepted offer never carries an unresolved reason,
    // because the filter escalates those before they reach the insert.
    expect(point?.unresolvedReason).toBeNull();
  });

  it("records a match for an accepted offer with a URL", async () => {
    const product = insertProduct();
    const offer = toOffer(
      {
        rawTitle: "4x Continental TS860 205/55 R16 91H",
        price: 470,
        expect: { verdict: "accept" },
        note: "",
      },
      0,
    );

    await runPipelineForProduct(
      ctx.db,
      product,
      deps(async () => [offer]),
    );

    expect(rows.matches()).toHaveLength(1);
    expect(rows.matches()[0]?.decision).toBe("accepted");
  });

  it("skips the match for an offer with no URL", async () => {
    const product = insertProduct();
    const offer: RawOffer = {
      ...toOffer(
        {
          rawTitle: "4x Continental TS860 205/55 R16 91H",
          price: 470,
          expect: { verdict: "accept" },
          note: "",
        },
        0,
      ),
      url: null,
    };

    await runPipelineForProduct(
      ctx.db,
      product,
      deps(async () => [offer]),
    );

    expect(rows.pricePoints()).toHaveLength(1);
    expect(rows.matches()).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Review-item deduplication
// ---------------------------------------------------------------------------

describe("the same open question is not asked twice", () => {
  const uncertainOffer = () => offersWithVerdict("uncertain")[0]!;

  it("creates no second item on a repeated run", async () => {
    const product = insertProduct();
    const search = async () => [uncertainOffer()];

    await runPipelineForProduct(ctx.db, product, deps(search));
    await runPipelineForProduct(ctx.db, product, deps(search));

    expect(rows.reviews()).toHaveLength(1);
  });

  it("asks again when an item was closed without deciding the offer", async () => {
    // Closing the question is not the same as answering it. Suppression comes
    // from the recorded decision, not from the status flag — an item closed
    // some other way leaves the offer genuinely undecided.
    const product = insertProduct();
    const search = async () => [uncertainOffer()];

    await runPipelineForProduct(ctx.db, product, deps(search));
    ctx.db.update(reviewItems).set({ status: "resolved" }).run();
    await runPipelineForProduct(ctx.db, product, deps(search));

    expect(rows.reviews()).toHaveLength(2);
  });

  it("does not ask again about an offer the user answered", async () => {
    // The failure this prevents: answering leaves no open item, so the next
    // run finds nothing to suppress it and asks again — and the queue refills
    // faster the more diligently it is worked through.
    const product = insertProduct();
    const search = async () => [uncertainOffer()];

    await runPipelineForProduct(ctx.db, product, deps(search));
    const item = rows.reviews()[0]!;
    expect(
      resolveReviewItem(ctx.db, item.id, { decision: "rejected" }).ok,
    ).toBe(true);

    await runPipelineForProduct(ctx.db, product, deps(search));

    expect(rows.reviews()).toHaveLength(1);
  });

  it("leaves a rejected offer no trace on any later run", async () => {
    const product = insertProduct();
    const search = async () => [uncertainOffer()];

    await runPipelineForProduct(ctx.db, product, deps(search));
    resolveReviewItem(ctx.db, rows.reviews()[0]!.id, { decision: "rejected" });
    const summary = await runPipelineForProduct(ctx.db, product, deps(search));

    expect(summary.pricePointsCreated).toBe(0);
    expect(summary.reviewItemsCreated).toBe(0);
    expect(rows.pricePoints()).toHaveLength(0);
  });

  it("keeps measuring a confirmed offer instead of only silencing it", async () => {
    // Suppressing the question must not also drop the measurement, or
    // answering would open a gap in the price history starting the day the
    // user was helpful.
    const product = insertProduct();
    const search = async () => [uncertainOffer()];

    await runPipelineForProduct(ctx.db, product, deps(search));
    resolveReviewItem(ctx.db, rows.reviews()[0]!.id, {
      decision: "confirmed",
      bundleCount: 4,
    });
    const pointsAfterAnswer = rows.pricePoints().length;

    await runPipelineForProduct(ctx.db, product, deps(search));

    expect(rows.pricePoints().length).toBe(pointsAfterAnswer + 1);
    expect(rows.reviews()).toHaveLength(1);
  });

  it("measures a confirmed offer with the unit the user gave", async () => {
    const product = insertProduct();
    const search = async () => [uncertainOffer()];

    await runPipelineForProduct(ctx.db, product, deps(search));
    resolveReviewItem(ctx.db, rows.reviews()[0]!.id, {
      decision: "confirmed",
      bundleCount: 2,
    });
    await runPipelineForProduct(ctx.db, product, deps(search));

    // The unit was unresolvable and stays unresolvable; without the stored
    // count the offer could never be recorded a second time.
    const latest = rows.pricePoints().at(-1);
    expect(latest?.bundleCount).toBe(2);
  });

  it("does not overwrite a user's decision with a later classification", async () => {
    const product = insertProduct();
    const search = async () => [uncertainOffer()];

    await runPipelineForProduct(ctx.db, product, deps(search));
    resolveReviewItem(ctx.db, rows.reviews()[0]!.id, { decision: "rejected" });
    await runPipelineForProduct(ctx.db, product, deps(search));

    const decided = rows.matches()[0];
    expect(decided?.decision).toBe("rejected");
  });

  it("asks once about an offer without a URL, however often it turns up", async () => {
    // There was nothing to compare by, so three queries asked three times and
    // the next day asked three times more.
    const product = insertProduct(
      validateSpec({ ...tyreSpec, searchQueries: ["eins", "zwei", "drei"] }),
    );
    const search = async () => [{ ...uncertainOffer(), url: null }];

    await runPipelineForProduct(ctx.db, product, deps(search));
    await runPipelineForProduct(ctx.db, product, deps(search));

    expect(rows.reviews()).toHaveLength(1);
  });

  it("gives different offers their own items", async () => {
    const product = insertProduct();
    const two = offersWithVerdict("uncertain");
    const extra: RawOffer = { ...two[0]!, url: "https://example.test/other" };

    await runPipelineForProduct(
      ctx.db,
      product,
      deps(async () => [two[0]!, extra]),
    );

    expect(rows.reviews()).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// A known offer is checked again
// ---------------------------------------------------------------------------

describe("an offer already on record", () => {
  const TITLE = "4x Continental WinterContact TS860 205/55 R16 91H";
  const UNCLEAR = "Continental WinterContact TS860 205/55 R16 91H";

  const listed = (overrides: Partial<RawOffer> = {}): RawOffer => ({
    ...offersWithVerdict("accept")[0]!,
    title: TITLE,
    rawTitle: TITLE,
    price: 498,
    ...overrides,
  });

  const run = (product: ReturnType<typeof insertProduct>, offer: RawOffer) =>
    runPipelineForProduct(
      ctx.db,
      product,
      deps(async () => [offer]),
    );

  it("is not measured at a price the filter would refuse", async () => {
    // The filter's own acceptance used to count as if the user had decided, so
    // every rule applied exactly once: on the first day. A price of 30 € for
    // four tyres then went into the history and out as an alert.
    const product = insertProduct();

    await run(product, listed());
    const later = await run(product, listed({ price: 30 }));

    expect(rows.pricePoints()).toHaveLength(1);
    expect(later.perProduct[0]?.rejections).toEqual([
      { rule: "price", detail: "below", count: 1 },
    ]);
    expect(rows.alerts()).toHaveLength(0);
  });

  it("is asked about once its unit is no longer clear", async () => {
    const product = insertProduct();

    await run(product, listed());
    await run(product, listed({ title: UNCLEAR, rawTitle: UNCLEAR }));

    expect(rows.pricePoints()).toHaveLength(1);
    expect(rows.reviews()).toHaveLength(1);
  });

  it("is simply not measured on a day it shows no price", async () => {
    const product = insertProduct();

    await run(product, listed());
    await run(product, listed({ price: null }));

    expect(rows.pricePoints()).toHaveLength(1);
    expect(rows.reviews()).toHaveLength(0);
  });

  it("is dropped when a confirmed one turns into something else", async () => {
    // The confirmation answered what the title left open. It did not promise
    // that whatever appears on that page later is still the product.
    const product = insertProduct();
    const unclear = listed({ title: UNCLEAR, rawTitle: UNCLEAR });

    await run(product, unclear);
    resolveReviewItem(ctx.db, rows.reviews()[0]!.id, {
      decision: "confirmed",
      bundleCount: 4,
    });
    const measured = rows.pricePoints().length;
    const later = await run(product, { ...unclear, secondHand: true });

    expect(rows.pricePoints()).toHaveLength(measured);
    expect(later.perProduct[0]?.rejections).toMatchObject([
      { rule: "condition" },
    ]);
  });

  it("trusts a count in the title over the one the user once gave", async () => {
    // The answer was about a title that named none. One that says "2x" now is
    // the better witness, and reading it as four would halve its price.
    const product = insertProduct();
    const pair = "2x Continental WinterContact TS860 205/55 R16 91H";

    await run(product, listed({ title: UNCLEAR, rawTitle: UNCLEAR }));
    resolveReviewItem(ctx.db, rows.reviews()[0]!.id, {
      decision: "confirmed",
      bundleCount: 4,
    });
    await run(product, listed({ title: pair, rawTitle: pair, price: 250 }));

    expect(rows.pricePoints().at(-1)?.bundleCount).toBe(2);
  });

  it("is known by its number when Google files it elsewhere", async () => {
    // The address contains the product an offer is filed under, and within an
    // hour that had changed for two of 38.
    const product = insertProduct();
    const filedUnder = (catalogue: number) =>
      listed({
        title: UNCLEAR,
        rawTitle: UNCLEAR,
        url:
          "https://www.google.de/search?ibp=oshop&q=Winterreifen" +
          `&prds=catalogid:${catalogue},headlineOfferDocid:7,pvt:hg`,
      });

    await run(product, filedUnder(1));
    await run(product, filedUnder(2));
    expect(rows.reviews()).toHaveLength(1);

    const asked = rows.reviews()[0]!.id;
    resolveReviewItem(ctx.db, asked, { decision: "rejected" });
    const later = await run(product, filedUnder(3));
    expect(later.perProduct[0]?.offersDecided).toBe(1);
    expect(rows.reviews()).toHaveLength(1);

    reopenReviewItem(ctx.db, asked);
    expect(rows.matches()).toEqual([]);
  });

  it("stays rejected when the user says no after the filter said yes", async () => {
    const product = insertProduct();
    const unclear = listed({ title: UNCLEAR, rawTitle: UNCLEAR });

    await run(product, listed());
    await run(product, unclear);
    resolveReviewItem(ctx.db, rows.reviews()[0]!.id, { decision: "rejected" });
    const later = await run(product, listed());

    expect(later.perProduct[0]?.offersDecided).toBe(1);
    expect(later.pricePointsCreated).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// One measurement per offer per run
// ---------------------------------------------------------------------------

describe("an offer returned by several queries", () => {
  /** The normal shape: one query per brand. */
  const threeQueries = validateSpec({
    ...tyreSpec,
    searchQueries: ["Continental 205/55", "Michelin 205/55", "Goodyear 205/55"],
  });

  const accepted = () => offersWithVerdict("accept")[0]!;

  it("is measured once, not once per query", async () => {
    // Measured before this change: three rows for one observation, because
    // the specification has three queries.
    const product = insertProduct(threeQueries);
    const offer = accepted();

    const summary = await runPipelineForProduct(
      ctx.db,
      product,
      deps(async () => [offer]),
    );

    expect(summary.searchesUsed).toBe(3);
    expect(rows.pricePoints()).toHaveLength(1);
    expect(summary.pricePointsCreated).toBe(1);
  });

  it("is measured once although every search gives it another address", async () => {
    // Google's contains the search the offer was found with.
    const product = insertProduct(
      validateSpec({ ...tyreSpec, searchQueries: ["Conti 205", "TS860 205"] }),
    );

    const summary = await runPipelineForProduct(
      ctx.db,
      product,
      deps(async (query) => [
        {
          ...tyreOffer(498, "Reifen24"),
          url:
            `https://www.google.de/search?ibp=oshop&q=${query}` +
            "&prds=productid:2,headlineOfferDocid:3,pvt:hg",
        },
      ]),
    );

    expect(summary.offersSeen).toBe(2);
    expect(rows.pricePoints()).toHaveLength(1);
    expect(rows.matches()).toHaveLength(1);
  });

  it("reports the match once, matching the single row that exists", async () => {
    // The summary is the only evidence a scheduled run leaves. Counting an
    // occurrence as a written row makes it overstate by the query multiple.
    const product = insertProduct(threeQueries);

    const summary = await runPipelineForProduct(
      ctx.db,
      product,
      deps(async () => [accepted()]),
    );

    expect(summary.matchesRecorded).toBe(1);
    expect(rows.matches()).toHaveLength(1);
  });

  it("counts what it skipped", async () => {
    const product = insertProduct(threeQueries);

    const summary = await runPipelineForProduct(
      ctx.db,
      product,
      deps(async () => [accepted()]),
    );

    expect(summary.duplicatesSkipped).toBe(2);
  });

  it("still counts every repeat as seen", async () => {
    // A repeat was returned by the provider and classified; what it is not is
    // a second observation.
    const product = insertProduct(threeQueries);

    const summary = await runPipelineForProduct(
      ctx.db,
      product,
      deps(async () => [accepted()]),
    );

    expect(summary.offersSeen).toBe(3);
  });

  it("leaves different offers alone", async () => {
    const product = insertProduct(threeQueries);
    const two = offersWithVerdict("accept").slice(0, 2);
    expect(two).toHaveLength(2);

    await runPipelineForProduct(
      ctx.db,
      product,
      deps(async () => two),
    );

    expect(rows.pricePoints()).toHaveLength(2);
  });

  it("deduplicates within a single query's results too", async () => {
    // Not a claim about the provider — a side effect of the same rule.
    const product = insertProduct();
    const offer = accepted();

    await runPipelineForProduct(
      ctx.db,
      product,
      deps(async () => [offer, offer]),
    );

    expect(rows.pricePoints()).toHaveLength(1);
  });
});

describe("one product page, several merchants", () => {
  // The link leads to Google's page for the product, so merchants selling the
  // same thing share it. Treating the page as the offer kept whichever price
  // came first and dropped the cheaper one as a repeat.
  const page = "https://www.google.com/shopping/product/123?gl=de";
  const sold = (merchant: string, price: number): RawOffer => ({
    ...offersWithVerdict("accept")[0]!,
    url: page,
    merchant,
    price,
  });

  it("measures every merchant", async () => {
    const product = insertProduct();

    const summary = await runPipelineForProduct(
      ctx.db,
      product,
      deps(async () => [sold("Teuer", 520), sold("Günstig", 459)]),
    );

    expect(rows.pricePoints().map((point) => point.source)).toEqual([
      "Teuer",
      "Günstig",
    ]);
    expect(summary.duplicatesSkipped).toBe(0);
  });

  it("still counts the one match that exists for the page", async () => {
    const product = insertProduct();

    const summary = await runPipelineForProduct(
      ctx.db,
      product,
      deps(async () => [sold("Teuer", 520), sold("Günstig", 459)]),
    );

    expect(rows.matches()).toHaveLength(1);
    expect(summary.matchesRecorded).toBe(1);
  });
});

describe("an offer with no URL", () => {
  const threeQueries = validateSpec({
    ...tyreSpec,
    searchQueries: ["Continental 205/55", "Michelin 205/55", "Goodyear 205/55"],
  });

  function urlless(rawTitle: string, merchant: string): RawOffer {
    return {
      title: rawTitle,
      rawTitle,
      price: 498,
      currency: "EUR",
      merchant,
      url: null,
      thumbnail: null,
      secondHand: false,
      monthlyRate: false,
    };
  }

  const TITLE = "4x Continental WinterContact TS860 205/55 R16 91H";

  it("is measured once, matched within the run by merchant and title", async () => {
    // `matches` refuses these because it needs an identity that survives
    // between runs. Within one run, from one provider, the same merchant and
    // title is the same listing.
    const product = insertProduct(threeQueries);

    await runPipelineForProduct(
      ctx.db,
      product,
      deps(async () => [urlless(TITLE, "ReifenDirekt")]),
    );

    expect(rows.pricePoints()).toHaveLength(1);
  });

  it("does not merge two different titles", async () => {
    const product = insertProduct(tyreSpec);

    await runPipelineForProduct(
      ctx.db,
      product,
      deps(async () => [
        urlless(TITLE, "ReifenDirekt"),
        urlless("4x Michelin Alpin 6 205/55 R16 91H", "ReifenDirekt"),
      ]),
    );

    expect(rows.pricePoints()).toHaveLength(2);
  });

  it("does not merge the same title from two merchants", async () => {
    const product = insertProduct(tyreSpec);

    await runPipelineForProduct(
      ctx.db,
      product,
      deps(async () => [
        urlless(TITLE, "ReifenDirekt"),
        urlless(TITLE, "PneuStore"),
      ]),
    );

    expect(rows.pricePoints()).toHaveLength(2);
  });
});

describe("across runs, appending is still the rule", () => {
  it("records the same offer again on a second run", async () => {
    // The whole point of price history. This change must not touch it.
    const product = insertProduct();
    const search = async () => [offersWithVerdict("accept")[0]!];

    await runPipelineForProduct(ctx.db, product, deps(search));
    await runPipelineForProduct(ctx.db, product, deps(search));

    expect(rows.pricePoints()).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// Failure isolation
// ---------------------------------------------------------------------------

describe("a failure is contained to the smallest scope that failed", () => {
  const threeQuerySpec = validateSpec({
    ...tyreSpec,
    searchQueries: ["eins", "zwei", "drei"],
  });

  it("keeps the other queries running when one fails", async () => {
    const product = insertProduct(threeQuerySpec);
    const accepted = offersWithVerdict("accept")[0]!;

    const summary = await runPipelineForProduct(
      ctx.db,
      product,
      deps(async (query) => {
        if (query === "zwei") throw new Error("Anbieter nicht erreichbar");
        return [accepted];
      }),
    );

    // A failed search costs nothing with the provider, and one that was never
    // sent — a missing key — costs nothing either. The figure is shown as a
    // lower bound, so it may only hold what was certainly spent.
    expect(summary.searchesUsed).toBe(2);
    expect(summary.failures).toHaveLength(1);
    expect(summary.failures[0]?.query).toBe("zwei");
    // The other two queries still produced their offers.
    expect(summary.offersSeen).toBe(2);
  });

  it("keeps the other products running when one fails", async () => {
    insertProduct(tyreSpec, { title: "Erstes" });
    insertProduct(tyreSpec, { title: "Zweites" });

    let call = 0;
    const summary = await runPipeline(
      ctx.db,
      deps(async () => {
        call += 1;
        if (call === 1) throw new Error("kaputt");
        return offersWithVerdict("accept");
      }),
    );

    expect(summary.failures).toHaveLength(1);
    // The second product was still processed.
    expect(summary.pricePointsCreated).toBeGreaterThan(0);
  });

  it("keeps the other products running when storing one goes wrong", async () => {
    const broken = insertProduct(tyreSpec, { title: "Erstes" });
    const sound = insertProduct(tyreSpec, { title: "Zweites" });
    refuseInserts("price_points", broken.id);

    const summary = await runPipeline(
      ctx.db,
      deps(async () => offersWithVerdict("accept")),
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
  });

  it("treats an invalid stored specification as a product-level failure", async () => {
    const product = insertProduct();
    ctx.db
      .update(products)
      .set({ specJson: JSON.stringify({ type: "category" }) })
      .where(eq(products.id, product.id))
      .run();

    const broken = ctx.db.select().from(products).get()!;
    const summary = await runPipelineForProduct(
      ctx.db,
      broken,
      deps(async () => []),
    );

    expect(summary.failures).toHaveLength(1);
    expect(summary.searchesUsed).toBe(0);
  });

  it("names the product and the reason", async () => {
    insertProduct(tyreSpec, { title: "Winterreifen 205/55 R16" });

    const summary = await runPipeline(
      ctx.db,
      deps(async () => {
        throw new Error("Anbieter meldet 503");
      }),
    );

    expect(summary.failures[0]).toMatchObject({
      productTitle: "Winterreifen 205/55 R16",
    });
    expect(summary.failures[0]?.message).toContain("503");
  });
});

// ---------------------------------------------------------------------------
// Budget
// ---------------------------------------------------------------------------

describe("a run cannot exceed its search budget", () => {
  const threeQuerySpec = validateSpec({
    ...tyreSpec,
    searchQueries: ["eins", "zwei", "drei"],
  });

  it("stops at the ceiling and says so", async () => {
    insertProduct(threeQuerySpec, { title: "A" });
    insertProduct(threeQuerySpec, { title: "B" });

    const summary = await runPipeline(
      ctx.db,
      deps(async () => [], { maxSearches: 4 }),
    );

    expect(summary.searchesUsed).toBeLessThanOrEqual(4);
    expect(summary.budgetExhausted).toBe(true);
  });

  it("counts failed attempts against the ceiling", async () => {
    // The ceiling guards against a loop, and a loop that only fails is one.
    insertProduct(threeQuerySpec, { title: "A" });
    insertProduct(threeQuerySpec, { title: "B" });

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

  it("names the products it did not reach", async () => {
    insertProduct(threeQuerySpec, { title: "A" });
    const second = insertProduct(threeQuerySpec, { title: "B" });

    const summary = await runPipeline(
      ctx.db,
      deps(async () => [], { maxSearches: 3 }),
    );

    expect(summary.unprocessedProductIds).toContain(second.id);
  });

  it("starts the next run with the products it did not reach", async () => {
    // In a fixed order the ceiling always cuts off the same products, and they
    // are never searched at all — while the others are, every single time.
    insertProduct(threeQuerySpec, { title: "A" });
    const second = insertProduct(threeQuerySpec, { title: "B" });
    const run = async () => {
      const id = openRun(ctx.db);
      const summary = await runPipeline(
        ctx.db,
        deps(async () => [], { maxSearches: 3 }),
      );
      closeRun(ctx.db, id, summary);
      return summary.perProduct.map((outcome) => outcome.productId);
    };

    await run();

    expect(await run()).toEqual([second.id]);
  });

  it("processes everything when within budget", async () => {
    insertProduct(threeQuerySpec);

    const summary = await runPipeline(
      ctx.db,
      deps(async () => [], { maxSearches: 20 }),
    );

    expect(summary.searchesUsed).toBe(3);
    expect(summary.budgetExhausted).toBe(false);
    expect(summary.unprocessedProductIds).toHaveLength(0);
  });

  it("stops asking once the provider has no searches left", async () => {
    // Every further one is refused the same way, product after product.
    insertProduct(threeQuerySpec, { title: "A" });
    const second = insertProduct(threeQuerySpec, { title: "B" });
    const search = vi.fn<SearchFn>().mockResolvedValueOnce([]);
    search.mockRejectedValue(new SerpApiQuotaExhaustedError("leer"));

    const summary = await runPipeline(ctx.db, deps(search));

    expect(search).toHaveBeenCalledTimes(2);
    expect(summary).toMatchObject({
      searchesUsed: 1,
      budgetExhausted: true,
      unprocessedProductIds: [second.id],
    });
    expect(summary.failures).toHaveLength(1);
  });

  it("spends nothing on a paused product", async () => {
    insertProduct(threeQuerySpec, { status: "paused" });

    const summary = await runPipeline(
      ctx.db,
      deps(async () => []),
    );

    expect(summary.searchesUsed).toBe(0);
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
      deps(async () => [], {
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
  const twoQuerySpec = validateSpec({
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
          return query === "zwei" ? [tyreOffer(450, "Reifen24")] : [];
        },
        { shouldStop: () => stopping },
      ),
    };
  }

  it("finishes the product in hand, alert included, and begins no other", async () => {
    // Stopping in the middle would leave prices written that nobody compared
    // with the target — and the next run only looks at what it measures itself.
    const first = insertProduct(twoQuerySpec, { title: "A" });
    const second = insertProduct(twoQuerySpec, { title: "B" });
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
    insertProduct(twoQuerySpec);

    const summary = await runPipeline(ctx.db, stopDuringFirstSearch().deps);

    expect(summary.stopped).toBe(false);
    expect(summary.unprocessedProductIds).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Alerting and reporting
// ---------------------------------------------------------------------------

/** An offer the tyre specification accepts, at a chosen price. */
function tyreOffer(price: number, merchant: string): RawOffer {
  return {
    title: "4x Continental WinterContact TS860 205/55 R16 91H",
    rawTitle: "4x Continental WinterContact TS860 205/55 R16 91H",
    price,
    currency: "EUR",
    merchant,
    url: `https://example.test/${merchant.toLowerCase()}`,
    thumbnail: null,
    secondHand: false,
    monthlyRate: false,
  };
}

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
  it("evaluates once even with several offers below the target", async () => {
    const product = insertProduct();
    const delivery = recordingDelivery();

    const summary = await runPipelineForProduct(
      ctx.db,
      product,
      deps(
        async () => [
          tyreOffer(470, "Reifen24"),
          tyreOffer(459, "PneuStore"),
          tyreOffer(475, "ReifenDirekt"),
        ],
        { fetch: delivery.fetch },
      ),
    );

    expect(delivery.sent).toHaveLength(1);
    expect(rows.alerts()).toHaveLength(1);
    expect(summary.alertsSent).toBe(1);
  });

  it("announces the cheapest offer of the run, not the last one listed", async () => {
    // The evaluation used to look at the newest price point alone. Every point
    // of a run shares one timestamp, so "newest" meant whichever offer the
    // provider listed last, and 459 € next to a 512 € straggler went unsaid.
    const product = insertProduct();
    const delivery = recordingDelivery();

    await runPipelineForProduct(
      ctx.db,
      product,
      deps(
        async () => [
          tyreOffer(498, "Reifen24"),
          tyreOffer(459, "PneuStore"),
          tyreOffer(512, "ReifenDirekt"),
        ],
        { fetch: delivery.fetch },
      ),
    );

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
    ctx.db
      .insert(pricePoints)
      .values({
        productId: product.id,
        timestamp: new Date(Date.now() - 86_400_000),
        source: "Reifen24",
        url: "https://example.test/reifen24",
        price: toMinorUnits(459),
        rawTitle: "4x Continental WinterContact TS860 205/55 R16 91H",
        bundleCount: 4,
      })
      .run();
    const delivery = recordingDelivery();

    await runPipelineForProduct(
      ctx.db,
      product,
      deps(async () => offersWithVerdict("reject"), { fetch: delivery.fetch }),
    );

    expect(delivery.sent).toEqual([]);
    expect(rows.alerts()).toHaveLength(0);
  });

  it("moves on to the next best price once an offer is excluded", async () => {
    // Withdrawing the measurement helps for a day. The filter has no reason to
    // think differently tomorrow, and the same wrong price went out as an
    // alert every morning.
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() });
    try {
      const product = insertProduct();
      const delivery = recordingDelivery();
      const runNextDay = () => {
        vi.setSystemTime(Date.now() + 86_400_000);
        return runPipelineForProduct(
          ctx.db,
          product,
          deps(
            async () => [tyreOffer(430, "Falsch"), tyreOffer(470, "Reifen24")],
            { fetch: delivery.fetch },
          ),
        );
      };

      await runNextDay();
      expect(delivery.sent[0]).toContain("430,00");

      const wrong = rows
        .pricePoints()
        .find(({ source }) => source === "Falsch")!;
      expect(excludeOffer(ctx.db, product.id, wrong.id).ok).toBe(true);

      const second = await runNextDay();
      expect(second.pricePointsCreated).toBe(1);
      expect(second.perProduct[0]).toMatchObject({
        offersDecided: 1,
        offersRejected: 0,
      });
      expect(delivery.sent).toHaveLength(2);
      expect(delivery.sent[1]).toContain("470,00");

      await runNextDay();
      expect(delivery.sent).toHaveLength(2);

      readmitOffer(ctx.db, product.id, wrong.id);
      expect((await runNextDay()).pricePointsCreated).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("reports a notification that did not get out", async () => {
    // Silence is the whole product when it fails. The outcome was computed and
    // then dropped, so a dead ntfy server looked like a quiet night.
    const product = insertProduct(tyreSpec, { title: "Winterreifen" });

    const summary = await runPipelineForProduct(
      ctx.db,
      product,
      deps(async () => [tyreOffer(459, "PneuStore")], {
        fetch: recordingDelivery(503).fetch,
      }),
    );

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

    const summary = await runPipelineForProduct(
      ctx.db,
      product,
      deps(async () => [tyreOffer(459, "PneuStore")]),
    );

    expect(summary.alertsSent).toBe(0);
    expect(summary.failures).toHaveLength(1);
    expect(summary.failures[0]?.message).toMatch(
      /^Alarm fehlgeschlagen: .*kein Platz/,
    );
    expect(rows.pricePoints()).toHaveLength(1);
  });

  it("runs even when nothing was recorded", async () => {
    const product = insertProduct();

    const summary = await runPipelineForProduct(
      ctx.db,
      product,
      deps(async () => []),
    );

    expect(summary.alertsSent).toBe(0);
    expect(summary.failures).toHaveLength(0);
  });
});

describe("a run reports what it did", () => {
  it("distinguishes finding nothing from failing", async () => {
    insertProduct();

    const summary = await runPipeline(
      ctx.db,
      deps(async () => []),
    );

    // Searches were spent and nothing was found — which must not look like a
    // run that never started.
    expect(summary.searchesUsed).toBeGreaterThan(0);
    expect(summary.offersSeen).toBe(0);
    expect(summary.pricePointsCreated).toBe(0);
    expect(summary.failures).toHaveLength(0);
  });

  it("counts what it created", async () => {
    const product = insertProduct();
    const all = corpus.map(toOffer);

    const summary = await runPipelineForProduct(
      ctx.db,
      product,
      deps(async () => all),
    );

    expect(summary.pricePointsCreated).toBe(rows.pricePoints().length);
    expect(summary.reviewItemsCreated).toBe(rows.reviews().length);
    expect(summary.matchesRecorded).toBe(rows.matches().length);
  });
});

// ---------------------------------------------------------------------------
// What the run keeps about each product
// ---------------------------------------------------------------------------

describe("per-product outcome", () => {
  it("records a product whose every offer the filter rejected", async () => {
    const product = insertProduct();
    const rejected = offersWithVerdict("reject");
    expect(rejected.length).toBeGreaterThan(0);

    const summary = await runPipelineForProduct(
      ctx.db,
      product,
      deps(async () => rejected),
    );

    // The case the whole capability exists for: nothing failed, nothing was
    // written, and without this entry the product is indistinguishable from
    // one created five minutes ago.
    expect(summary.failures).toEqual([]);
    expect(rows.pricePoints()).toHaveLength(0);

    expect(summary.perProduct).toHaveLength(1);
    const outcome = summary.perProduct[0]!;
    expect(outcome.productId).toBe(product.id);
    expect(outcome.offersSeen).toBe(rejected.length);
    expect(outcome.offersRejected).toBe(rejected.length);
    expect(outcome.pricePointsWritten).toBe(0);
    expect(outcome.reviewItemsCreated).toBe(0);
    expect(outcome.rejections.length).toBeGreaterThan(0);
  });

  it("distinguishes no offers at all from offers that were all rejected", async () => {
    const product = insertProduct();

    const summary = await runPipelineForProduct(
      ctx.db,
      product,
      deps(async () => []),
    );

    const outcome = summary.perProduct[0]!;
    expect(outcome.searchesUsed).toBe(1);
    expect(outcome.offersSeen).toBe(0);
    expect(outcome.offersRejected).toBe(0);
    // Nothing to tally: no offer was turned away, none came back.
    expect(outcome.rejections).toEqual([]);
  });

  it("counts an offer the user rejected apart from a filter rejection", async () => {
    const product = insertProduct();
    const accepted = offersWithVerdict("accept");
    const offer = accepted[0]!;

    // The user's own decision, recorded before the run sees the offer again.
    ctx.db
      .insert(matches)
      .values({
        productId: product.id,
        offerKey: offer.url!,
        lastSeen: new Date(),
        decision: "rejected",
      })
      .run();

    const summary = await runPipelineForProduct(
      ctx.db,
      product,
      deps(async () => [offer]),
    );

    const outcome = summary.perProduct[0]!;
    // The two mean opposite things: one may mean the specification matches
    // nothing, the other is the system doing exactly what it was told.
    expect(outcome.offersDecided).toBe(1);
    expect(outcome.offersRejected).toBe(0);
    expect(outcome.rejections).toEqual([]);
  });

  it("tallies rejections by rule, most frequent first", async () => {
    const product = insertProduct();
    const rejected = offersWithVerdict("reject");

    const summary = await runPipelineForProduct(
      ctx.db,
      product,
      deps(async () => rejected),
    );

    const { rejections } = summary.perProduct[0]!;
    const counts = rejections.map((r) => r.count);
    expect([...counts].sort((a, b) => b - a)).toEqual(counts);

    // The tally covers every rejected offer and nothing else.
    expect(counts.reduce((a, b) => a + b, 0)).toBe(rejected.length);
  });

  it("stores no value from the offer's side of the comparison", async () => {
    const product = insertProduct();
    const rejected = offersWithVerdict("reject");

    const summary = await runPipelineForProduct(
      ctx.db,
      product,
      deps(async () => rejected),
    );

    const details = summary.perProduct[0]!.rejections.map((r) => r.detail);
    // Nothing the merchant published may appear: not a title, not a price,
    // not the merchant name. Keyed by the specification, the tally stays
    // bounded by the product's rules instead of growing with the market.
    for (const detail of details) {
      expect(detail).not.toContain("ReifenDirekt");
      for (const offer of rejected) {
        if (offer.rawTitle !== null) expect(detail).not.toBe(offer.rawTitle);
        if (offer.price !== null)
          expect(detail).not.toContain(String(offer.price));
      }
    }
  });

  it("gives a product the budget never reached no entry at all", async () => {
    const reached = insertProduct(tyreSpec, { title: "Erreicht" });
    const skipped = insertProduct(tyreSpec, { title: "Nie erreicht" });

    const summary = await runPipeline(
      ctx.db,
      deps(async () => [], { maxSearches: 1 }),
    );

    expect(summary.unprocessedProductIds).toContain(skipped.id);
    // Not an entry of zeros: zeros would state it was searched and found
    // nothing, which is the one conclusion these records must never invent.
    expect(summary.perProduct.map((o) => o.productId)).toEqual([reached.id]);
  });

  it("agrees with the run totals it was folded out of", async () => {
    insertProduct(tyreSpec, { title: "Eins" });
    insertProduct(tyreSpec, { title: "Zwei" });
    const all = corpus.map(toOffer);

    const summary = await runPipeline(
      ctx.db,
      deps(async () => all),
    );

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
