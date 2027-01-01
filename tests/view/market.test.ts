/** What the product page says can be bought, and which of it is worth it. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  acceptOffer,
  excludeOffer,
  setModelExcluded,
} from "../../src/db/decisions";
import { storeModelDetails } from "../../src/db/models";
import type { ReportVerdict } from "../../src/lib/assistant/verdict";
import type { ModelDetails } from "../../src/lib/model-details";
import { readStanding } from "../../src/lib/pipeline/situation";
import { formatPriceWithUnit } from "../../src/lib/price/format";
import type { RawOffer } from "../../src/lib/search/offer";
import { validateSpec } from "../../src/lib/spec";
import { EVERY_OFFER, type OfferFilter } from "../../src/lib/ui/offer-filter";
import {
  loadMarket,
  type AdView,
  type MarketView,
} from "../../src/lib/view/market";
import { createTempDatabase, type TempDatabase } from "../db/helpers";
import {
  aPage,
  aReading,
  euroOffer,
  find,
  onRecord,
  track,
} from "../helpers/finds";
import { normalizeSpaces } from "../helpers/text";

const NOW = new Date("2027-01-05T12:00:00");
const TODAY = new Date("2027-01-05T06:00:00");
const YESTERDAY = new Date("2027-01-04T06:00:00");

const fridge = {
  type: "category",
  title: "Kühlschrank 60 cm",
  category: "Kühlschrank",
  condition: "any",
  priceThreshold: { scope: "total", amount: 300 },
  searchQueries: ["Kühlschrank 60 cm"],
  matchRules: { mustInclude: ["Kühlschrank"] },
};

let ctx: TempDatabase;

beforeEach(() => {
  ctx = createTempDatabase();
});
afterEach(() => {
  ctx.cleanup();
});

const tracking = (changes: Record<string, unknown> = {}) =>
  track(ctx.db, validateSpec({ ...fridge, ...changes }));

const market = (
  productId: number,
  filter: Partial<OfferFilter> = {},
  now = NOW,
): MarketView =>
  loadMarket(
    ctx.db,
    readStanding(ctx.db, productId)!,
    { ...EVERY_OFFER, ...filter },
    now,
  );

/** An offer whose model the assistant has named. */
const of = (
  model: string,
  price: number,
  facts: Partial<RawOffer> = {},
): [RawOffer, ReturnType<typeof aReading>] => [
  euroOffer(`Kühlschrank ${model} ${facts.merchant ?? "Shop"}`, price, facts),
  aReading({ brand: "Norda", model }),
];

const shownAs = (view: MarketView) =>
  view.recommended.map(({ label, offer }) => [
    label,
    offer.title.replace("Kühlschrank ", ""),
  ]);

const LOVED = { rating: 4.8, reviews: 900 };

// ---------------------------------------------------------------------------

