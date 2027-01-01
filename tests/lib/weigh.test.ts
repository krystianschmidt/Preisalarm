/** Which offer is worth its price. Every number in here is chosen. */
import { describe, expect, it } from "vitest";

import type { OfferReading } from "../../src/lib/assistant/reading";
import type { ReportVerdict } from "../../src/lib/assistant/verdict";
import type { RawOffer, Seller } from "../../src/lib/search/offer";
import {
  validateSpec,
  type ProductSpec,
  type QualityPriority,
} from "../../src/lib/spec";
import { contenderOf, weigh } from "../../src/lib/weigh";
import { aPage, aReading, euroOffer } from "../helpers/finds";

const headphones = validateSpec({
  type: "category",
  title: "Kopfhörer mit Geräuschunterdrückung",
  category: "Kopfhörer",
  condition: "any",
  searchQueries: ["Kopfhörer Noise Cancelling"],
});

const going = (priority: QualityPriority, more: Partial<ProductSpec> = {}) => ({
  ...headphones,
  ...more,
  quality: { priority },
});

/** An offer of a model of its own, unless the reading says otherwise. */
function offered(
  title: string,
  price: number,
  facts: Partial<RawOffer> = {},
  reading: Partial<OfferReading> = {},
) {
  return contenderOf(
    headphones,
    euroOffer(title, price, facts),
    aReading({ brand: title, model: `${title} 100`, ...reading }),
    1,
  )!;
}

/** The titles, the best first. */
const order = (
  spec: ProductSpec,
  contenders: Parameters<typeof weigh>[1],
  reports?: ReadonlyMap<string, ReportVerdict>,
) =>
  weigh(spec, contenders, reports).map(
    ({ contender }) => contender.offer.rawTitle,
  );

const LOVED = { rating: 4.8, reviews: 1000 };
const PANNED = { rating: 3.4, reviews: 1000 };

// ---------------------------------------------------------------------------

describe("how much quality counts is up to the user", () => {
  const plain = offered("Plain", 100);
  const loved = (price: number) => offered("Loved", price, LOVED);

  it("not at all: only the price does", () => {
    expect(order(going("price"), [loved(101), plain])).toEqual([
      "Plain",
      "Loved",
    ]);
  });

  it("some: what is well rated may cost a little more", () => {
    expect(order(going("balanced"), [plain, loved(120)])[0]).toBe("Loved");
    expect(order(going("balanced"), [plain, loved(150)])[0]).toBe("Plain");
  });

  it("a lot: it may cost a good deal more", () => {
    expect(order(going("quality"), [plain, loved(150)])[0]).toBe("Loved");
    expect(order(going("quality"), [plain, loved(200)])[0]).toBe("Plain");
  });

  it.each([
    ["balanced", 4 / 3],
    ["quality", 2],
  ] as const)("never by more than the screen says: %s", (priority, times) => {
    // Everything that can speak for a product at once, against an average one.
    const [best] = weigh(
      going(priority, { brandAllowlist: ["Best"] }),
      [
        offered(
          "Best",
          100,
          { rating: 5, reviews: 1_000_000 },
          { tier: "high" },
        ),
      ],
      new Map([["BEST100", "good"]]),
    );

    expect(best!.contender.value / best!.weight).toBeCloseTo(times, 2);
  });
});

