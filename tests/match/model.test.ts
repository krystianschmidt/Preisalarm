import { describe, expect, it } from "vitest";

import type { OfferReading } from "../../src/lib/assistant/reading";
import { modelOf } from "../../src/lib/match/model";
import { validateSpec } from "../../src/lib/spec";
import { aReading } from "../helpers/finds";

const fridges = validateSpec({
  type: "category",
  title: "Kühl-Gefrierkombination",
  category: "Kühlschränke",
  brandAllowlist: ["Nordkessel"],
  searchQueries: ["Kühl-Gefrierkombination"],
});

const named = (
  rawTitle: string,
  reading: OfferReading | null = null,
  product: string | null = null,
) => modelOf(fridges, { rawTitle, product }, reading);

const read = (brand: string | null, model: string) =>
  aReading({ brand, model });

describe("without the assistant", () => {
  it.each([
    ["Nordkessel KG36NVIEB Kühl-Gefrierkombination 203 cm", "KG36NVIEB"],
    ["Fritella Kühlschrank FC-550/2 weiß", "FC-550/2"],
    ["Kühlgefrierkombi (KG 36) KGN39AIBT, A+++", "KGN39AIBT"],
  ])("recognises the designation in %s", (title, model) => {
    expect(named(title)?.name).toContain(model);
  });

  it.each([
    ["nothing but a brand", "Nordkessel Kühlschrank weiß"],
    ["a size", "Winterreifen 205/55 R16 91H"],
    ["a capacity", "Smartphone 256GB 12GB RAM"],
    ["a resolution", "Monitor 1920x1080 HDMI2.1"],
    ["a mark of quality", "Winterreifen 3PMSF DOT2024"],
    ["a protection class", "Lautsprecher IPX67"],
    ["a chip", "Grafikkarte RTX4070 12GB"],
    ["the memory of a chip", "Kocharo Grafikkarte RTX 4070 12GB GDDR6X"],
    ["a maker with a digit in its name", "INNO3D GeForce RTX 4070 Twin"],
    ["a system", "Kocharo Gaming PC 32GB RAM WIN11"],
    ["a processor", "Kocharo Gaming PC I7-12700KF 32GB"],
    ["another processor", "Kocharo Gaming PC R5-5600X 32GB"],
    ["a board", "Kocharo Gaming PC Ryzen 5 B550M 32GB"],
    ["a chip and its memory", "Kocharo Arbeitsspeicher DDR5-6000"],
    ["a way to receive", "Kocharo Fernseher 55 Zoll HDR10+ DVB-T2"],
    ["a speed", "Kocharo WLAN-Router AX3000"],
    ["a standard", "Kocharo Rauchmelder EN14604"],
    ["a colour", "Kocharo Gartentor RAL7016"],
    ["a battery", "Kocharo Akkuschrauber 18V-55"],
    ["how fast a chip is", "Kocharo Grafikkarte GPU 900 MHz Boost, 12 GB"],
    ["the same without a unit", "Kocharo Gaming PC, 32GB RAM 3600, 1TB SSD"],
    ["two kinds of memory", "Kocharo Smartphone 12GB/512GB schwarz"],
    ["the inside of a computer", "Kocharo Gaming PC I7-12700K/32GB/1TB"],
    ["a power supply", "Kocharo Gaming PC 1TB SSD, P700W, WLAN"],
  ])("finds none where there is only %s", (_what, title) => {
    expect(named(title)).toBeNull();
  });

  it("puts one model together however it is spelled", () => {
    const keys = [
      "Nordkessel KG36-NVIEB Kühlschrank",
      "Kühl-Gefrierkombi nordkessel KG36NVIEB",
      "KG36/NVIEB von Nordkessel",
    ].map((title) => named(title)?.key);

    expect(new Set(keys)).toEqual(new Set(["KG36NVIEB"]));
  });

  // Of each pair one is at least a third dearer than the other.
  it.each([
    [
      "De'Longhi Magnifica S ECAM22.110.B Kaffeevollautomat",
      "De'Longhi Magnifica S ECAM22.360.S Kaffeevollautomat",
    ],
    [
      "Bosch Professional GSR 18V-55 Akkuschrauber",
      "Bosch Professional GSB 18V-55 Schlagbohrschrauber",
    ],
    ["Weber Spirit E-325 Gasgrill", "Weber Genesis E-325 Gasgrill"],
    ["Insta360 X4 Kamera", "Insta360 Ace Pro 2 Kamera"],
    [
      "NORDKESSEL Kühlschrank 60 cm NKG E 610 mit Gefrierfach",
      "NORDKESSEL Kühlschrank 60 cm NKG E 610 X mit Gefrierfach",
    ],
    // The same monitor comes along with both.
    [
      "Kocharo Gaming PC SET BK 2901 RTX 5060 mit Monitor MP272L",
      "Kocharo Gaming PC SET BK 2911 RTX 5070 mit Monitor MP272L",
    ],
    // One with batteries, one without.
    [
      "Bosch GSR 18V-55 Akkuschrauber 06019H5202",
      "Bosch GSR 18V-55 Akkuschrauber",
    ],
  ])("keeps „%s“ and „%s“ apart", (one, other) => {
    const model = named(one);
    expect(model === null || model.key !== named(other)?.key).toBe(true);
  });
});