describe("the recommendation", () => {
  it("names the best buy first and then the cheapest one", () => {
    const id = tracking();
    find(ctx.db, id, [of("KS 1", 199), of("KS 2", 229, LOVED)], TODAY);

    const view = market(id);
    expect(shownAs(view)).toEqual([
      ["Empfehlung", "KS 2 Shop"],
      ["Am günstigsten", "KS 1 Shop"],
    ]);

    const [best, cheapest] = view.recommended;
    expect(best?.model).toBe("Norda KS 2");
    expect(best?.reasons.map(({ text }) => text)).toEqual([
      "4,8 Sterne aus 900 Bewertungen",
    ]);
    // What the better one costs more, for whoever would rather save it.
    expect(normalizeSpaces(best?.surcharge ?? "")).toBe(
      "Aufpreis zum günstigsten: 30,00 €",
    );
    expect(cheapest?.surcharge).toBeNull();
  });

  it("gives a reason, also where nothing is known about the product", () => {
    const id = tracking();
    const reasons = (view: MarketView) =>
      view.recommended.map(({ label, reasons: said }) => [
        label,
        ...said.map(({ text }) => text),
      ]);
    find(
      ctx.db,
      id,
      [
        of("KS 1", 280),
        of("KS 2", 250, { secondHand: true, merchant: "Privat" }),
      ],
      TODAY,
    );

    expect(reasons(market(id))).toEqual([
      ["Empfehlung", "Neu statt gebraucht"],
      ["Am günstigsten", "Keine Bewertungen bekannt"],
    ]);
  });

  it("is only about the price where that is all the user wants", () => {
    const id = tracking({ quality: { priority: "price" } });
    find(ctx.db, id, [of("KS 1", 199), of("KS 2", 200, LOVED)], TODAY);

    const view = market(id);
    expect(view.priority).toBe("price");
    expect(shownAs(view)[0]).toEqual(["Am günstigsten", "KS 1 Shop"]);
    expect(shownAs(view).map(([label]) => label)).not.toContain("Empfehlung");
  });

  it("shows the same offer once, however much speaks for it", () => {
    const id = tracking();
    find(ctx.db, id, [of("KS 1", 199, LOVED), of("KS 2", 299)], TODAY);

    expect(shownAs(market(id))).toEqual([["Empfehlung", "KS 1 Shop"]]);
  });

  it("points out the best rated one where that is another model", () => {
    const id = tracking();
    find(
      ctx.db,
      id,
      [
        of("KS 1", 199),
        of("KS 2", 900, LOVED),
        // Five stars from a handful of people are no title.
        of("KS 3", 950, { rating: 5, reviews: 9 }),
      ],
      TODAY,
    );

    expect(shownAs(market(id))).toEqual([
      ["Empfehlung", "KS 1 Shop"],
      ["Am besten bewertet", "KS 2 Shop"],
    ]);
  });

  it("does not call one shop's offer the best rated of a single model", () => {
    const id = tracking({ type: "concrete", title: "Kühlschrank KS 1" });
    find(
      ctx.db,
      id,
      [of("KS 1", 199), of("KS 1", 299, { ...LOVED, merchant: "Teuer" })],
      TODAY,
    );

    expect(shownAs(market(id))).toEqual([["Empfehlung", "KS 1 Shop"]]);
  });

  it("names a new one beside used ones, and the other way round", () => {
    const id = tracking();
    const used = of("KS 1", 90, { secondHand: true, merchant: "Privat" });
    find(ctx.db, id, [used, of("KS 1", 280)], TODAY);

    expect(shownAs(market(id))).toEqual([
      ["Empfehlung", "KS 1 Privat"],
      ["Lieber neu", "KS 1 Shop"],
    ]);

    const other = tracking();
    find(
      ctx.db,
      other,
      [
        of("KS 1", 200, { secondHand: true, merchant: "Privat" }),
        of("KS 1", 210),
      ],
      TODAY,
    );
    expect(shownAs(market(other))).toEqual([
      ["Empfehlung", "KS 1 Shop"],
      ["Am günstigsten", "KS 1 Privat"],
    ]);
  });

  it("names the best new one, not just any that is shown for its stars", () => {
    const id = tracking();
    find(
      ctx.db,
      id,
      [
        of("KS 1", 90, { secondHand: true, merchant: "Privat" }),
        of("KS 2", 240),
        of("KS 3", 800, LOVED),
      ],
      TODAY,
    );

    expect(shownAs(market(id))).toEqual([
      ["Empfehlung", "KS 1 Privat"],
      ["Lieber neu", "KS 2 Shop"],
      ["Am besten bewertet", "KS 3 Shop"],
    ]);
  });

  it("listens to what tests say, once somebody has looked them up", () => {
    const id = tracking();
    find(ctx.db, id, [of("KS 1", 199), of("KS 2", 205)], TODAY);
    expect(shownAs(market(id))[0]).toEqual(["Empfehlung", "KS 1 Shop"]);

    const details = (verdict: ReportVerdict): ModelDetails => ({
      rating: null,
      reviews: null,
      spread: [],
      opinions: [],
      videos: [],
      reports: [],
      stores: [],
      digest: { verdict, summary: "", pros: [], cons: [] },
    });
    for (const [model, verdict] of [
      ["1", "bad"],
      ["2", "good"],
    ] as const) {
      storeModelDetails(
        ctx.db,
        id,
        { key: `NORDAKS${model}`, name: `Norda KS ${model}` },
        details(verdict),
        TODAY,
      );
    }

    expect(shownAs(market(id))[0]).toEqual(["Empfehlung", "KS 2 Shop"]);
  });
});