describe("what speaks for a product", () => {
  const spec = going("balanced");
  const same = (
    first: string,
    second: string,
    ...rest: [ReturnType<typeof offered>[], ReadonlyMap<string, ReportVerdict>?]
  ) => expect(order(spec, ...rest)).toEqual([first, second]);

  it("is what many people say, more than what three do", () => {
    same("Many", "Three", [
      offered("Three", 100, { rating: 5, reviews: 3 }),
      offered("Many", 100, { rating: 4.6, reviews: 1000 }),
    ]);
  });

  it("is what tests and buyers write about it", () => {
    same(
      "Praised",
      "Slated",
      [offered("Slated", 100, LOVED), offered("Praised", 105, LOVED)],
      new Map([
        ["PRAISED100", "good"],
        ["SLATED100", "bad"],
      ]),
    );
  });

  it("is a brand that does well in this category", () => {
    same("Known", "Noname", [
      offered("Noname", 100, {}, { tier: "basic" }),
      offered("Known", 105, {}, { tier: "high" }),
    ]);
  });

  it("is a brand at all: a title without one counts less than a plain make", () => {
    const nameless = (reading: Partial<OfferReading> = {}) =>
      offered("Nameless", 100, {}, { brand: null, model: null, ...reading });
    same("Plain", "Nameless", [
      nameless(),
      offered("Plain", 105, {}, { tier: "basic" }),
    ]);

    const notes = (contender: ReturnType<typeof offered>, by = spec) =>
      weigh(by, [contender])[0]?.quality.map(({ text }) => text);
    expect(notes(nameless())).toEqual(["Keine Marke genannt"]);
    // A maker nobody can place is still one.
    expect(notes(nameless({ brand: "Klangwerk" }))).toEqual([]);
    // Nobody has read the title, or it is known what is being sold.
    expect(notes({ ...nameless(), reading: null })).toEqual([]);
    expect(notes(nameless(), { ...spec, type: "concrete" })).toEqual([]);
  });

  it("is a brand the user prefers, even without the assistant", () => {
    const wanted = {
      ...offered("Wunsch Kopfhörer", 105),
      reading: null,
      model: null,
    };
    const contenders = [offered("Plain", 100), wanted];
    const preferring = going("balanced", { brandAllowlist: ["Wunsch"] });

    expect(order(preferring, contenders)[0]).toBe("Wunsch Kopfhörer");
    expect(order(spec, contenders)[0]).toBe("Plain");

    // Only the shop's own title may name it.
    const short = {
      ...wanted,
      offer: {
        ...wanted.offer,
        rawTitle: "Kopfhörer",
        page: aPage({ title: "Wunsch Kopfhörer" }),
      },
    };
    expect(order(preferring, [contenders[0]!, short])[0]).toBe("Kopfhörer");

    // Where nothing else is let through it is no advantage, and no news.
    const [only] = weigh(
      {
        ...preferring,
        matchRules: { ...preferring.matchRules, mustMatchBrand: true },
      },
      [wanted],
    );
    expect(only?.quality).toEqual([]);
  });

  it("holds for every offer of the model, wherever it was said", () => {
    const [first, second] = weigh(spec, [
      offered("Loved", 200, LOVED),
      {
        ...offered("eBay-Fund", 120, { secondHand: true }),
        model: { key: "LOVED100", name: "Loved 100" },
      },
    ]);

    expect(first?.contender.offer.rawTitle).toBe("eBay-Fund");
    expect(first?.quality).toEqual(second?.quality);
    expect(first?.quality[0]?.text).toBe("4,8 Sterne aus 1000 Bewertungen");
  });

  it("holds for every offer of a product that is one model", () => {
    const weighed = weigh({ ...spec, type: "concrete" }, [
      { ...offered("Shop", 200, LOVED), model: null },
      { ...offered("Privat", 120), model: null },
    ]);

    expect(weighed.map(({ quality }) => quality.length)).toEqual([1, 1]);
  });
});

