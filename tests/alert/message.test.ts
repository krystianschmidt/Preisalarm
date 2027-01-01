/** What arrives on the phone, word for word. */
import { describe, expect, it } from "vitest";

import type { PricePointRow } from "../../src/db/schema";
import type { OwedAlert } from "../../src/lib/alert/decide";
import {
  composeAlert,
  type AlertSubject,
  type NamedOffer,
} from "../../src/lib/alert/message";
import { toMinorUnits } from "../../src/lib/price/money";
import { anOffer } from "../../src/lib/search/offer";
import { validateSpec } from "../../src/lib/spec";
import { normalizeSpaces } from "../helpers/text";

const tyres = validateSpec({
  type: "category",
  title: "Winterreifen 205/55 R16",
  category: "Winterreifen",
  quantity: 4,
  priceThreshold: { scope: "total", amount: 480 },
  searchQueries: ["Winterreifen 205/55 R16"],
});

const headphones = validateSpec({
  type: "concrete",
  title: "Sony WH-1000XM5",
  category: "Kopfhörer",
  condition: "any",
  searchQueries: ["Sony WH-1000XM5"],
});

const point = (facts: Partial<PricePointRow> = {}): PricePointRow => ({
  id: 1,
  productId: 7,
  timestamp: new Date("2027-01-05T05:00:00Z"),
  source: "ReifenDirekt",
  url: "https://shop.example/reifen",
  price: toMinorUnits(472),
  shipping: null,
  secondHand: false,
  currency: "EUR",
  rawTitle: "4x Continental WinterContact TS860 205/55 R16",
  bundleCount: 4,
  unresolvedReason: null,
  disregardedAt: null,
  disregardedReason: null,
  ...facts,
});

const owed = (
  facts: Partial<OwedAlert<PricePointRow>> = {},
): OwedAlert<PricePointRow> => ({
  owed: true,
  kind: "target",
  best: { point: point(), value: 472 },
  threshold: tyres.priceThreshold ?? null,
  usual: null,
  lowestBefore: null,
  ...facts,
});

const named = (
  rawTitle: string,
  value: number | null,
  facts: Partial<NamedOffer["offer"]> = {},
  usually: number | null = null,
): NamedOffer => ({
  offer: anOffer({
    rawTitle,
    price: value,
    merchant: "TonWerk",
    url: `https://shop.example/${rawTitle.toLowerCase().replaceAll(" ", "-")}`,
    ...facts,
  }),
  value,
  bundleCount: 1,
  usually,
});

function compose(facts: Partial<AlertSubject> = {}) {
  const spec = facts.spec ?? tyres;
  const { message, ...rest } = composeAlert({
    product: { id: 7, title: spec.title, currency: "EUR" },
    spec,
    owed: owed(),
    usually: null,
    news: [],
    appAddress: null,
    ...facts,
  });
  return { ...rest, lines: message.split("\n").map(normalizeSpaces) };
}