describe("the models", () => {
  const used = of("KS 1", 120, { secondHand: true, merchant: "Privat" });
  const offers = () => [
    of("KS 1", 280),
    of("KS 1", 260, { merchant: "Billig" }),
    used,
    of("KS 2", 199),
  ];

  it("gather every offer of the same one, the best model first", () => {
    const id = tracking();
    find(ctx.db, id, offers(), TODAY);

    const view = market(id);
    expect(
      view.models.map(({ name, offers: entries }) => [name, entries.length]),
    ).toEqual([
      ["Norda KS 1", 3],
      ["Norda KS 2", 1],
    ]);
    const [first, second] = view.models;
    expect(
      [first?.cheapestNew, first?.cheapestUsed, second?.cheapestUsed].map(
        (price) => price && normalizeSpaces(formatPriceWithUnit(price)),
      ),
    ).toEqual(["260,00 €", "120,00 €", null]);
  });

  it("show one kind on request, and change nothing about the rest", () => {
    const id = tracking();
    find(ctx.db, id, offers(), TODAY);
    const all = market(id);

    expect(all.counts).toEqual({ all: 4, new: 3, used: 1 });
    const onlyUsed = market(id, { condition: "used" });
    expect(onlyUsed.models.map(({ offers: shown }) => shown.length)).toEqual([
      1,
    ]);
    // What to buy does not depend on which offers somebody is looking at.
    expect(onlyUsed.counts).toEqual(all.counts);
    expect(onlyUsed.recommended).toEqual(all.recommended);
    expect(
      market(id, { condition: "new" }).models.flatMap(({ offers: shown }) =>
        shown.map(({ condition }) => condition),
      ),
    ).not.toContain("used");
  });

  it("are entries of their own where nobody can tell which they are", () => {
    const id = tracking();
    find(
      ctx.db,
      id,
      [
        euroOffer("Kühlschrank weiß", 199),
        euroOffer("Kühlschrank silber", 210),
      ],
      TODAY,
    );

    expect(market(id).models.map(({ key, name }) => [key, name])).toEqual([
      [null, "Kühlschrank weiß"],
      [null, "Kühlschrank silber"],
    ]);
  });
});