describe("what speaks against a single offer", () => {
  const spec = going("balanced");
  const seller = (facts: Partial<Seller>): Partial<RawOffer> => ({
    seller: {
      stars: null,
      positive: null,
      ratings: null,
      commercial: null,
      ...facts,
    },
  });

  it("is that it is used: it has to be a quarter cheaper", () => {
    const used = (price: number) =>
      offered("Used", price, { secondHand: true });
    const fresh = offered("New", 100);

    expect(order(spec, [used(76), fresh])[0]).toBe("New");
    expect(order(spec, [used(74), fresh])[0]).toBe("Used");
  });

  it("is a seller nobody has rated: only a real saving makes up for it", () => {
    const risky = (price: number) =>
      offered("Risky", price, seller({ ratings: 0 }));
    const proven = offered(
      "Proven",
      100,
      seller({ ratings: 900, positive: 99 }),
    );

    expect(order(spec, [risky(98), proven])[0]).toBe("Proven");
    expect(order(spec, [risky(90), proven])[0]).toBe("Risky");
  });

  it.each([
    [{ ratings: 0 }, "Verkäufer noch ohne Bewertung"],
    [{ ratings: 1 }, "Verkäufer mit erst 1 Bewertung"],
    [{ ratings: 4 }, "Verkäufer mit erst 4 Bewertungen"],
    // Rounded down: 96,9 % is not what is asked for, and must not look like it.
    [{ ratings: 80, positive: 96.9 }, "Verkäufer nur zu 96 % positiv bewertet"],
    [{ stars: 3.2, ratings: 40 }, "Händler nur mit 3,2 Sternen bewertet"],
  ])("is said in words: %o", (facts, words) => {
    const [entry] = weigh(spec, [offered("X", 100, seller(facts))]);

    expect(entry?.notes).toEqual([{ text: words, tone: "bad" }]);
  });

  it.each([
    [{ ratings: 80, positive: 99.1 }],
    [{ stars: 4.4, ratings: 40 }],
    // Two angry customers are no picture of a shop.
    [{ stars: 1.5, ratings: 2 }],
    [{ commercial: true }],
  ])("is nothing where nothing is wrong: %o", (facts) => {
    expect(weigh(spec, [offered("X", 100, seller(facts))])[0]?.notes).toEqual(
      [],
    );
  });
});

describe("what is said about a product", () => {
  const notesOf = (
    ...[facts, reading, report]: [
      Partial<RawOffer>,
      Partial<OfferReading>?,
      ReportVerdict?,
    ]
  ) =>
    weigh(
      going("balanced"),
      [offered("Norda", 100, facts, reading)],
      report && new Map([["NORDA100", report]]),
    )[0]?.quality.map(({ text, tone }) => `${tone}: ${text}`);

  it("is what it rests on, and whether that is good", () => {
    expect(notesOf(LOVED, { tier: "high" }, "good")).toEqual([
      "good: 4,8 Sterne aus 1000 Bewertungen",
      "good: Tests und Erfahrungen überwiegend gut",
      "good: Norda gilt hier als hochwertig",
    ]);
    expect(notesOf(PANNED, { tier: "basic" }, "bad")).toEqual([
      "bad: 3,4 Sterne aus 1000 Bewertungen",
      "bad: Tests und Erfahrungen überwiegend schlecht",
      "bad: Norda ist eine einfache Marke",
    ]);
  });

  it("is nothing where nothing is known, or nothing worth saying", () => {
    expect(notesOf({})).toEqual([]);
    expect(notesOf({ rating: 4.9, reviews: 0 }, { tier: "mid" })).toEqual([]);
  });
});

describe("the price that is compared", () => {
  const tyres = validateSpec({
    type: "category",
    title: "Winterreifen",
    category: "Winterreifen",
    quantity: 4,
    priceThreshold: { scope: "total", amount: 480 },
    searchQueries: ["Winterreifen"],
  });
  const single = euroOffer("Norda Winterreifen", 100, { shipping: 5 });

  it("is what the wanted quantity costs, shipping included", () => {
    expect(contenderOf(tyres, single, null, 1)?.value).toBe(420);
    expect(contenderOf(tyres, single, null, 4)?.value).toBe(105);
  });

  it("does not exist where no price is named", () => {
    expect(contenderOf(tyres, { ...single, price: null }, null, 1)).toBeNull();
  });
});
