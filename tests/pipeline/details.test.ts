/** Finding out about one model, on request. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { deleteProduct } from "../../src/db/mutations";
import { selectModels, THE_PRODUCT } from "../../src/db/models";
import { models } from "../../src/db/schema";
import type { Summarizer } from "../../src/lib/assistant/summarize";
import type { Digest } from "../../src/lib/assistant/verdict";
import { fetchModelDetails } from "../../src/lib/pipeline/details";
import type { Sources } from "../../src/lib/search/sources";
import { validateSpec } from "../../src/lib/spec";
import { createTempDatabase, type TempDatabase } from "../db/helpers";
import {
  aProductPage,
  aReading,
  euroOffer,
  find,
  track,
} from "../helpers/finds";
import { sourcesWith } from "../helpers/sources";

const fridge = validateSpec({
  type: "category",
  title: "Kühlschrank 60 cm",
  category: "Kühlschrank",
  searchQueries: ["Kühlschrank 60 cm"],
  matchRules: { mustInclude: ["Kühlschrank"] },
});

const KEY = "NORDAKS60";
const ks60 = aReading({ brand: "Norda", model: "KS 60" });
const few = euroOffer("Kühlschrank Norda KS 60 weiß", 299, {
  reviews: 12,
  pageToken: "few",
});
const many = euroOffer("Norda KS 60 Kühlschrank", 319, {
  reviews: 480,
  pageToken: "many",
});

const page = aProductPage({
  title: "Norda KS 60",
  brand: "Norda",
  rating: 4.4,
  reviews: 480,
  spread: [{ stars: 5, count: 300 }],
  opinions: [
    { title: "Leise", text: "Man hört ihn kaum.", stars: 5, source: null },
  ],
});
const report = {
  title: "Kühlschränke im Test",
  url: "https://pruefhaus.example/kuehlschraenke",
  source: "Prüfhaus",
  excerpt: "Der KS 60 kühlt gleichmäßig.",
};
const digest: Digest = {
  verdict: "good",
  summary: "Leise und gleichmäßig.",
  pros: ["leise"],
  cons: [],
};

let ctx: TempDatabase;
let productId: number;

beforeEach(() => {
  ctx = createTempDatabase();
  productId = track(ctx.db, fridge);
  find(ctx.db, productId, [
    [few, ks60],
    [many, ks60],
  ]);
});
afterEach(() => {
  ctx.cleanup();
});

const known = (key = KEY) => selectModels(ctx.db, productId).get(key);

function ask(
  answers: Partial<Sources>,
  {
    key = KEY,
    summarize = async () => null,
  }: { key?: string; summarize?: Summarizer } = {},
) {
  return fetchModelDetails(ctx.db, productId, key, {
    sources: sourcesWith(answers),
    summarize,
  });
}

// ---------------------------------------------------------------------------

describe("what is found out about a model", () => {
  it("is its page, what is written about it, and the gist of both", async () => {
    const productPage = vi.fn(async () => page);
    const reports = vi.fn(async () => [report]);
    const summarize = vi.fn<Summarizer>(async () => digest);

    expect(await ask({ productPage, reports }, { summarize })).toEqual({
      problems: [],
    });

    // The page with the most ratings, and the model by its name.
    expect(productPage).toHaveBeenCalledExactlyOnceWith("many");
    expect(reports).toHaveBeenCalledExactlyOnceWith("Norda KS 60");
    expect(summarize.mock.calls[0]?.[0]).toBe("Norda KS 60");
    expect(known()).toMatchObject({
      name: "Norda KS 60",
      excluded: false,
      details: {
        rating: 4.4,
        opinions: page.opinions,
        reports: [report],
        digest,
      },
    });
  });

  it("is asked about the product itself where that is one model", async () => {
    const concrete = track(
      ctx.db,
      validateSpec({
        type: "concrete",
        title: "Norda KS 60",
        category: "Kühlschrank",
        searchQueries: ["Norda KS 60"],
        matchRules: { mustInclude: ["KS 60"] },
      }),
    );
    find(ctx.db, concrete, [many]);
    const reports = vi.fn(async () => [report]);

    await fetchModelDetails(ctx.db, concrete, THE_PRODUCT, {
      sources: sourcesWith({ productPage: async () => page, reports }),
      summarize: async () => null,
    });

    expect(reports).toHaveBeenCalledExactlyOnceWith("Norda KS 60");
    expect(
      selectModels(ctx.db, concrete).get(THE_PRODUCT)?.details,
    ).toMatchObject({ rating: 4.4, digest: null });
  });
});

describe("when something does not answer", () => {
  const broken = async () => {
    throw new Error("HTTP 503");
  };

  it("keeps the rest and says what is missing", async () => {
    expect(
      await ask({ productPage: broken, reports: async () => [report] }),
    ).toEqual({ problems: ["HTTP 503"] });
    expect(known()?.details).toMatchObject({ rating: null, reports: [report] });

    expect(
      await ask(
        { productPage: async () => page, reports: async () => [report] },
        { summarize: broken },
      ),
    ).toEqual({ problems: ["Keine Zusammenfassung: HTTP 503"] });
    expect(known()?.details).toMatchObject({ rating: 4.4, digest: null });
  });

  it("says so where the page is no longer there", async () => {
    expect(
      await ask({ productPage: async () => null, reports: async () => [] }),
    ).toEqual({ problems: [expect.stringContaining("nicht mehr öffnen")] });
  });

  it("leaves what an earlier request had found when nothing answers", async () => {
    await ask({ productPage: async () => page, reports: async () => [report] });

    await expect(ask({ productPage: broken, reports: broken })).rejects.toThrow(
      "HTTP 503",
    );
    expect(known()?.details?.rating).toBe(4.4);
  });

  it("does not pass the lack of a page for an answer", async () => {
    // No offer leads to one, and the other search failed.
    const other = track(ctx.db, fridge);
    find(ctx.db, other, [[{ ...few, pageToken: null }, ks60]]);

    await expect(
      fetchModelDetails(ctx.db, other, KEY, {
        sources: sourcesWith({ reports: broken }),
        summarize: async () => null,
      }),
    ).rejects.toThrow("HTTP 503");
  });
});

describe("a model nobody can be asked about any more", () => {
  it("spends no search", async () => {
    // `sourcesWith` refuses whatever no answer was given for.
    expect(await ask({}, { key: "ALPINA" })).toBeNull();
    deleteProduct(ctx.db, productId);
    expect(await ask({})).toBeNull();
  });

  it("is not stored for a product deleted while it was asked", async () => {
    await ask({
      productPage: async () => page,
      reports: async () => {
        deleteProduct(ctx.db, productId);
        return [report];
      },
    });

    expect(ctx.db.select().from(models).all()).toEqual([]);
  });
});