describe("the variants", () => {
  const shown = ({ variants, filter }: MarketView) => [
    filter.variant,
    ...variants.map(({ name, from }) => [
      name,
      from && normalizeSpaces(formatPriceWithUnit(from)),
    ]),
  ];
  const titles = (view: MarketView) =>
    view.models.flatMap(({ offers }) => offers.map(({ title }) => title));

  const cards = () => {
    const id = tracking({
      title: "Grafikkarte ab 12 GB",
      category: "Grafikkarte",
      searchQueries: ["RTX 5060 Ti", "RTX 5070"],
      matchRules: {
        mustInclude: ["RTX"],
        mustIncludeAny: ["5070", "5060 Ti", "5080"],
      },
    });
    find(
      ctx.db,
      id,
      [
        euroOffer("Norda RTX 5070 Edition", 610),
        euroOffer("Kocharo RTX 5070", 590),
        euroOffer("Norda RTX 5060Ti", 430),
        euroOffer("Norda RTX 5070, gebraucht", 450),
      ],
      TODAY,
    );
    return id;
  };

  it("stand above the offers, each with what it costs at least", () => {
    expect(shown(market(cards()))).toEqual([
      null,
      ["5060 Ti", "430,00 €"],
      ["5070", "450,00 €"],
    ]);
  });

  it("show their own offers, together with the condition", () => {
    const id = cards();
    const only = market(id, { variant: "5070" });
    expect(titles(only).sort()).toEqual([
      "Kocharo RTX 5070",
      "Norda RTX 5070 Edition",
      "Norda RTX 5070, gebraucht",
    ]);
    expect(only.counts).toEqual({ all: 3, new: 2, used: 1 });
    // What to buy does not depend on which offers somebody is looking at.
    expect(only.recommended).toEqual(market(id).recommended);

    const used = market(id, { variant: "5060 Ti", condition: "used" });
    expect(titles(used)).toEqual([]);
    expect(shown(used)).toEqual([
      "5060 Ti",
      ["5060 Ti", null],
      ["5070", "450,00 €"],
    ]);
  });

  it("are known by the shop's own title, and that is the one shown", () => {
    const id = cards();
    const page = aPage({ title: "Norda GeForce RTX 5060 Ti 16 GB" });
    find(ctx.db, id, [euroOffer("Norda Grafikkarte", 420, { page })], TODAY);

    expect(titles(market(id, { variant: "5060 Ti" })).sort()).toEqual([
      "Norda GeForce RTX 5060 Ti 16 GB",
      "Norda RTX 5060Ti",
    ]);
  });

  it("count as not chosen where nobody offers such a one", () => {
    const view = market(cards(), { variant: "5080" });
    expect(view.filter.variant).toBeNull();
    expect(titles(view)).toHaveLength(4);
  });

  it("are the brands where the description names no variants", () => {
    const id = tracking({ brandAllowlist: ["Kocharo"] });
    find(
      ctx.db,
      id,
      [
        euroOffer("Kühlschrank KOCHARO 185", 310),
        [euroOffer("Kühlschrank Alba 2", 280), aReading({ brand: "Alba" })],
        [euroOffer("Kühlschrank Alba 3", 260), aReading({ brand: "ALBA" })],
        euroOffer("Kühlschrank 60 cm weiß", 199),
      ],
      TODAY,
    );
    expect(shown(market(id))).toEqual([
      null,
      ["ALBA", "260,00 €"],
      ["Kocharo", "310,00 €"],
    ]);
    expect(titles(market(id, { variant: "ALBA" }))).toHaveLength(2);
  });

  it("are left out where there is only one, and for a single model", () => {
    const id = tracking({ brandAllowlist: ["Norda"] });
    find(ctx.db, id, [of("KS 1", 199), of("KS 2", 250)], TODAY);
    expect(market(id).variants).toEqual([]);
  });
});

describe("an offer", () => {
  const only = (id: number) => market(id).models[0]?.offers[0];

  it("says what has to be paid and what that is on the target's basis", () => {
    const id = tracking({
      title: "Winterreifen",
      quantity: 4,
      priceThreshold: { scope: "total", amount: 480 },
      matchRules: { mustInclude: ["Winterreifen"] },
    });
    find(
      ctx.db,
      id,
      [
        euroOffer("2 Winterreifen Norda", 200, {
          shipping: 10,
          shopUrl: "https://reifen.example/norda",
        }),
      ],
      TODAY,
    );

    const offer = only(id)!;
    expect(normalizeSpaces(formatPriceWithUnit(offer.price))).toBe(
      "210,00 € 2 Stück im Angebot",
    );
    expect(
      offer.comparable &&
        normalizeSpaces(formatPriceWithUnit(offer.comparable)),
    ).toBe("420,00 € für 4 Stück");
    expect(normalizeSpaces(offer.shipping)).toBe("inkl. 10,00 € Versand");
    expect(offer).toMatchObject({
      targetReached: true,
      condition: null,
      shopUrl: "https://reifen.example/norda",
      staleSince: null,
    });
  });

  it.each([
    [null, "Versand nicht genannt"],
    [0, "Versand kostenlos"],
  ])("does not leave the shipping to guesswork: %s", (shipping, words) => {
    const id = tracking();
    find(ctx.db, id, [of("KS 1", 199, { shipping })], TODAY);

    expect(only(id)?.shipping).toBe(words);
    expect(only(id)?.comparable).toBeNull();
  });

  it("says when it costs strikingly little for what it is", () => {
    const id = tracking();
    const from = (merchant: string, price: number, model = "KS 1") =>
      of(model, price, { merchant });
    find(
      ctx.db,
      id,
      [
        from("A", 389),
        from("B", 395),
        from("C", 399),
        from("D", 405),
        from("E", 410),
        from("F", 179),
        // Another model may well cost a third of it.
        from("A", 129, "KS 2"),
      ],
      TODAY,
    );

    const notes = market(id).models.map(({ offers }) =>
      offers.flatMap((offer) =>
        offer.notes.map(({ text }) => [offer.merchant, normalizeSpaces(text)]),
      ),
    );
    expect(notes.flat()).toEqual([
      ["F", "Auffallend günstig, üblich sind etwa 397,00 €"],
    ]);
  });

  it("is held against what one model usually costs, and no kind of product", () => {
    const prices = [389, 395, 399, 405, 410];
    const usual = (type: string) => {
      const id = tracking({ type });
      find(
        ctx.db,
        id,
        prices.map((price) => of("KS 1", price, { merchant: `Shop ${price}` })),
        TODAY,
      );
      const view = market(id).usual;
      return view && normalizeSpaces(formatPriceWithUnit(view));
    };

    expect(usual("concrete")).toBe("399,00 €");
    expect(usual("category")).toBeNull();
  });

  it("says since when it was not seen, if its source did not answer", () => {
    const id = tracking();
    find(ctx.db, id, [of("KS 1", 199)], YESTERDAY);
    find(ctx.db, id, [of("KS 2", 210)], TODAY);

    expect(
      market(id).models.map(({ offers: [offer] }) => offer?.staleSince),
    ).toEqual(["gestern 06:00", null]);
  });
});

