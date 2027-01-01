import { describe, expect, it } from "vitest";

import {
  anOffer,
  listingKey,
  rawOfferSchema,
  shopAddress,
  titlesOf,
  totalPriceOf,
  webAddress,
} from "../../src/lib/search/offer";
import { aPage } from "../helpers/finds";

describe("how an offer is called", () => {
  const rawTitle = "Sony WH-1000XM5";

  it("is the shop's own title first, and the one it was found by", () => {
    const own = "Sony WH-1000XM5 schwarz, B-Ware";

    expect(titlesOf({ rawTitle, page: aPage({ title: own }) })).toEqual([
      own,
      rawTitle,
    ]);
  });

  it.each([undefined, null, aPage(), aPage({ title: rawTitle })])(
    "is one title where the page adds none: %j",
    (page) => {
      expect(
        titlesOf({ rawTitle, ...(page !== undefined && { page }) }),
      ).toEqual([rawTitle]);
    },
  );
});

describe("what is not known", () => {
  it("stays null and never becomes a price", () => {
    const offer = anOffer({ rawTitle: "Sony WH-1000XM5" });

    expect(offer).toMatchObject({ price: null, shipping: null, rating: null });
    expect(totalPriceOf(offer)).toBeNull();
  });

  it("is filled in for an offer stored before a field existed", () => {
    expect(rawOfferSchema.parse({ rawTitle: "Sony", price: 249 })).toEqual(
      anOffer({ rawTitle: "Sony", price: 249 }),
    );
  });
});

describe("what has to be paid", () => {
  it.each([
    [249, 4.95, 253.95],
    [249, 0, 249],
    // Not stated is not free, but it is all there is to go by.
    [249, null, 249],
    [null, 4.95, null],
  ])("%s plus %s is %s", (price, shipping, total) => {
    expect(totalPriceOf({ price, shipping })).toBe(total);
  });
});

describe("recognising a listing", () => {
  const listing = { merchant: "HiFi-Eck", rawTitle: "Sony WH-1000XM5" };

  it("goes by merchant and address, whatever it is called today", () => {
    const url = "https://shop.example/xm5";
    expect(listingKey({ ...listing, url })).toBe(
      listingKey({ merchant: "HiFi-Eck", rawTitle: "Umbenannt", url }),
    );
    // Two shops can stand behind one page, and the second may be cheaper.
    expect(listingKey({ ...listing, url })).not.toBe(
      listingKey({ ...listing, merchant: "TonWerk", url }),
    );
  });

  it("goes by the title where there is no address", () => {
    expect(listingKey({ ...listing, url: null })).not.toBe(
      listingKey({ ...listing, rawTitle: "Sony WF-1000XM5", url: null }),
    );
  });
});

describe("an address", () => {
  it.each(["javascript:alert(1)", "data:text/html,x", "kein Link", null])(
    "is never made out of %j",
    (url) => {
      expect(webAddress(url)).toBeNull();
      expect(shopAddress(url)).toBeNull();
    },
  );

  it("loses what a shop adds to recognise the visitor", () => {
    expect(
      shopAddress(
        "https://shop.example/xm5?farbe=schwarz&srsltid=AfmBOor&utm_source=google&gclid=1",
      ),
    ).toBe("https://shop.example/xm5?farbe=schwarz");
  });
});
