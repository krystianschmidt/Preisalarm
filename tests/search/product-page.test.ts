/** A product's page at Google, in the shape measured on 31 December 2026. */
import { describe, expect, it } from "vitest";

import {
  fetchProductPage,
  productPageQuestion,
  readProductPage,
} from "../../src/lib/search/product-page";

function store(overrides: Record<string, unknown> = {}) {
  return {
    name: "HiFi-Eck",
    title: "Kocharo KA-6200 Heißluftfritteuse 6 l",
    link: "https://hifi-eck.example/ka-6200?srsltid=AfmBOor",
    price: "84,90 €",
    extracted_price: 84.9,
    shipping: "+ 4,95 €",
    shipping_extracted: 4.95,
    rating: 4.7,
    reviews: 1200,
    ...overrides,
  };
}

function answer(overrides: Record<string, unknown> = {}) {
  return {
    product_results: {
      title: "Kocharo KA-6200",
      brand: "Kocharo",
      rating: 4.4,
      reviews: 830,
      stores: [store()],
      ratings: [
        { stars: 5, amount: 600 },
        { stars: 1, amount: 40 },
      ],
      user_reviews: [
        {
          title: "Leise ist anders",
          text: "Macht gute Pommes, brummt aber.",
          rating: 4,
          source: "Kocharo.example",
          user_name: "Beate B.",
          date: "3. November 2026",
        },
        { title: "Nur Sterne", text: null, rating: 5 },
      ],
      videos: [
        {
          title: "KA-6200 ausprobiert",
          link: "https://videos.example/1",
          channel: "Küchentest",
        },
        { title: "Ohne Adresse" },
      ],
      ...overrides,
    },
  };
}

const firstStore = (overrides: Record<string, unknown>) =>
  readProductPage(answer({ stores: [store(overrides)] }))?.stores[0];

describe("a product's page", () => {
  it("is opened with the token of an offer, with all shops", () => {
    expect(productPageQuestion("eyJ")).toEqual({
      engine: "google_immersive_product",
      page_token: "eyJ",
      more_stores: "1",
    });
  });

  it("names each shop with shipping and its own address", () => {
    expect(readProductPage(answer())?.stores[0]).toMatchObject({
      origin: "stores",
      rawTitle: "Kocharo KA-6200 Heißluftfritteuse 6 l",
      price: 84.9,
      shipping: 4.95,
      currency: "EUR",
      merchant: "HiFi-Eck",
      url: "https://hifi-eck.example/ka-6200",
    });
  });

  it("keeps the stars of the shop apart from those of the product", () => {
    expect(readProductPage(answer())?.stores[0]).toMatchObject({
      rating: 4.4,
      reviews: 830,
      seller: { stars: 4.7, ratings: 1200 },
    });
  });

  it.each([
    ["Kostenlos", undefined, 0],
    ["+ 4,95 €", 4.95, 4.95],
    ["Abholung heute", undefined, null],
    [undefined, undefined, null],
  ])("states shipping: %s", (shipping, shipping_extracted, expected) => {
    expect(firstStore({ shipping, shipping_extracted })?.shipping).toBe(
      expected,
    );
  });

  it("does not take „0 ratings“ for an answer", () => {
    expect(firstStore({ reviews: 0 })?.seller?.ratings).toBeNull();
  });

  it("falls back to the product's title where a shop states none", () => {
    expect(firstStore({ title: null })?.rawTitle).toBe("Kocharo KA-6200");
  });

  it("brings what buyers wrote, without who wrote it", () => {
    const page = readProductPage(answer());

    expect(page?.opinions).toEqual([
      {
        title: "Leise ist anders",
        text: "Macht gute Pommes, brummt aber.",
        stars: 4,
        source: "Kocharo.example",
      },
    ]);
    expect(JSON.stringify(page)).not.toContain("Beate");
  });

  it("brings the spread of the stars and the videos that can be opened", () => {
    expect(readProductPage(answer())).toMatchObject({
      brand: "Kocharo",
      spread: [
        { stars: 5, count: 600 },
        { stars: 1, count: 40 },
      ],
      videos: [
        {
          title: "KA-6200 ausprobiert",
          url: "https://videos.example/1",
          by: "Küchentest",
        },
      ],
    });
  });

  it("may be next to empty", () => {
    expect(
      readProductPage({ product_results: { title: "Kocharo KA-6200" } }),
    ).toEqual({
      title: "Kocharo KA-6200",
      brand: null,
      rating: null,
      reviews: null,
      spread: [],
      opinions: [],
      videos: [],
      stores: [],
    });
  });

  it("is null when the search found none", async () => {
    const page = await fetchProductPage("eyJ", {
      env: { SERPAPI_KEY: "test" },
      fetch: (async () =>
        Response.json({
          search_metadata: { status: "Success" },
          error: "Google hasn't returned any results for this query.",
        })) as unknown as typeof fetch,
    });
    expect(page).toBeNull();
  });
});