describe("advertisements", () => {
  const ad = (
    title: string,
    price: number | null,
    facts: Partial<RawOffer> = {},
  ) =>
    euroOffer(title, price, {
      origin: "classifieds",
      merchant: "Kleinanzeigen",
      ...facts,
    });
  const asked = ({ price }: { price: AdView["price"] }) =>
    price && normalizeSpaces(formatPriceWithUnit(price));

  it("are listed apart, without a price the latest first", () => {
    const id = tracking();
    find(
      ctx.db,
      id,
      [
        ad("Kühlschrank fast neu", null, {
          place: "Köln",
          postedOn: "2026-12-28",
        }),
        ad("Kühlschrank mit Garantie", null, {
          place: "Bonn",
          postedOn: "2027-01-04",
        }),
        euroOffer("Kühlschrank in vielen Größen", 99, { severalPrices: true }),
      ],
      TODAY,
    );

    const view = market(id);
    expect(view.ads.map(({ title, origin }) => [title, origin])).toEqual([
      ["Kühlschrank mit Garantie", "Kleinanzeigen · Bonn · von gestern"],
      ["Kühlschrank fast neu", "Kleinanzeigen · Köln · vom 28.12."],
      ["Kühlschrank in vielen Größen", "Beispielshop"],
    ]);
    // What costs „ab 99,00 €“ need not cost that.
    expect(view.ads[2]).toMatchObject({ isFrom: true, targetReached: false });
    expect(asked(view.ads[2]!)).toBe("99,00 €");
    // Nothing to compare, so nothing to recommend.
    expect(view.recommended).toEqual([]);
    expect(view.counts.all).toBe(0);
  });

  it("come with what they ask, the cheapest first", () => {
    const id = tracking();
    find(
      ctx.db,
      id,
      [
        ad("Kühlschrank ohne Angabe", null, { postedOn: "2027-01-05" }),
        ad("Kühlschrank mit Gefrierfach", 320),
        ad("Kühlschrank weiß", 120, {
          negotiable: true,
          pickupOnly: true,
          place: "10115 Berlin - Mitte",
          postedOn: "2027-01-04",
        }),
        ad("Kühlschrank silber", 180, { pickupOnly: false }),
      ],
      TODAY,
    );

    const { ads } = market(id);
    expect(ads.map((entry) => [entry.title, asked(entry)])).toEqual([
      ["Kühlschrank weiß", "120,00 €"],
      ["Kühlschrank silber", "180,00 €"],
      ["Kühlschrank mit Gefrierfach", "320,00 €"],
      ["Kühlschrank ohne Angabe", null],
    ]);
    expect(ads[0]).toMatchObject({
      negotiable: true,
      origin:
        "Kleinanzeigen · 10115 Berlin - Mitte · nur Abholung · von gestern",
    });
    expect(ads[1]?.origin).toBe("Kleinanzeigen · mit Versand");
    // The target is 300 €.
    expect(ads.map(({ targetReached }) => targetReached)).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });

  it("are compared by what the wanted quantity costs", () => {
    const id = tracking({
      title: "Winterreifen 205/55 R16",
      category: "Winterreifen",
      quantity: 4,
      priceThreshold: { scope: "total", amount: 300 },
      requiredAttributes: { size: "205/55 R16" },
      searchQueries: ["Winterreifen 205/55 R16"],
      matchRules: {},
    });
    find(
      ctx.db,
      id,
      [
        ad("4 Winterreifen 205/55 R16", 200),
        ad("2 Winterreifen 205/55 R16", 150),
        ad("Winterreifen 205/55 R16", 80),
        ad("4 Winterreifen R16", 160),
      ],
      TODAY,
    );

    expect(market(id).ads.map((entry) => [asked(entry), entry.doubt])).toEqual([
      // It may be another size, and that is said beside it.
      ["160,00 € 4 Stück im Angebot", expect.stringContaining("Größe")],
      ["200,00 € 4 Stück im Angebot", null],
      ["150,00 € 2 Stück im Angebot", null],
      ["80,00 € Stückzahl unklar", null],
    ]);
  });

  it("are worth a look where they are cheaper than any shop", () => {
    const id = tracking();
    const shop = of("KS 1", 250);
    find(
      ctx.db,
      id,
      [
        shop,
        ad("Kühlschrank ohne Angabe", null),
        ad("Kühlschrank weiß", 150, { negotiable: true, place: "Ulm" }),
      ],
      TODAY,
    );

    const view = market(id);
    expect(view.recommended.map(({ label }) => label)).toEqual([
      "Empfehlung",
      "Günstigste Anzeige",
    ]);
    expect(view.recommended[1]).toMatchObject({
      model: "Kühlschrank weiß",
      offer: { shipping: "VB · Ulm", targetReached: true },
      reasons: [{ text: "Kann schon verkauft sein" }],
    });
    // It is no measurement, and no offer among those of the shops.
    expect(view.counts.all).toBe(1);

    find(ctx.db, id, [shop, ad("Kühlschrank weiß", 260)], TODAY);
    expect(market(id).recommended.map(({ label }) => label)).toEqual([
      "Empfehlung",
    ]);
  });
});

