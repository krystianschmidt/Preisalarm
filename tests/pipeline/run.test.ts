import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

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
import type { RawOffer } from "../../src/lib/search/serpapi";
import { resolveReviewItem } from "../../src/db/mutations";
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

/** Never delivers, so alerting never writes and never touches the network. */
const noDelivery = {
  env: { NTFY_TOPIC: "test-topic", NTFY_SERVER: "https://ntfy.test" },
  fetch: (async () => {
    throw new Error("kein Versand im Test");
  }) as unknown as typeof fetch,
};

function deps(
  search: SearchFn,
  overrides: Partial<PipelineDeps> = {},
): PipelineDeps {
  return { search, ...noDelivery, ...overrides };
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

    expect(summary.searchesUsed).toBe(3);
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

  it("names the products it did not reach", async () => {
    insertProduct(threeQuerySpec, { title: "A" });
    const second = insertProduct(threeQuerySpec, { title: "B" });

    const summary = await runPipeline(
      ctx.db,
      deps(async () => [], { maxSearches: 3 }),
    );

    expect(summary.unprocessedProductIds).toContain(second.id);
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

  it("spends nothing on a paused product", async () => {
    insertProduct(threeQuerySpec, { status: "paused" });

    const summary = await runPipeline(
      ctx.db,
      deps(async () => []),
    );

    expect(summary.searchesUsed).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Alerting and reporting
// ---------------------------------------------------------------------------

describe("alerting runs once per product", () => {
  it("evaluates once even with several accepted offers", async () => {
    const product = insertProduct();
    const accepted = offersWithVerdict("accept");
    expect(accepted.length).toBeGreaterThan(1);

    let sends = 0;
    await runPipelineForProduct(
      ctx.db,
      product,
      deps(async () => accepted, {
        fetch: (async () => {
          sends += 1;
          return new Response("ok", { status: 200 });
        }) as unknown as typeof fetch,
      }),
    );

    expect(sends).toBeLessThanOrEqual(1);
    expect(rows.alerts().length).toBeLessThanOrEqual(1);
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
        url: offer.url!,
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
