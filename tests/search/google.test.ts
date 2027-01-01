/**
 * What Google knows about advertisements and about tests, in the shape
 * measured on 31 December 2026 and 1 January 2027. The advertisements are made
 * up: real ones are private people's.
 */
import { describe, expect, it } from "vitest";

import {
  classifiedsQuestion,
  readClassifieds,
  readReports,
  reportsQuestion,
  searchClassifieds,
  searchReports,
} from "../../src/lib/search/google";

const NOW = new Date("2027-01-01T06:00:00Z");

function result(overrides: Record<string, unknown> = {}) {
  return {
    title: "Kinderfahrrad 16 Zoll blau in Berlin - Mitte",
    link: "https://www.kleinanzeigen.de/s-anzeige/kinderfahrrad-16-zoll-blau/2900000001-217-3331?srsltid=Afm",
    snippet: "Verkaufe ein Fahrrad, kaum gefahren und immer in der Garage ...",
    date: "vor 5 Tagen",
    source: "Kleinanzeigen",
    ...overrides,
  };
}

const read = (overrides: Record<string, unknown> = {}) =>
  readClassifieds({ organic_results: [result(overrides)] }, NOW)[0];

describe("looking for advertisements", () => {
  it("asks the search engine for the last month, never the site itself", () => {
    expect(classifiedsQuestion("Kinderfahrrad 16 Zoll", {})).toMatchObject({
      engine: "google",
      // The last words have the preview quote the line with the price.
      q: 'site:kleinanzeigen.de/s-anzeige Kinderfahrrad 16 Zoll "€ VB"',
      tbs: "qdr:m",
      gl: "de",
    });
  });

  it("reads title, place and day", () => {
    expect(read()).toMatchObject({
      origin: "classifieds",
      rawTitle: "Kinderfahrrad 16 Zoll blau",
      place: "Berlin - Mitte",
      postedOn: "2026-12-27",
      merchant: "Kleinanzeigen",
      price: null,
      currency: null,
      negotiable: false,
      pickupOnly: null,
      secondHand: true,
    });
  });

  it("gets an address without the mark of the search", () => {
    expect(read()?.url).toBe(
      "https://www.kleinanzeigen.de/s-anzeige/kinderfahrrad-16-zoll-blau/2900000001-217-3331",
    );
  });

  it("completes a title that was cut off from the address", () => {
    expect(
      read({
        title: "Kinderfahrrad 16 Zoll für Mädchen ...",
        link: "https://www.kleinanzeigen.de/s-anzeige/kinderfahrrad-16-zoll-fuer-maedchen-mit-stuetzraedern/2900000002-217-3331",
      }),
    ).toMatchObject({
      rawTitle: "Kinderfahrrad 16 Zoll für Mädchen mit stuetzraedern",
      place: null,
    });
  });

  it("goes by the address where the heading of a list stands for the title", () => {
    expect(
      read({ title: "Fahrräder & Zubehör gebraucht kaufen in Berlin - Mitte" }),
    ).toMatchObject({
      rawTitle: "kinderfahrrad 16 zoll blau",
      place: "Berlin - Mitte",
    });
  });

  it("leaves a title cut off where the address says something else", () => {
    expect(
      read({
        title: "Puky Rad …",
        link: "https://www.kleinanzeigen.de/s-anzeige/ein-fahrrad/2900000003-217-3331",
      })?.rawTitle,
    ).toBe("Puky Rad");
  });

  it("drops the name of the site and the category behind the title", () => {
    expect(read({ title: "Kinderfahrrad 16 Zoll | Fahrräder" })?.rawTitle).toBe(
      "Kinderfahrrad 16 Zoll",
    );
  });

  it.each([
    ["04.12.2026", "2026-12-04"],
    ["vor 20 Stunden", "2026-12-31"],
    ["vor 1 Tag", "2026-12-31"],
    ["vor 2 Wochen", "2026-12-18"],
    ["neulich", null],
    [undefined, null],
  ])("reads the day „%s“", (date, day) => {
    expect(read({ date })?.postedOn).toBe(day);
  });

  it("takes what is new for new, and everything else for used", () => {
    expect(read({ title: "Kinderfahrrad neu, OVP" })?.secondHand).toBe(false);
    // „neu" inside of another word says nothing.
    expect(read({ title: "Kinderfahrrad, neulich gekauft" })?.secondHand).toBe(
      true,
    );
  });

  it.each([
    "https://www.kleinanzeigen.de/s-fahrraeder/berlin/kinderfahrrad/k0c217l3331",
    "https://example.test/s-anzeige",
    "kein Link",
  ])("skips %s, which is no advertisement", (link) => {
    expect(read({ link })).toBeUndefined();
  });

  it("spends one search through the provider", async () => {
    const asked: URL[] = [];
    await searchClassifieds("Kinderfahrrad", {
      env: { SERPAPI_KEY: "test" },
      fetch: (async (url: string) => {
        asked.push(new URL(url));
        return Response.json({ organic_results: [] });
      }) as unknown as typeof fetch,
    });
    expect(asked.map(({ hostname }) => hostname)).toEqual(["serpapi.com"]);
  });
});

