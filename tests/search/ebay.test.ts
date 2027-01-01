/**
 * eBay's answers, in the shape measured on 31 December 2026. The listings are
 * made up: real ones carry the names of private sellers.
 */
import { describe, expect, it } from "vitest";

import {
  ebayItemOf,
  ebayItemQuestion,
  ebayQuestion,
  fetchEbayItem,
  readEbayAnswer,
  readEbayItem,
  searchEbay,
} from "../../src/lib/search/ebay";

function listing(overrides: Record<string, unknown> = {}) {
  return {
    title: "Sony WH-1000XM5 schwarz",
    subtitle: "Privat",
    link: "https://www.ebay.de/itm/110000000001?_skw=sony&hash=item1",
    product_id: "110000000001",
    condition: "Gebraucht",
    price: { raw: "EUR 169,00", extracted: 169 },
    shipping: { raw: "+EUR 6,19 Versand", extracted: 6.19 },
    buying_format: "buy_it_now",
    thumbnail: "https://i.example/1.webp",
    seller: {
      username: "beispielhaft",
      reviews: 212,
      positive_feedback_in_percentage: 99.5,
    },
    ...overrides,
  };
}

const read = (overrides: Record<string, unknown> = {}) =>
  readEbayAnswer({ organic_results: [listing(overrides)] })[0];

describe("what eBay is asked", () => {
  it("for used goods leaves out new ones and what is sold for parts", () => {
    const { LH_ItemCondition } = ebayQuestion({
      query: "Sony WH-1000XM5",
      condition: "used",
    });
    const asked = LH_ItemCondition?.split("|");

    expect(asked).toContain("3000");
    expect(asked).not.toContain("1000");
    expect(asked).not.toContain("7000");
  });

  it("is the condition that was asked for", () => {
    const conditionsOf = (condition: "new" | "used" | "any") =>
      ebayQuestion({ query: "x", condition }).LH_ItemCondition?.split("|");

    expect(conditionsOf("new")).toEqual(["1000"]);
    expect(conditionsOf("any")).toEqual([
      "1000",
      ...(conditionsOf("used") ?? []),
    ]);
  });

  it("leaves out auctions: a bid is no price", () => {
    expect(ebayQuestion({ query: "x", condition: "any" })).toMatchObject({
      engine: "ebay",
      ebay_domain: "ebay.de",
      buying_format: "BIN",
    });
  });
});

describe("what eBay answers", () => {
  it("is read with shipping and seller", () => {
    expect(read()).toMatchObject({
      origin: "ebay",
      rawTitle: "Sony WH-1000XM5 schwarz",
      price: 169,
      shipping: 6.19,
      currency: "EUR",
      merchant: "eBay - beispielhaft",
      secondHand: true,
      severalPrices: false,
      seller: { positive: 99.5, ratings: 212, stars: null, commercial: false },
    });
  });

  it("gets an address that is the same tomorrow", () => {
    // The delivered one holds the search it was found with.
    expect(read()?.url).toBe("https://www.ebay.de/itm/110000000001");
    expect(read({ product_id: undefined })?.url).toBeNull();
  });

  it.each([
    ["Gratis Lieferung innerhalb von 3 Tagen", 0],
    ["Kostenloser Versand", 0],
    ["Nur Abholung", null],
    [undefined, null],
    [{ raw: "Versand nicht angegeben" }, null],
  ])("states shipping: %j", (shipping, expected) => {
    expect(read({ shipping })?.shipping).toBe(expected);
  });

  it("says when one title stands for several prices", () => {
    // From 129 € for the case to 289 € for the headphones.
    expect(
      read({
        price: {
          from: { raw: "EUR 129,00", extracted: 129 },
          to: { raw: "EUR 289,00", extracted: 289 },
        },
      }),
    ).toMatchObject({ price: 129, severalPrices: true, currency: "EUR" });
  });

  it.each([
    ["Brandneu", false],
    ["Neu", false],
    ["Neu mit Etikett", false],
    ["Gebraucht", true],
    ["Generalüberholt – Hervorragend", true],
    // Not stated proves nothing either way.
    [undefined, false],
  ])("condition „%s“", (condition, secondHand) => {
    expect(read({ condition })?.secondHand).toBe(secondHand);
  });

  it("tells a shop from a private seller, and neither from unknown", () => {
    expect(read({ subtitle: "Gewerblich" })?.seller?.commercial).toBe(true);
    expect(read({ subtitle: "Privat" })?.seller?.commercial).toBe(false);
    expect(read({ subtitle: null })?.seller?.commercial).toBeNull();
  });

  it("keeps out an auction that was delivered all the same", () => {
    expect(read({ buying_format: "auction" })).toBeUndefined();
    expect(read({ buying_format: "accepts_offers" })).toBeDefined();
  });

  it("never invents a price", () => {
    expect(read({ price: null })).toMatchObject({
      price: null,
      currency: null,
    });
  });
});

