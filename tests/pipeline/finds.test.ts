import { beforeEach, describe, expect, it } from "vitest";

import { Finds } from "../../src/lib/pipeline/finds";
import { listingKey } from "../../src/lib/search/offer";
import { aPage, euroOffer } from "../helpers/finds";

const TITLE = "Sony WH-1000XM5 schwarz";

const atGoogle = euroOffer(TITLE, 259, {
  merchant: "Technikhaus",
  url: "https://www.google.example/shopping/product/1",
});

const atTheShop = euroOffer("Sony WH-1000XM5", 259, {
  origin: "stores",
  merchant: "technikhaus",
  shipping: 4.95,
  url: "https://technikhaus.example/wh-1000xm5",
});

let finds: Finds;

beforeEach(() => {
  finds = new Finds();
});

describe("the same offer found twice", () => {
  it("counts once, and both sightings are reported", () => {
    finds.add([atGoogle, euroOffer("Etwas anderes", 20)]);
    finds.add([{ ...atGoogle }]);

    expect(finds.offers).toHaveLength(2);
    expect(finds).toMatchObject({ seen: 3, repeats: 1 });
  });

  it("is two offers when another shop sells it on the same page", () => {
    // The second one may be the cheaper one.
    finds.add([atGoogle, { ...atGoogle, merchant: "Klangwelt", price: 249 }]);

    expect(finds.offers.map(({ price }) => price)).toEqual([259, 249]);
  });
});

describe("what eBay lists itself", () => {
  const shown = euroOffer(TITLE, 189, {
    merchant: "eBay - klangfreund",
    url: "https://www.google.example/shopping/product/2",
  });
  const listed = euroOffer(TITLE.toUpperCase(), 189, {
    origin: "ebay",
    merchant: "eBay",
    shipping: 5.49,
    secondHand: true,
    url: "https://www.ebay.example/itm/2",
  });

  it("replaces what Google shows of it", () => {
    finds.add([shown, atGoogle]);
    finds.addFromEbay([listed]);

    expect(finds.offers).toEqual([atGoogle, listed]);
    expect(finds).toMatchObject({ seen: 3, repeats: 1 });
  });

  it("leaves alone what costs something else, or is sold elsewhere", () => {
    finds.add([
      { ...shown, price: 195 },
      { ...atGoogle, price: 189 },
    ]);
    finds.addFromEbay([listed]);

    expect(finds.offers).toHaveLength(3);
    expect(finds.repeats).toBe(0);
  });
});

describe("the shops on a product's page", () => {
  const same = () => true;

  it("tell an offer that is known its shipping and its own address", () => {
    finds.add([atGoogle]);
    finds.addStores([atTheShop], same);

    expect(finds.offers).toEqual([
      { ...atGoogle, shipping: 4.95, shopUrl: atTheShop.url },
    ]);
    expect(finds).toMatchObject({ seen: 2, repeats: 1 });
  });

  it("are offers of their own where the search did not name them", () => {
    finds.add([atGoogle]);
    finds.addStores(
      [atTheShop, { ...atTheShop, merchant: "Klangwelt", price: 239 }],
      same,
    );

    expect(
      finds.offers.map(({ merchant, price }) => [merchant, price]),
    ).toEqual([
      ["Technikhaus", 259],
      ["Klangwelt", 239],
    ]);
  });

  it("do not speak for another product of the same shop at the same price", () => {
    finds.add([atGoogle]);
    finds.addStores([atTheShop], () => false);

    expect(finds.offers).toEqual([atGoogle, atTheShop]);
  });

  it("are known by their title as well, whatever product it is", () => {
    finds.add([atGoogle]);
    finds.addStores([{ ...atTheShop, rawTitle: TITLE }], () => false);

    expect(finds.offers).toMatchObject([{ shopUrl: atTheShop.url }]);
  });

  it("can be filed under the product they belong to", () => {
    const another = euroOffer("Etwas anderes", 20);
    const klangwelt = { ...atTheShop, merchant: "Klangwelt", price: 239 };
    finds.add([atGoogle, another]);
    finds.fileUnder(
      "WH-1000XM5",
      finds.addStores([atTheShop, klangwelt], same),
    );

    expect(
      finds.offers.map(({ merchant, product }) => [merchant, product]),
    ).toEqual([
      ["Technikhaus", "WH-1000XM5"],
      ["Beispielshop", null],
      ["Klangwelt", "WH-1000XM5"],
    ]);
  });
});