describe("a reached target", () => {
  it("says what it costs, what it is, and what it is measured against", () => {
    expect(compose()).toEqual({
      title: "Preisalarm: Winterreifen 205/55 R16",
      lines: [
        "472,00 € für 4 Stück bei ReifenDirekt",
        "4x Continental WinterContact TS860 205/55 R16",
        "Versand nicht genannt",
        "Ziel: 480,00 € für 4 Stück",
      ],
      priority: 4,
      tags: ["tada"],
      click: "https://shop.example/reifen",
    });
  });

  it("names the shop's own amount where it sells another quantity", () => {
    const { lines } = compose({
      owed: owed({
        best: {
          point: point({
            price: toMinorUnits(118),
            shipping: 0,
            bundleCount: 1,
          }),
          value: 472,
        },
      }),
    });
    expect(lines).toContain("Im Angebot: 1 Stück für 118,00 €");
    expect(lines).toContain("Versand kostenlos");
  });

  it("speaks per piece where the target does", () => {
    const perPiece = {
      scope: "per_unit",
      amount: 120,
      currency: "EUR",
    } as const;
    const { lines } = compose({
      spec: { ...tyres, priceThreshold: perPiece },
      owed: owed({ best: { point: point(), value: 118 }, threshold: perPiece }),
    });
    expect(lines[0]).toBe("118,00 € pro Stück bei ReifenDirekt");
    expect(lines).toContain("Ziel: 120,00 € pro Stück");
  });

  it("leaves out what goes without saying for one piece of one model", () => {
    const { lines } = compose({
      spec: headphones,
      owed: owed({
        best: {
          point: point({
            price: toMinorUnits(154.9),
            shipping: toMinorUnits(4.9),
            bundleCount: 1,
            secondHand: true,
          }),
          value: 154.9,
        },
        threshold: null,
      }),
    });
    expect(lines).toEqual([
      "154,90 € bei ReifenDirekt",
      "Gebraucht, inkl. 4,90 € Versand",
    ]);
  });

  it("says that it is used also where only the title does", () => {
    // The search does not mark every one of them, and for a single model the
    // title is not in the message.
    const rawTitle = "Sony WH-1000XM5, gebraucht";
    const { lines } = compose({
      spec: headphones,
      owed: owed({
        best: { point: point({ rawTitle, bundleCount: 1 }), value: 472 },
      }),
      news: [named(rawTitle, 189)],
    });

    expect(lines[1]).toMatch(/^Gebraucht, /);
    expect(lines.at(-1)).toBe("189,00 € bei TonWerk, gebraucht");
  });

  it("adds what earlier runs say about the price", () => {
    const { lines } = compose({
      owed: owed({ usual: 590, lowestBefore: 499 }),
    });
    expect(lines.slice(3)).toEqual([
      "Ziel: 480,00 € für 4 Stück",
      "Sonst um 590,00 € für 4 Stück, jetzt 20 % weniger",
      "Bisher am günstigsten: 499,00 € für 4 Stück",
    ]);
  });

  it("does not make a fall out of a few percent", () => {
    const { lines } = compose({ owed: owed({ usual: 490 }) });
    expect(lines.join()).not.toContain("weniger");
  });
});

describe("a price far below what the others ask", () => {
  it("is announced with what is usual, before anything else about it", () => {
    const { lines } = compose({ usually: 1249.5 });
    expect(lines.slice(3)).toEqual([
      "Auffallend günstig, üblich sind etwa 1.250,00 € für 4 Stück. Sieh genau hin.",
      "Ziel: 480,00 € für 4 Stück",
    ]);
  });

  it("is marked where several offers are named", () => {
    const { lines } = compose({
      spec: headphones,
      owed: owed({ kind: "new-offers", threshold: null }),
      news: [
        named("Sony WH-1000XM5", 49, { secondHand: true }, 190),
        named("Sony WH-1000XM5", 189),
      ],
    });
    expect(lines).toEqual([
      "49,00 € bei TonWerk, gebraucht, auffallend günstig",
      "189,00 € bei TonWerk",
    ]);
  });
});

describe("the other reasons", () => {
  const without = { threshold: null, usual: 600, lowestBefore: 520 };

  it("put first what the message is about", () => {
    const fall = compose({ owed: owed({ ...without, kind: "fall" }) });
    expect(fall.title).toBe("Preissturz: Winterreifen 205/55 R16");
    expect(fall.lines[3]).toBe(
      "Sonst um 600,00 € für 4 Stück, jetzt 21 % weniger",
    );

    const low = compose({ owed: owed({ ...without, kind: "low" }) });
    expect(low.title).toBe("Tiefstpreis: Winterreifen 205/55 R16");
    expect(low.lines[3]).toBe("Bisher am günstigsten: 520,00 € für 4 Stück");
    // No reason to ring at the table.
    expect(low.priority).toBe(3);
  });
});