describe("what was sorted out", () => {
  it("is grouped by reason, the user's own decisions first", () => {
    const id = tracking();
    find(
      ctx.db,
      id,
      [
        of("KS 1", 199),
        of("KS 2", 209),
        euroOffer("Gefrierschrank Norda", 250),
        euroOffer("Gefriertruhe Norda", 260),
        euroOffer("Kühlschrank defekt", 100),
        euroOffer("Kühlschrank Bastler", 90),
        euroOffer("Kühlschrank aus Bern", 199, { currency: "CHF" }),
      ],
      TODAY,
    );
    excludeOffer(ctx.db, id, {
      offerId: onRecord(ctx.db, id, "Kühlschrank KS 2 Shop").id,
    });

    expect(
      market(id).sortedOut.map(({ reason, remedy, offers }) => [
        reason,
        remedy,
        offers.length,
      ]),
    ).toEqual([
      ["Von dir ausgeschlossen", "reset", 1],
      ["„Kühlschrank“ steht nicht im Titel", "accept", 2],
      ["Zubehör, Defektes oder etwas anderes", "accept", 2],
      ["Preis in einer anderen Währung", "none", 1],
    ]);
  });

  it("says for every single one what gave it away, where that differs", () => {
    const id = tracking();
    const vitrine = euroOffer("Kühlschrank Vitrine", 180);
    find(
      ctx.db,
      id,
      [
        [vitrine, aReading({ fits: "no", reason: "Eine Glasvitrine." })],
        euroOffer("Gefrierschrank Norda", 250),
      ],
      TODAY,
    );

    const groups = new Map(
      market(id).sortedOut.map(({ reason, offers }) => [reason, offers[0]]),
    );
    expect(groups.get("Laut KI-Hilfe etwas anderes")?.reason).toBe(
      "Eine Glasvitrine.",
    );
    expect(groups.get("„Kühlschrank“ steht nicht im Titel")?.reason).toBeNull();
  });

  it("holds what is unclear and too dear to ask about, with its doubt", () => {
    const id = tracking();
    const doubt = "Nennt keine Breite.";
    find(
      ctx.db,
      id,
      [
        [
          euroOffer("Kühlschrank Norda", 451),
          aReading({ fits: "unsure", reason: doubt }),
        ],
      ],
      TODAY,
    );
    const [group] = market(id).sortedOut;

    expect(group).toMatchObject({
      reason: "Unklar und weit über deinem Preisziel",
      remedy: "accept",
      offers: [{ reason: doubt, needsBundleCount: false }],
    });
    // Somebody may know better, and takes it in like anything else here.
    acceptOffer(ctx.db, id, group!.offers[0]!.id);
    expect(market(id).counts.all).toBe(1);
  });

  it("shows a price in the currency it is asked in", () => {
    const id = tracking();
    find(
      ctx.db,
      id,
      [euroOffer("Kühlschrank aus Bern", 199, { currency: "CHF" })],
      TODAY,
    );

    const [offer] = market(id).sortedOut[0]?.offers ?? [];
    expect(normalizeSpaces(offer?.price ?? "")).toBe("199,00 CHF");
  });

  it("asks for the number of pieces where only the user can tell", () => {
    const id = tracking({
      title: "Winterreifen",
      quantity: 4,
      priceThreshold: { scope: "total", amount: 480 },
      matchRules: { mustInclude: ["205/55"] },
    });
    find(
      ctx.db,
      id,
      [
        euroOffer("Norda Winterreifen", 99),
        euroOffer("4x Norda Winterreifen", 399),
      ],
      TODAY,
    );

    expect(
      market(id).sortedOut[0]?.offers.map(({ title, needsBundleCount }) => [
        title,
        needsBundleCount,
      ]),
    ).toEqual([
      ["Norda Winterreifen", true],
      ["4x Norda Winterreifen", false],
    ]);
  });

  it("does not list an excluded model offer by offer", () => {
    const id = tracking();
    find(
      ctx.db,
      id,
      [
        of("KS 1", 199),
        of("KS 1", 189, { merchant: "Billig" }),
        of("KS 2", 209),
      ],
      TODAY,
    );
    setModelExcluded(ctx.db, id, "NORDAKS1", true);

    const view = market(id);
    expect(view.sortedOut).toEqual([]);
    expect(view.excludedModels).toEqual([
      { key: "NORDAKS1", name: "Norda KS 1" },
    ]);
    expect(view.models.map(({ name }) => name)).toEqual(["Norda KS 2"]);
  });

  it("is let in with a click, and is then an offer like any other", () => {
    const id = tracking();
    find(ctx.db, id, [euroOffer("Norda KS 60 weiß", 250)], TODAY);
    const [sortedOut] = market(id).sortedOut[0]?.offers ?? [];

    acceptOffer(ctx.db, id, sortedOut!.id);

    const view = market(id);
    expect(view.sortedOut).toEqual([]);
    expect(view.counts.all).toBe(1);
  });
});

it("tells a product nobody has searched for from one without offers", () => {
  const id = tracking();
  expect(market(id)).toMatchObject({ searched: false, models: [] });

  find(ctx.db, id, [euroOffer("Gefrierschrank", 250)], TODAY);
  expect(market(id)).toMatchObject({ searched: true, models: [] });
});
