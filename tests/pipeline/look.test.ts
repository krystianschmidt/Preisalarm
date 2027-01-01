/** Looking on the page of an offer before anybody is asked about it. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { deleteProduct, updateSpec } from "../../src/db/mutations";
import { selectOffers } from "../../src/db/offers";
import { selectPriceHistory } from "../../src/db/queries";
import { alerts, reviewItems } from "../../src/db/schema";
import { MAX_PAGES } from "../../src/lib/pipeline/allowance";
import {
  countPagesToOpen,
  lookAtPages,
  lookAtProduct,
  type OpenPage,
} from "../../src/lib/pipeline/look";
import { listingKey, type RawOffer } from "../../src/lib/search/offer";
import type { ProductPage } from "../../src/lib/search/product-page";
import { SerpApiQuotaExhaustedError } from "../../src/lib/search/serpapi";
import type { Sources } from "../../src/lib/search/sources";
import { validateSpec } from "../../src/lib/spec";
import { createTempDatabase, type TempDatabase } from "../db/helpers";
import {
  aPage,
  aProductPage,
  aReading,
  euroOffer,
  find,
  onRecord,
  readerOf,
  track,
} from "../helpers/finds";
import { sourcesWith } from "../helpers/sources";

/** An offer at Google: the page it stands on, and what opens that. */
const onPage = (page: number, offer: number): Partial<RawOffer> => ({
  url: `https://www.google.de/search?prds=catalogid:${page},headlineOfferDocid:${offer}`,
  pageToken: `page ${page}, offer ${offer}`,
});
const atEbay = (item: number): Partial<RawOffer> => ({
  origin: "ebay",
  merchant: "eBay",
  url: `https://www.ebay.de/itm/${item}`,
});

/** Notes in which order pages are opened, and finds something on each. */
function shelf() {
  const opened: string[] = [];
  const page = aProductPage({ title: "Norda RTX 5070", text: "Mit 12 GB." });
  const sources: Pick<Sources, "productPage" | "ebayItem"> = {
    productPage: async (token) => {
      opened.push(token);
      return page;
    },
    ebayItem: async (item) => {
      opened.push(`item ${item}`);
      return aPage({ facts: { Speicher: "12 GB" } });
    },
  };
  return { opened, sources };
}

describe("the pages behind a few offers", () => {
  const always: OpenPage = (search) => search();

  it("are opened once each, the one with the cheapest offer first", async () => {
    const { opened, sources } = shelf();
    const dear = euroOffer("Norda Eins", 300, onPage(1, 11));
    const cheap = euroOffer("Norda Zwei", 250, onPage(2, 21));
    const used = euroOffer("Norda Drei", 280, atEbay(4711));
    // Another shop on the same page as the first one.
    const beside = euroOffer("Norda Vier", 320, {
      ...onPage(1, 12),
      merchant: "Andere",
    });

    const found = await lookAtPages(
      [dear, cheap, used, beside],
      always,
      sources,
    );

    expect(opened).toEqual([
      "page 2, offer 21",
      "item 4711",
      "page 1, offer 11",
    ]);
    expect(
      Object.fromEntries([...found].map(([key, page]) => [key, page?.text])),
    ).toEqual({
      [listingKey(dear)]: "Mit 12 GB.",
      [listingKey(cheap)]: "Mit 12 GB.",
      [listingKey(beside)]: "Mit 12 GB.",
      [listingKey(used)]: null,
    });
  });

  it("include the shipping when they are put in order", async () => {
    const { opened, sources } = shelf();
    await lookAtPages(
      [
        euroOffer("Norda Eins", 290, { ...onPage(1, 11), shipping: 20 }),
        euroOffer("Norda Zwei", 300, { ...onPage(2, 21), shipping: 0 }),
      ],
      always,
      sources,
    );

    expect(opened).toEqual(["page 2, offer 21", "page 1, offer 11"]);
  });

  it("are left out where there is none, or somebody has been there", async () => {
    const found = await lookAtPages(
      [
        euroOffer("Norda ohne Seite", 300),
        euroOffer("Norda schon angesehen", 300, {
          ...onPage(1, 11),
          page: aPage(),
        }),
      ],
      always,
      // Refuses both.
      sourcesWith({}),
    );

    expect(found.size).toBe(0);
  });

  it("are a limited number at a time", async () => {
    const { opened, sources } = shelf();
    const many = Array.from({ length: MAX_PAGES + 3 }, (_, i) =>
      euroOffer(`Norda ${i}`, 500 - i, onPage(i, i)),
    );

    await lookAtPages(many, always, sources);

    expect(opened).toHaveLength(MAX_PAGES);
    expect(opened[0]).toBe(`page ${MAX_PAGES + 2}, offer ${MAX_PAGES + 2}`);
  });

  it("cost nothing once they are open, and are remembered for that", async () => {
    const { sources } = shelf();
    const first = euroOffer("Norda Eins", 300, onPage(1, 11));
    const later = euroOffer("Norda Zwei", 200, {
      ...onPage(1, 12),
      merchant: "Andere",
    });
    const known = new Map<string, ProductPage>();
    await lookAtPages([first], always, sources, known);

    const found = await lookAtPages([later], always, sourcesWith({}), known);

    expect(found.get(listingKey(later))?.text).toBe("Mit 12 GB.");
  });

  it("do not keep each other from being read", async () => {
    const { sources } = shelf();
    const [broken, fine, empty] = [1, 2, 3].map((number) =>
      euroOffer(`Norda ${number}`, 300 + number, onPage(number, number)),
    ) as [RawOffer, RawOffer, RawOffer];

    const found = await lookAtPages(
      [broken, fine, empty],
      // What the caller does where a search fails, or is one too many.
      async (search) => search().catch(() => undefined),
      {
        ...sources,
        productPage: async (token) => {
          if (token === broken.pageToken) throw new Error("HTTP 503");
          return token === empty.pageToken ? null : sources.productPage(token);
        },
      },
    );

    // Nothing is known of the first, and of the last that there is nothing.
    expect(found.has(listingKey(broken))).toBe(false);
    expect(found.get(listingKey(fine))?.text).toBe("Mit 12 GB.");
    expect(found.get(listingKey(empty))).toBeNull();
  });
});