describe("a designation in pieces", () => {
  it.each([
    [
      "Kocharo Kühlschrank 60 cm schwarz 300 L NKG E 610 BL. Mit Gefrierfach",
      "Kocharo NKG E 610 BL",
    ],
    ["Kocharo NKG E 610 X Kühlschrank 60 cm", "Kocharo NKG E 610 X"],
    ["Bosch Professional GSR 12V-15 FC Solo", "Bosch GSR 12V-15 FC"],
    ["Miele Geschirrspüler G 7110 SC AutoDos", "Miele G 7110 SC"],
    ["Continental WinterContact TS 870 205/55 R16", "Continental TS 870"],
    ["Stihl Motorsäge MS 261 C-M, 40 cm", "Stihl MS 261 C-M"],
    ["Bosch GSR 18V-55 Solo, 06019H5202", "Bosch GSR 18V-55 06019H5202"],
    ["Bosch Geschirrspüler SMV 46KX01E", "Bosch SMV 46KX01E"],
  ])("is read whole in „%s“", (title, name) => {
    expect(named(title)?.name).toBe(name);
  });

  it.each([
    ["ECAM 22.110.B", "ECAM22.110.B"],
    ["DHP 484 RTJ", "DHP484RTJ"],
    ["SMV 46 KX 01 E", "SMV46KX01E"],
    ["TE 651319 RW", "TE651319RW"],
  ])("is the same as in one: %s", (pieces, whole) => {
    const inTitle = (designation: string) =>
      named(`Kocharo Gerät ${designation} mit Zubehör`)?.key;

    expect(inTitle(pieces)).toBeDefined();
    expect(inTitle(pieces)).toBe(inTitle(whole));
  });

  it.each([
    ["the brand and a series", "AEG 6000 ProSense Waschmaschine"],
    ["two standards", "Kocharo Kinderwagen DIN EN 1888"],
    ["a seal", "Kocharo Matratze OEKO TEX 100"],
    ["a capacity", "Kocharo Festplatte SSD 1000 GB"],
    ["a power", "Kocharo Heizlüfter ECO 2000 W"],
    ["a chip", "Kocharo Gaming PC MSI RTX 4070"],
    ["a former price", "Kocharo Mixer UVP 499 Euro"],
    ["a year", "Kocharo Mixer Modell NEU 2026"],
    ["a word for the shop window", "Kocharo Staubsauger TURBO 3000"],
    ["a number of pieces", "Kocharo Küchenhelfer SET 100 teilig"],
    ["the dimensions", "Kocharo Regal B 160 x H 180 x T 40"],
    ["the dimensions in capitals", "Kocharo Regal B 160 H 180 T 40"],
    ["too little to be one", "Kocharo Hochdruckreiniger K 5 Premium"],
    [
      "a title all in capitals",
      "KOCHARO KÜHLSCHRANK WEISS BREIT 600 EDEL MIT GEFRIERFACH",
    ],
  ])("is not %s", (_what, title) => {
    expect(named(title)).toBeNull();
  });
});

describe("with the assistant", () => {
  it("goes by the model it names", () => {
    expect(
      named("Kocharo AirChef 6,2 l", read("Kocharo", "AirChef 6")),
    ).toEqual({ key: "KOCHAROAIRCHEF6", name: "Kocharo AirChef 6" });
  });

  it("keeps two brands apart that use the same name", () => {
    expect(named("x", read("Kocharo", "Classic 3"))?.key).not.toBe(
      named("x", read("Fritella", "Classic 3"))?.key,
    );
  });

  it.each([
    ["without the brand", read(null, "KA6200")],
    ["with the name of the series", read("Kocharo", "Double Stack KA-6200")],
  ])("knows a maker's designation %s", (_what, reading) => {
    expect(named("x", reading)?.key).toBe(
      named("x", read("Kocharo", "KA-6200"))?.key,
    );
  });

  it("knows a designation in pieces by whoever named it", () => {
    const key = named("Kocharo Kühlschrank 60 cm NKG E 610 X, weiß")?.key;

    expect(key).toBeDefined();
    for (const model of ["NKG E 610 X", "KOCHA NKG E 610 X", "NKGE610X"]) {
      expect(named("x", read("Kocha", model))?.key).toBe(key);
    }
  });

  it.each([
    ["De'Longhi", "ECAM22.110.B", "ECAM22.360.S"],
    ["Bosch", "GSR 18V-55", "GSB 18V-55"],
  ])("keeps two models of %s apart that begin or end alike", (brand, a, b) => {
    expect(named("x", read(brand, a))?.key).not.toBe(
      named("x", read(brand, b))?.key,
    );
  });

  it("takes no first word for a brand where the title names none", () => {
    expect(named("Kühlschrank AirChef 6", read(null, "AirChef 6"))?.name).toBe(
      "AirChef 6",
    );
  });

  it("does not name the brand twice", () => {
    expect(named("x", read("Kocharo", "Kocharo One"))?.name).toBe(
      "Kocharo One",
    );
  });
});

describe("listed on the page of a product", () => {
  const page = "Nordkessel KG36NVIEB";

  it("goes by that where the title names no model", () => {
    const silent = "Kühl-Gefrierkombination weiß 203 cm";

    expect(named(silent, null, page)).toEqual({
      key: "KG36NVIEB",
      name: page,
    });
    expect(named(silent, aReading(), page)?.name).toBe(page);
  });

  it("keeps the model its title names, for a page may be wrong", () => {
    expect(named("Nordkessel KGN39AIBT weiß", null, page)?.key).toBe(
      "KGN39AIBT",
    );
  });
});

it("tells nothing apart for a product that is one model", () => {
  const one = validateSpec({ ...fridges, type: "concrete" });

  expect(
    modelOf(one, { rawTitle: "Nordkessel KG36NVIEB", product: null }, null),
  ).toBeNull();
});