describe("what an earlier day had found out", () => {
  const yesterday = { ...atGoogle, shipping: 4.95, shopUrl: atTheShop.url };

  it("still counts while the price is the same", () => {
    // Otherwise the offer would be 4,95 € cheaper on every day its page is not
    // opened, and the chart would show a price that never moved.
    finds.add([atGoogle]);
    finds.recall([yesterday]);

    expect(finds.offers).toEqual([yesterday]);
  });

  it.each([
    ["the price has changed", { price: 249 }],
    ["the currency has changed", { currency: "CHF" }],
  ])("is dropped when %s", (_, change) => {
    const now = { ...atGoogle, ...change };
    finds.add([now]);
    finds.recall([yesterday]);

    expect(finds.offers).toEqual([now]);
  });

  it("keeps the product an offer belongs to, whatever it costs now", () => {
    finds.add([{ ...atGoogle, price: 249 }]);
    finds.recall([{ ...yesterday, product: "WH-1000XM5" }]);

    expect(finds.offers).toMatchObject([
      { product: "WH-1000XM5", shipping: null },
    ]);
  });

  it("does not replace what was found today", () => {
    const today = {
      ...atGoogle,
      shipping: 0,
      shopUrl: "https://technikhaus.example/neu",
    };
    finds.add([today]);
    finds.recall([yesterday]);

    expect(finds.offers).toEqual([today]);
  });

  it("does not bring back an offer that is gone", () => {
    finds.recall([yesterday]);

    expect(finds.offers).toEqual([]);
  });
});

describe("what an advertisement asked on an earlier day", () => {
  const silent = euroOffer("Kinderfahrrad 16 Zoll", null, {
    origin: "classifieds",
    merchant: "Kleinanzeigen",
    currency: null,
  });
  const asking = {
    ...silent,
    price: 80,
    currency: "EUR",
    negotiable: true,
    pickupOnly: true,
  };

  it("still counts where the search does not say it today", () => {
    finds.add([silent]);
    finds.recall([asking]);

    expect(finds.offers).toEqual([asking]);
  });

  it("gives way to what it asks now", () => {
    const now = { ...asking, price: 60, negotiable: false };
    finds.add([now]);
    finds.recall([asking]);

    expect(finds.offers).toEqual([now]);
  });
});

describe("what the page of an offer says", () => {
  const page = aPage({ title: "Sony WH-1000XM5 schwarz, B-Ware" });

  it("is noted with the offer, and with no other", () => {
    const other = euroOffer("Etwas anderes", 20);
    finds.add([atGoogle, other]);
    finds.note(listingKey(atGoogle), page);
    finds.note("gibt es nicht", page);

    expect(finds.offers).toEqual([{ ...atGoogle, page }, other]);
  });

  it("is still known the next day, whatever it costs then", () => {
    finds.add([{ ...atGoogle, price: 249 }]);
    finds.recall([{ ...atGoogle, page }]);

    expect(finds.offers).toEqual([{ ...atGoogle, price: 249, page }]);
  });

  it("is forgotten once it is called otherwise", () => {
    // Behind the address there may be another thing by now.
    const renamed = { ...atGoogle, rawTitle: "Sony WH-1000XM6" };
    finds.add([renamed]);
    finds.recall([{ ...atGoogle, page }]);

    expect(finds.offers).toEqual([renamed]);
  });
});