// ---------------------------------------------------------------------------

describe("looking up what is being asked", () => {
  const card = validateSpec({
    type: "category",
    title: "Grafikkarte ab 12 GB",
    category: "Grafikkarten",
    searchQueries: ["Grafikkarte 12 GB"],
    matchRules: { mustInclude: ["Norda"] },
  });
  const unsure = aReading({ fits: "unsure", reason: "Speicher offen." });

  const big = euroOffer("Norda RTX 5070 Dual", 499, onPage(1, 11));
  const small = euroOffer("Norda RTX 5070 Mini", 399, onPage(2, 21));
  const silent = euroOffer("Norda RTX 5070 Uno", 459, atEbay(4711));

  /** The shop's own title for an offer, as it stands on Google's page. */
  const worded = (offer: RawOffer, rawTitle: string) =>
    aProductPage({
      title: "Norda RTX 5070",
      stores: [{ ...offer, origin: "stores", rawTitle }],
    });
  const BIG = "Norda RTX 5070 Dual 12 GB";
  const SMALL = "Norda RTX 5070 Mini 8 GB";

  const pages: Partial<Sources> = {
    productPage: async (token) =>
      token === big.pageToken ? worded(big, BIG) : worded(small, SMALL),
    ebayItem: async () => aPage({ facts: { Zustand: "Neu" } }),
  };
  const known = {
    [BIG]: { fits: "yes" as const },
    [SMALL]: { fits: "no" as const, reason: "Hat nur 8 GB." },
    [silent.rawTitle]: unsure,
  };

  let ctx: TempDatabase;
  let productId: number;

  beforeEach(() => {
    ctx = createTempDatabase();
    productId = track(ctx.db, card);
    find(ctx.db, productId, [
      [big, unsure],
      [small, unsure],
      [silent, unsure],
    ]);
  });
  afterEach(() => {
    ctx.cleanup();
  });

  const look = (answers: Partial<Sources>, { read } = readerOf(known)) =>
    lookAtProduct(ctx.db, productId, { sources: sourcesWith(answers), read });
  const questions = () =>
    ctx.db
      .select()
      .from(reviewItems)
      .all()
      .map(({ question }) => question);
  const toOpen = () => countPagesToOpen(selectOffers(ctx.db, productId));
  const verdictOf = ({ rawTitle }: RawOffer) =>
    onRecord(ctx.db, productId, rawTitle).verdict;

  it("settles it, one way or the other", async () => {
    expect(questions()).toHaveLength(3);

    expect(await look(pages)).toEqual({
      opened: 3,
      gone: 0,
      settled: 2,
      left: 1,
      problem: null,
    });

    expect([big, small, silent].map(verdictOf)).toEqual([
      "match",
      "rejected",
      "question",
    ]);
    // Only what fits has a price, from the moment it was seen.
    expect(
      selectPriceHistory(ctx.db, productId).map(({ price }) => price / 100),
    ).toEqual([499]);
    // Whoever asked for it is looking at the offers.
    expect(ctx.db.select().from(alerts).all()).toEqual([]);
  });

  it("is done once, also where the page does not say it either", async () => {
    await look(pages);

    expect(toOpen()).toBe(0);
    // No page is asked for: `sourcesWith` would refuse.
    expect(await look({})).toEqual({
      opened: 0,
      gone: 0,
      settled: 0,
      left: 1,
      problem: null,
    });
  });

  it("counts what a page can settle, each page once", () => {
    expect(toOpen()).toBe(3);

    const tyres = track(
      ctx.db,
      validateSpec({
        type: "category",
        title: "Winterreifen",
        category: "Winterreifen",
        quantity: 4,
        searchQueries: ["Winterreifen"],
        matchRules: { mustInclude: ["Norda"] },
      }),
    );
    find(ctx.db, tyres, [
      // How many pieces the price is for: no page tells.
      [euroOffer("Norda Reifen", 90, onPage(1, 11)), aReading()],
      [euroOffer("4x Norda Reifen A", 380, onPage(2, 21)), unsure],
      [euroOffer("4x Norda Reifen B", 390, onPage(2, 22)), unsure],
      [euroOffer("4x Norda Reifen C", 400), unsure],
      [euroOffer("4x Norda Reifen D", 410, onPage(3, 31)), aReading()],
    ]);
    expect(countPagesToOpen(selectOffers(ctx.db, tyres))).toBe(1);
  });

  it("does not ask twice for a page that is no longer there", async () => {
    expect(
      await look({ productPage: async () => null, ebayItem: async () => null }),
    ).toEqual({ opened: 0, gone: 3, settled: 0, left: 3, problem: null });
    expect(toOpen()).toBe(0);

    // What opens one at Google comes anew with every search. The listing that
    // is gone stays gone.
    find(ctx.db, productId, [
      [big, unsure],
      [small, unsure],
    ]);
    expect(toOpen()).toBe(2);
  });

  it("goes on after a page that does not answer, and says so", async () => {
    const result = await look({
      ...pages,
      ebayItem: async () => {
        throw new Error("HTTP 503");
      },
    });

    expect(result).toEqual({
      opened: 2,
      gone: 0,
      settled: 2,
      left: 1,
      problem: "HTTP 503",
    });
  });

  it("stops where every further page would be refused as well", async () => {
    const productPage = vi.fn(async () => {
      throw new SerpApiQuotaExhaustedError("keine Suchen mehr");
    });

    const result = await look({ productPage });

    expect(productPage).toHaveBeenCalledOnce();
    expect(result).toMatchObject({ opened: 0, settled: 0, left: 3 });
    expect(result?.problem).not.toBeNull();
  });

  it("keeps what was seen where the assistant does not answer", async () => {
    const result = await look(pages, readerOf({}, "HTTP 529"));

    expect(result).toEqual({
      opened: 3,
      gone: 0,
      settled: 0,
      left: 3,
      problem: "Die KI-Hilfe hat nicht alles gelesen: HTTP 529",
    });
    // It is there for the next reading, which then costs no search.
    expect(onRecord(ctx.db, productId, big.rawTitle).offer.page?.title).toBe(
      BIG,
    );
    expect(toOpen()).toBe(0);
  });

  it("goes by what the product says when the answer is there", async () => {
    await look({
      ...pages,
      productPage: async (token) => {
        updateSpec(ctx.db, productId, {
          matchRules: { ...card.matchRules, mustExclude: ["Dual"] },
        });
        return pages.productPage!(token);
      },
    });

    expect(verdictOf(big)).toBe("rejected");
  });

  it("finds nothing to do about a product that is gone", async () => {
    const result = await look({
      ...pages,
      ebayItem: async () => {
        deleteProduct(ctx.db, productId);
        return null;
      },
    });

    expect(result).toBeNull();
    expect(await look({})).toBeNull();
  });
});