describe("new offers", () => {
  const news = owed({ kind: "new-offers", threshold: null });

  it("are named one by one, with what each of them costs", () => {
    const { title, lines } = compose({
      spec: headphones,
      owed: news,
      news: [
        named("Sony WH-1000XM5 B-Ware", 189, { secondHand: true }),
        named("Sony WH-1000XM5 in vielen Farben", null, { price: 199 }),
      ],
    });
    expect(title).toBe("Neu gefunden: Sony WH-1000XM5");
    expect(lines).toEqual([
      "189,00 € bei TonWerk, gebraucht",
      "Sony WH-1000XM5 in vielen Farben: ab 199,00 € bei TonWerk",
    ]);
  });

  it("are advertisements with what is asked, and where to fetch it", () => {
    const ad = (
      rawTitle: string,
      price: number | null,
      facts: Partial<NamedOffer["offer"]> = {},
      more: Partial<NamedOffer> = {},
    ): NamedOffer => ({
      ...named(rawTitle, price, {
        origin: "classifieds",
        merchant: "Kleinanzeigen",
        ...facts,
      }),
      ...more,
    });
    const { lines } = compose({
      owed: news,
      news: [
        ad(
          "4 Winterreifen auf Stahlfelge",
          120,
          { place: "10115 Berlin - Mitte", negotiable: true, pickupOnly: true },
          { bundleCount: 4, usually: 400 },
        ),
        ad("2 Winterreifen", 90, { place: "Ulm" }, { bundleCount: 2 }),
        ad("Winterreifen wie neu", 50, {}, { bundleCount: null, value: null }),
        ad("Satz Winterreifen", null, { place: "Köln" }),
      ],
    });
    expect(lines).toEqual([
      "120,00 € VB, 4 Stück im Angebot, Anzeige aus 10115 Berlin - Mitte, nur Abholung, auffallend günstig: 4 Winterreifen auf Stahlfelge",
      "90,00 €, 2 Stück im Angebot, Anzeige aus Ulm: 2 Winterreifen",
      "50,00 €, Stückzahl unklar, Anzeige: Winterreifen wie neu",
      "Anzeige ohne Preis aus Köln: Satz Winterreifen",
    ]);
  });

  it("do not say of one piece that it is one", () => {
    const { lines } = compose({
      spec: headphones,
      owed: news,
      news: [named("Sony WH-1000XM5", 150, { origin: "classifieds" })],
    });
    expect(lines).toEqual(["150,00 €, Anzeige: Sony WH-1000XM5"]);
  });

  it("say which one it is where several models fit", () => {
    const { lines } = compose({
      owed: news,
      news: [named("4x Hankook Winter i*cept", 401)],
    });
    expect(lines).toEqual([
      "4x Hankook Winter i*cept: 401,00 € für 4 Stück bei TonWerk",
    ]);
  });

  it("are counted from the fifth on", () => {
    const many = Array.from({ length: 7 }, (_, index) =>
      named(`Kopfhörer ${index}`, 150 + index),
    );
    const { lines } = compose({ spec: headphones, owed: news, news: many });
    expect(lines).toHaveLength(5);
    expect(lines.at(-1)).toBe("und 3 weitere");
  });

  it("come along where a better reason leads", () => {
    const { lines } = compose({ news: [named("4x Hankook Winter", 475)] });
    expect(lines.slice(-2)).toEqual([
      "Außerdem neu:",
      "4x Hankook Winter: 475,00 € für 4 Stück bei TonWerk",
    ]);
  });
});

describe("where a tap leads", () => {
  const appAddress = "https://preise.example";
  const page = `${appAddress}/produkte/7`;
  const offers = [named("Eins", 150), named("Zwei", 160)];
  const news = owed({ kind: "new-offers", threshold: null });

  it("is the offer, and a button beside it leads here", () => {
    expect(compose({ appAddress })).toMatchObject({
      click: "https://shop.example/reifen",
      button: { url: page },
    });
  });

  it("is here where several offers are new", () => {
    const message = compose({ appAddress, owed: news, news: offers });
    expect(message.click).toBe(page);
    // The same address twice would be one button too many.
    expect(message).not.toHaveProperty("button");
  });

  it("is the first of them where nobody has said how to get here", () => {
    expect(compose({ owed: news, news: offers }).click).toBe(
      "https://shop.example/eins",
    );
  });

  it("is nowhere for an offer without an address", () => {
    const message = compose({
      owed: owed({ best: { point: point({ url: null }), value: 472 } }),
    });
    expect(message).not.toHaveProperty("click");
  });
});

it("keeps a title from filling the screen", () => {
  const { lines } = compose({
    owed: owed({
      best: {
        point: point({ rawTitle: "Winterreifen ".repeat(40) }),
        value: 472,
      },
    }),
  });
  expect(lines[1]!.length).toBeLessThan(90);
  expect(lines[1]).toMatch(/…$/);
});
