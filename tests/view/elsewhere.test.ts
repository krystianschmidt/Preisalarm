/** Links for looking on one's own. Nothing here is ever fetched. */
import { describe, expect, it } from "vitest";

import { validateSpec } from "../../src/lib/spec";
import { linksElsewhere } from "../../src/lib/view/elsewhere";

const fridge = {
  type: "category",
  title: "Kühlschrank 60 cm",
  category: "Kühlschrank",
  condition: "any",
  priceThreshold: { scope: "total", amount: 399.5 },
  searchQueries: ["Kühlschrank 60 cm leise"],
  usedQuery: "Kühlschrank 60 cm",
};

const links = (changes: Record<string, unknown> = {}) =>
  Object.fromEntries(
    linksElsewhere(validateSpec({ ...fridge, ...changes })).map(
      ({ label, url }) => [label, new URL(url)],
    ),
  );

describe("where to look on one's own", () => {
  it("leads to used goods with the search and the limit filled in", () => {
    const { Kleinanzeigen, eBay } = links({ usedMaxPrice: 200 });

    expect(Kleinanzeigen?.href).toBe(
      "https://www.kleinanzeigen.de/s-preis::200/k%C3%BChlschrank-60-cm/k0",
    );
    expect(eBay?.origin).toBe("https://www.ebay.de");
    expect(Object.fromEntries(eBay!.searchParams)).toEqual({
      _nkw: "Kühlschrank 60 cm",
      LH_ItemCondition: "3000",
      LH_BIN: "1",
      _udhi: "200",
    });
  });

  it("goes by the target where no limit for used goods is set", () => {
    expect(links().eBay?.searchParams.get("_udhi")).toBe("400");
  });

  it("goes by the target alone where nothing new is wanted", () => {
    const { eBay } = links({ condition: "used", usedMaxPrice: 900 });
    expect(eBay?.searchParams.get("_udhi")).toBe("400");
  });

  it("means the whole purchase, also where the target is per piece", () => {
    const chairs = {
      quantity: 6,
      priceThreshold: { scope: "per_unit", amount: 40 },
    };

    expect(links(chairs).eBay?.searchParams.get("_udhi")).toBe("240");
  });

  it("sets no limit where the user has set none", () => {
    const { Kleinanzeigen, eBay } = links({ priceThreshold: undefined });

    expect(Kleinanzeigen?.pathname).toBe("/s-k%C3%BChlschrank-60-cm/k0");
    expect(eBay?.searchParams.has("_udhi")).toBe(false);
  });

  it("offers no used goods to whoever wants a new one", () => {
    expect(Object.keys(links({ condition: "new" }))).toEqual(["idealo"]);
  });

  it("searches idealo for what is searched for here", () => {
    expect(links().idealo?.searchParams.get("q")).toBe(
      "Kühlschrank 60 cm leise",
    );
  });

  it("keeps a word from becoming a part of the address", () => {
    const { Kleinanzeigen } = links({ usedQuery: "Regal 80/40 & Tür?" });

    expect(Kleinanzeigen?.pathname).toBe(
      "/s-preis::400/regal-80%2F40-%26-t%C3%BCr%3F/k0",
    );
    expect(Kleinanzeigen?.search).toBe("");
  });
});
