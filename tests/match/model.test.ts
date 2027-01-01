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
