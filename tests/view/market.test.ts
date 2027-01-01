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
import {
  loadMarket,
  type ConditionFilter,
  type MarketView,
} from "../../src/lib/view/market";
import { createTempDatabase, type TempDatabase } from "../db/helpers";
import { aReading, euroOffer, find, onRecord, track } from "../helpers/finds";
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
  filter?: ConditionFilter,
  now = NOW,
): MarketView =>
  loadMarket(ctx.db, readStanding(ctx.db, productId)!, filter, now);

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
    const onlyUsed = market(id, "used");
    expect(onlyUsed.models.map(({ offers: shown }) => shown.length)).toEqual([
      1,
    ]);
    // What to buy does not depend on which offers somebody is looking at.
    expect(onlyUsed.counts).toEqual(all.counts);
    expect(onlyUsed.recommended).toEqual(all.recommended);
    expect(
      market(id, "new").models.flatMap(({ offers: shown }) =>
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

  it("says since when it was not seen, if its source did not answer", () => {
    const id = tracking();
    find(ctx.db, id, [of("KS 1", 199)], YESTERDAY);
    find(ctx.db, id, [of("KS 2", 210)], TODAY);

    expect(
      market(id).models.map(({ offers: [offer] }) => offer?.staleSince),
    ).toEqual(["gestern 06:00", null]);
  });
});

describe("advertisements without a price", () => {
  it("are listed apart, the latest first, with place and day", () => {
    const id = tracking();
    const ad = (title: string, facts: Partial<RawOffer>) =>
      euroOffer(title, null, {
        origin: "classifieds",
        merchant: "Kleinanzeigen",
        ...facts,
      });
    find(
      ctx.db,
      id,
      [
        ad("Kühlschrank fast neu", { place: "Köln", postedOn: "2026-12-28" }),
        ad("Kühlschrank mit Garantie", {
          place: "Bonn",
          postedOn: "2027-01-04",
        }),
        euroOffer("Kühlschrank in vielen Größen", 99, { severalPrices: true }),
      ],
      TODAY,
    );

    const view = market(id);
    expect(
      view.ads.map(({ title, origin }) => [title, normalizeSpaces(origin)]),
    ).toEqual([
      ["Kühlschrank mit Garantie", "Kleinanzeigen · Bonn · von gestern"],
      ["Kühlschrank fast neu", "Kleinanzeigen · Köln · vom 28.12."],
      [
        "Kühlschrank in vielen Größen",
        "Beispielshop · ab 99,00 €, mehrere Preise",
      ],
    ]);
    // Nothing to compare, so nothing to recommend.
    expect(view.recommended).toEqual([]);
    expect(view.counts.all).toBe(0);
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