describe("asking eBay", () => {
  it("goes through the search provider", async () => {
    let asked: URL | undefined;
    const offers = await searchEbay(
      { query: "Sony WH-1000XM5", condition: "used" },
      {
        env: { SERPAPI_KEY: "test" },
        fetch: (async (url: string) => {
          asked = new URL(url);
          return Response.json({ organic_results: [listing()] });
        }) as unknown as typeof fetch,
      },
    );

    expect(asked?.hostname).toBe("serpapi.com");
    expect(asked?.searchParams.get("_nkw")).toBe("Sony WH-1000XM5");
    expect(offers).toHaveLength(1);
  });
});

describe("a listing's own page", () => {
  const field = (title: string, value: string | null, type?: string) => ({
    title,
    value,
    ...(type !== undefined && { type }),
  });
  const item = (overrides: Record<string, unknown> = {}) => ({
    product_results: {
      title: "Sony WH-1000XM5 schwarz",
      short_description: "Ohne Ladekabel, sonst <wbr/>vollständig.",
      specifications: {
        groups: [
          {
            sections: [
              {
                fields: [
                  field(
                    "Artikelzustand",
                    "Gebraucht: Artikel wurde bereits benutzt. Ein Artikel mit Spuren.",
                    "condition",
                  ),
                  field("Farbe", " Schwarz "),
                  field("Herstellernummer", null),
                ],
              },
            ],
          },
        ],
      },
      ...overrides,
    },
  });

  it("is opened by the number in its address", () => {
    const item = ebayItemOf(read()!.url);

    expect(item).toBe("110000000001");
    expect(ebayItemQuestion(item!)).toEqual({
      engine: "ebay_product",
      ebay_domain: "ebay.de",
      product_id: "110000000001",
    });
  });

  it.each([
    null,
    "https://shop.example/itm/110000000001",
    "https://www.ebay.de/b/1",
  ])("is none behind %j", (url) => {
    expect(ebayItemOf(url)).toBeNull();
  });

  it("says what the seller filled in", () => {
    expect(readEbayItem(item())).toEqual({
      title: "Sony WH-1000XM5 schwarz",
      facts: [
        { name: "Artikelzustand", value: "Gebraucht" },
        { name: "Farbe", value: "Schwarz" },
      ],
      text: "Ohne Ladekabel, sonst vollständig.",
      others: [],
    });
  });

  it("does not repeat its title as a description", () => {
    const title = "Sony WH-1000XM5 schwarz";

    expect(readEbayItem(item({ short_description: title }))?.text).toBeNull();
    expect(
      readEbayItem(item({ short_description: null, specifications: null })),
    ).toEqual({ title, facts: [], text: null, others: [] });
  });

  it("is null when the listing is gone", async () => {
    const page = await fetchEbayItem("110000000001", {
      env: { SERPAPI_KEY: "test" },
      fetch: (async () =>
        Response.json({
          search_metadata: { status: "Success" },
          error: "eBay hasn't returned any results for this query.",
        })) as unknown as typeof fetch,
    });
    expect(page).toBeNull();
  });
});
