import { describe, expect, it } from "vitest";

import {
  containsName,
  containsTerm,
  hasRequired,
  isBlank,
  wordsAfter,
} from "../../src/lib/match/terms";

it("answers the same for a title it has long forgotten", () => {
  const ask = () => [
    containsTerm("Sony WH1000 XM5 schwarz", "WH-1000XM5"),
    containsTerm("Alufelge 7x16", "LG"),
    containsName("Sony WH1000 XM5 schwarz", "Sony"),
  ];
  const before = ask();
  for (let n = 0; n < 6000; n += 1) containsName(`Angebot ${n}`, "Sony");

  expect(before).toEqual([true, false, true]);
  expect(ask()).toEqual(before);
});

describe("a required term", () => {
  it.each([
    // [term, title]
    ["WH-1000XM5", "Sony WH-1000XM5 Kopfhörer"],
    ["WH-1000XM5", "Sony WH1000XM5B schwarz"],
    ["WH-1000XM5", "SONY WH 1000 XM5"],
    ["XM5", "Sony WH-1000XM5 Kopfhörer"],
    ["205/55", "4x Goodyear 205/55R16 91T"],
    ["R16", "4x Goodyear 205/55R16 91T"],
    ["R16", "4x Goodyear 205/55 ZR16 91W"],
    ["R16", "4x Goodyear 205/55 R16C"],
    ["128 GB", "Apple iPhone 15 128GB"],
    ["1,5 TB", "Festplatte 1.5TB"],
    ["10.000 mAh", "Powerbank 10000mAh"],
    ["warmweiß", "LED E27 WARMWEISS"],
    ["warmweiß", "LED E27 warm-weiß"],
    ["Kaffeemühle", "KAFFEEMUEHLE Baratza"],
    ["Kaffeemühle", "Baratza Kaffee Mühle"],
    ["Runflat", "Pirelli 225/45 R18 Run Flat"],
    ["S24+", "Samsung Galaxy S24 Plus"],
    ["TS870", "Continental WinterContactTS870"],
    ["WinterContact", "CONTINENTAL WINTERCONTACT TS870"],
  ])("„%s“ is found in „%s“, however it is written", (term, title) => {
    expect(containsTerm(title, term)).toBe(true);
  });

  it.each([
    ["Siebträger", "Rancilio Silvia Siebträgermaschine"],
    ["Kopfhörer", "Funkkopfhörer von Sony"],
    ["Pads", "100 Kaffeepads mild"],
    ["Akku", "Akkustaubsauger Dyson V15"],
    ["Kaffeemühle", "Baratza Kaffeemühlen im Vergleich"],
    ["rot", "rote Laufschuhe"],
    ["LED", "6 LEDs warmweiß"],
  ])("„%s“ is found as part of a German word in „%s“", (term, title) => {
    expect(containsTerm(title, term)).toBe(true);
  });

  it.each([
    ["LG", "Alufelge 7x16"],
    ["LG", "Mainboard LGA1700"],
    ["Dell", "HP Notebook Modell 2024"],
    ["Ace", "Acer Swift 3"],
    ["rot", "Brotbackautomat"],
    ["8 GB", "Kingston 128GB"],
    ["5 TB", "Festplatte 1,5 TB"],
    ["R16", "4x Continental 205/55 R160"],
    ["M3", "Schrauben M365"],
    ["XM5", "Sony WH-1000XM55"],
    ["S24+", "Samsung Galaxy S24 128GB"],
    ["205/55", "Continental 205/60 R16"],
    ["42158", "LEGO 421581"],
  ])("„%s“ is not found in „%s“", (term, title) => {
    expect(containsTerm(title, term)).toBe(false);
  });

  it("must appear as one piece, not scattered over the title", () => {
    expect(containsTerm("Baratza Encore Kaffeemühle", "Baratza Encore")).toBe(
      true,
    );
    expect(containsTerm("Baratza Kaffeemühle Encore", "Baratza Encore")).toBe(
      false,
    );
  });

  it("never joins two numbers", () => {
    expect(containsTerm("Modell 1 5-teilig", "15")).toBe(false);
    expect(containsTerm("Reifen 20555 R16", "205/55")).toBe(false);
  });
});

