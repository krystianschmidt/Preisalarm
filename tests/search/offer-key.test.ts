/** Recognising an offer by the addresses Google really delivered. */
import { describe, expect, it } from "vitest";

import { offerKey, pageKey } from "../../src/lib/offer-key";
import { REAL_ANSWERS, realOffers } from "../helpers/real-answers";

const byKey = (file: (typeof REAL_ANSWERS)[keyof typeof REAL_ANSWERS]) =>
  new Map(realOffers(file).map((offer) => [offerKey(offer.url!), offer]));

describe("recognising an offer", () => {
  it.each(Object.values(REAL_ANSWERS))("tells the 40 in %s apart", (file) => {
    expect(byKey(file).size).toBe(40);
  });

  it("still knows them an hour later", () => {
    const before = byKey(REAL_ANSWERS.tyresByBrand);
    const again = [...byKey(REAL_ANSWERS.tyresByBrandAgain)].flatMap(
      ([key, offer]) => {
        const then = before.get(key);
        return then === undefined ? [] : [{ then, now: offer }];
      },
    );

    expect(again).toHaveLength(38);
    for (const { then, now } of again) {
      expect([now.merchant, now.rawTitle]).toEqual([
        then.merchant,
        then.rawTitle,
      ]);
    }

    // What the address alone would have taken for two new offers.
    expect(again.filter(({ then, now }) => then.url !== now.url)).toHaveLength(
      2,
    );
  });

  it("knows the one that two searches found", () => {
    const tyres = byKey(REAL_ANSWERS.tyres);
    const both = [...byKey(REAL_ANSWERS.tyresByBrand)].filter(([key]) =>
      tyres.has(key),
    );

    expect(both.map(([, offer]) => offer)).toMatchObject([
      {
        rawTitle: "Continental IceContact 3",
        merchant: "Tirendo.de",
        price: 124.83,
      },
    ]);
  });

  it("reads the number however the address is written", () => {
    expect(
      offerKey(
        "https://www.google.de/search?prds=productid%3A2%2CheadlineOfferDocid%3A3",
      ),
    ).toBe(
      offerKey(
        "https://www.google.de/search?q=x&prds=productid:9,headlineOfferDocid:3",
      ),
    );
  });

  it("takes every other address as it stands", () => {
    const url = "https://example.test/angebot?id=3";
    expect(offerKey(url)).toBe(url);
  });
});

describe("recognising a page", () => {
  const atGoogle = (prds: string) =>
    `https://www.google.de/search?ibp=oshop&q=x&prds=${prds}`;

  it("is the same for two offers that stand on it", () => {
    const first = atGoogle("catalogid:7,headlineOfferDocid:1");
    const second = atGoogle("catalogid%3A7%2CheadlineOfferDocid%3A2");

    expect(pageKey(first)).toBe(pageKey(second));
    expect(offerKey(first)).not.toBe(offerKey(second));
    expect(pageKey(atGoogle("catalogid:8,headlineOfferDocid:1"))).not.toBe(
      pageKey(first),
    );
  });

  it("is the offer's own where it stands on no product's page", () => {
    const alone = atGoogle("headlineOfferDocid:1");
    const listing = "https://www.ebay.de/itm/110000000001";

    expect(pageKey(alone)).toBe(offerKey(alone));
    expect(pageKey(listing)).toBe(listing);
  });
});