describe("what an advertisement asks", () => {
  const OWN = "Kinderfahrrad 16 Zoll blau";
  const asked = (snippet: string, overrides: Record<string, unknown> = {}) => {
    const { price, currency, negotiable, pickupOnly } =
      read({ snippet, ...overrides }) ?? {};
    return { price, currency, negotiable, pickupOnly };
  };

  it.each([
    [
      `${OWN}. 80 € VB. Nur Abholung. 10115 Mitte. 30.12.2026 ...`,
      { price: 80, negotiable: true, pickupOnly: true },
    ],
    [
      `Verkaufe unser Rad, es ist zu klein ... ${OWN}. 80 € VB. + Versand ab 2,49 €. 10115 ...`,
      { price: 80, negotiable: true, pickupOnly: false },
    ],
    [
      `${OWN} in Berlin - Mitte. 1 / 3. ${OWN}. 1.100 € VB. Versand möglich.`,
      { price: 1100, negotiable: true, pickupOnly: false },
    ],
    [
      `${OWN}. 80 € VB. Direkt kaufen Versand möglich. 10115 Mitte.`,
      { price: 80, negotiable: true, pickupOnly: false },
    ],
    [
      `${OWN}. 80 € VB. + ...`,
      { price: 80, negotiable: true, pickupOnly: false },
    ],
    [`${OWN}. 45 € ...`, { price: 45, negotiable: false, pickupOnly: null }],
    [
      `Puky Rad gelb. 30 € VB. Versand möglich. ${OWN}. 80 €. Nur Abholung.`,
      { price: 80, negotiable: false, pickupOnly: true },
    ],
  ])("is what stands behind its own title: %s", (snippet, expected) => {
    expect(asked(snippet)).toEqual({ currency: "EUR", ...expected });
  });

  it.each([
    ["another one's", "Puky Rad gelb. 45 € VB. Versand möglich. Sattel, neu."],
    ["nobody's", `45 € VB. Versand möglich. ${OWN}. 7. Berlin. 12.12.2026.`],
    ["cut off from the title", `${OWN} ... 45 € VB. Nur Abholung.`],
    ["a part's that is called alike", `Sattel für ${OWN}. 12 € VB.`],
    ["of the same name", `${OWN}. 6. Ulm. 23.12.2026. ${OWN}. 45 € VB.`],
    ["only a word for „make an offer“", `${OWN}. 1 € VB. Nur Abholung.`],
    ["missing", `${OWN}. VB. Nur Abholung. 10115 Mitte.`],
    ["nothing at all", `${OWN}. Zu verschenken. Nur Abholung.`],
  ])("is not known where the amount is %s", (_, snippet) => {
    expect(asked(snippet)).toMatchObject({ price: null, currency: null });
  });

  it("comes with the town, the day and the whole title", () => {
    expect(
      read({
        title: "Kinderfahrrad 16 Zoll für Mädchen ...",
        link: "https://www.kleinanzeigen.de/s-anzeige/kinderfahrrad-16-zoll-fuer-maedchen-mit-stuetzraedern/2900000002-217-3331",
        date: undefined,
        snippet:
          "Kinderfahrrad 16 Zoll für Mädchen mit Stützrädern. 60 € VB. Versand möglich. 66386 St. Ingbert. 30.12.2026. Details. Kategorie: Fahrräder",
      }),
    ).toMatchObject({
      rawTitle: "Kinderfahrrad 16 Zoll für Mädchen mit Stützrädern",
      price: 60,
      place: "66386 St. Ingbert",
      postedOn: "2026-12-30",
    });
  });

  it.each([
    ["Berlin - Mitte", "10115 Mitte. 30.12.2026", "10115 Berlin - Mitte"],
    ["Bayern", "83547 Musterdorf. 30.12.2026", "83547 Musterdorf"],
    // It may be the first half of a name.
    ["Bayern", "83547 Bad ...", "83547 Bayern"],
  ])("names the town: %s, %s", (named, behind, place) => {
    expect(
      read({
        title: `${OWN} in ${named}`,
        snippet: `${OWN}. 80 € VB. Nur Abholung. ${behind}`,
      }),
    ).toMatchObject({ price: 80, place });
  });

  it("puts the postcode before the place that is known already", () => {
    const place = (snippet: string) => read({ snippet })?.place;
    expect(place(`${OWN}. 80 € VB. Nur Abholung. 10115 Mitte.`)).toBe(
      "10115 Berlin - Mitte",
    );
    expect(place(`${OWN}. 80 € VB. Nur Abholung. 10115 ...`)).toBe(
      "10115 Berlin - Mitte",
    );
  });
});

describe("looking for tests and experiences", () => {
  it("asks for them by the name of the model", () => {
    expect(reportsQuestion("Kocharo KA-6200", {})).toMatchObject({
      engine: "google",
      q: "Kocharo KA-6200 Test Erfahrungen",
    });
  });

  it("keeps title, address, source and excerpt", () => {
    expect(
      readReports({
        organic_results: [
          {
            title: "Kocharo KA-6200 im Test",
            link: "https://tests.example/ka-6200",
            snippet: "Gleichmäßig knusprig, aber laut.",
            source: "Tests Beispiel",
          },
          { title: "Ohne Adresse", link: "javascript:alert(1)" },
          // What a shop says about its own goods is no test.
          { title: "Kocharo KA-6200", link: "https://www.amazon.de/dp/1" },
          { title: "Kocharo KA-6200", link: "https://www.otto.de/p/1" },
        ],
      }),
    ).toEqual([
      {
        title: "Kocharo KA-6200 im Test",
        url: "https://tests.example/ka-6200",
        source: "Tests Beispiel",
        excerpt: "Gleichmäßig knusprig, aber laut.",
      },
    ]);
  });

  it("finds nothing without calling it a failure", async () => {
    const nothing = await searchReports("Unbekannt X1", {
      env: { SERPAPI_KEY: "test" },
      fetch: (async () =>
        Response.json({
          search_metadata: { status: "Success" },
          error: "Google hasn't returned any results for this query.",
        })) as unknown as typeof fetch,
    });
    expect(nothing).toEqual([]);
  });
});