describe("an entry that names several words", () => {
  it("is met by any of them", () => {
    const entry = "PC oder Rechner oder Computer";

    expect(containsTerm("Norda Gaming-PC mit 32 GB", entry)).toBe(true);
    expect(containsTerm("Norda Spielerechner", "PC ODER Rechner")).toBe(true);
    expect(containsTerm("Norda Grafikkarte 12 GB", entry)).toBe(false);
    expect(hasRequired("Norda Gasgrill", "Gas oder Öl", ["Gasgrill"])).toBe(
      true,
    );
  });

  it("requires something, whatever else stands in it", () => {
    expect(containsTerm("Norda Grafikkarte", "PC oder –")).toBe(false);
  });
});

describe("a brand", () => {
  it.each([
    ["LEGO", "LEGO® Technic 42158"],
    ["De'Longhi", "DeLonghi Dedica Siebträger"],
    ["De'Longhi", "De’Longhi Dedica Siebträger"],
    ["Black+Decker", "BLACK DECKER Akkuschrauber"],
    ["Nestlé", "NESTLE Dolce Gusto"],
    ["Makita", "Makita-Akkuschrauber 18V"],
    // From a real answer.
    ["Continental", "ContinentalWinter Contact (205/55 R16 91H) Winterreifen"],
    ["TomTom", "TOMTOM Go Classic"],
  ])("%s is named by „%s“", (brand, title) => {
    expect(containsName(title, brand)).toBe(true);
  });

  // A name never forms a compound: what looks like one is another word.
  it.each([
    ["Dell", "HP Modell 2024"],
    ["Braun", "Kaffeemaschine dunkelbraun"],
    ["Intel", "Intelligente Waage"],
    ["LEGO", "Legosteine kompatibel"],
    ["LG", "Felge"],
  ])("%s is not named by „%s“", (brand, title) => {
    expect(containsName(title, brand)).toBe(false);
  });
});

describe("a short word that is required", () => {
  const grill = ["Gasgrill mit 3 Brennern", "Gas Grill Edelstahl"];

  it.each([
    "Weber Spirit Gasgrill E-325",
    "Gasgrillwagen mit Deckel",
    "Grillwagen, Gas, 3 Brenner",
  ])("is found in „%s“, as the product is called by it", (title) => {
    expect(hasRequired(title, "Gas", grill)).toBe(true);
  });

  it.each([
    // Another compound. Nobody has said that it is meant.
    "Gasflasche 11 kg",
    "Grill für die Gasse",
    "Holzkohlegrill",
  ])("is not in „%s“", (title) => {
    expect(hasRequired(title, "Gas", grill)).toBe(false);
  });

  it("may end a compound, and not stand in the middle of one", () => {
    expect(hasRequired("Puky Fahrrad", "Rad", ["Fahrrad 16 Zoll"])).toBe(true);
    expect(hasRequired("Fahrradkorb", "Rad", ["Fahrradkorb"])).toBe(false);
  });

  it("says nothing by what only belongs to the product", () => {
    const lit = ["Grill mit Gasanzünder"];
    expect(hasRequired("Gasanzünder 3er Pack", "Gas", lit)).toBe(false);
  });
});

describe("what follows a term", () => {
  it("is given for every mention, in the pieces titles are compared by", () => {
    expect(
      wordsAfter("iPhone 16 ProMax und iPhone-16 (neu)", "iPhone 16"),
    ).toEqual([["PRO", "MAX", "UND", "I", "PHONE", "16", "NEU"], ["NEU"]]);
  });

  it("is nothing where the term is not mentioned, or says nothing", () => {
    expect(wordsAfter("iPhone 160", "iPhone 16")).toEqual([]);
    expect(wordsAfter("iPhone 16", "–")).toEqual([]);
  });
});

describe("a term without a word or a number", () => {
  it("is blank, so nothing can be required by it", () => {
    for (const entry of ["", "   ", "–", "/"]) {
      expect(isBlank(entry), entry).toBe(true);
      // A specification stored before the write path refused these must not
      // lose every offer because of one.
      expect(containsTerm("Irgendein Titel", entry), entry).toBe(true);
      expect(containsName("Irgendein Titel", entry), entry).toBe(true);
    }
    expect(isBlank("E27")).toBe(false);
  });
});
