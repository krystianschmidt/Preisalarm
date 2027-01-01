import { describe, expect, it } from "vitest";

import { SEED_SPECS } from "../../src/db/seed";
import { validateSpec } from "../../src/lib/spec";
import {
  EMPTY_SPEC_FORM,
  readSpecForm,
  toNewSpec,
  toSpecForm,
  type SpecForm,
} from "../../src/lib/spec-form";

const fridge = validateSpec({
  type: "category",
  title: "Kühl-Gefrierkombination",
  notes: "Leise, weil die Küche offen ist.",
  category: "Kühlschränke",
  requiredAttributes: { condition: "new", Breite: "60 cm" },
  optionalAttributes: { Farbe: "weiß" },
  brandAllowlist: ["Nordkessel", "Fritella"],
  quantity: 1,
  condition: "any",
  usedMaxPrice: 250,
  priceThreshold: { scope: "total", amount: 480.5 },
  searchQueries: ["Kühl-Gefrierkombination 60 cm"],
  usedQuery: "Kühlkombi",
  sources: { ebay: true, classifieds: true, stores: false },
  quality: { priority: "quality", minRating: 4.2 },
  matchRules: {
    mustInclude: ["60 cm"],
    mustIncludeAny: ["Kühlschrank", "Kühlkombi"],
    mustExclude: ["Camping"],
    excludeMerchants: ["Ramschkiste"],
  },
});

const form = (changes: Partial<SpecForm> = {}): SpecForm => ({
  ...EMPTY_SPEC_FORM,
  title: "Kühlschrank",
  category: "Kühlschränke",
  searchQueries: "Kühlschrank",
  ...changes,
});

function read(changes: Partial<SpecForm>) {
  const result = readSpecForm(form(changes));
  if (!result.ok) throw new Error(result.message);
  return result.fields;
}

describe("a form nobody touched", () => {
  it.each([fridge, ...SEED_SPECS].map((spec) => [spec.title, spec] as const))(
    "gives back %s as it was",
    (_title, spec) => {
      const result = readSpecForm(toSpecForm(spec));

      expect(result.ok && validateSpec(toNewSpec(result))).toEqual(spec);
    },
  );

  it("names keys and values in German", () => {
    expect(toSpecForm(fridge)).toMatchObject({
      requiredAttributes: "Zustand: Neu\nBreite: 60 cm",
      targetAmount: "480,50",
      usedMaxPrice: "250",
      minRating: "4,2",
    });
  });
});

describe("what somebody types", () => {
  it.each([
    ["one per line", "Kühlschrank\nKühlkombi"],
    ["with commas, as in any list", "Kühlschrank, Kühlkombi"],
    ["and without the spaces", "Kühlschrank,Kühlkombi,"],
    ["with empty lines between them", "\n Kühlschrank \n\nKühlkombi\n"],
  ])("is a list of words %s", (_how, mustIncludeAny) => {
    expect(read({ mustIncludeAny }).matchRules?.mustIncludeAny).toEqual([
      "Kühlschrank",
      "Kühlkombi",
    ]);
  });

  it("keeps the comma of a number and of a query", () => {
    // „1,5 TB“ was split at its comma, into two terms and two searches.
    const fields = read({
      mustInclude: "1,5 TB, USB-C",
      searchQueries: "SSD 1,5 TB, extern\nSSD 2 TB",
    });

    expect(fields.matchRules?.mustInclude).toEqual(["1,5 TB", "USB-C"]);
    expect(fields.searchQueries).toEqual(["SSD 1,5 TB, extern", "SSD 2 TB"]);
  });

  it("understands the German names of attributes", () => {
    expect(
      read({
        requiredAttributes: "größe: 205/55 R16\nSaison = Winter\nBreite: 60 cm",
      }).requiredAttributes,
    ).toEqual({ size: "205/55 R16", season: "winter", Breite: "60 cm" });
  });

  it("takes an empty amount for none", () => {
    expect(read({ targetAmount: " " }).priceThreshold).toBeNull();
    expect(read({ targetAmount: "1.299" }).priceThreshold).toEqual({
      scope: "total",
      amount: 1299,
    });
  });

  it("drops a limit for used goods unless new ones are wanted as well", () => {
    // The field is not on the screen then, so nobody can see what is in it.
    const limitWith = (condition: SpecForm["condition"]) =>
      read({ usedMaxPrice: "200", condition }).usedMaxPrice;

    expect(limitWith("new")).toBeNull();
    expect(limitWith("used")).toBeNull();
    expect(limitWith("any")).toBe(200);
  });

  it("shows a name as it is stored, or saving it would rename it", () => {
    const spec = { ...fridge, requiredAttributes: { breite: "60 cm" } };
    const form = toSpecForm(spec);

    expect(form.requiredAttributes).toBe("breite: 60 cm");
    expect(read(form).requiredAttributes).toEqual({ breite: "60 cm" });
  });

  it.each<[string, Partial<SpecForm>, RegExp]>([
    ["priceThreshold.amount", { targetAmount: "480abc" }, /kein Betrag/],
    [
      "usedMaxPrice",
      { usedMaxPrice: "günstig", condition: "any" },
      /kein Betrag/,
    ],
    ["quantity", { quantity: "2.5" }, /ganze Zahl/],
    ["quantity", { quantity: "4 Stück" }, /ganze Zahl/],
    ["quantity", { quantity: "" }, /ganze Zahl/],
    ["quality.minRating", { minRating: "6" }, /zwischen 1 und 5/],
    ["requiredAttributes", { requiredAttributes: "60 cm" }, /„60 cm“/],
    ["requiredAttributes", { requiredAttributes: "Breite:" }, /„Breite:“/],
    [
      "requiredAttributes",
      { requiredAttributes: "Größe: L\nsize: M" },
      /„Größe“ steht zweimal/,
    ],
  ])("is refused with the field %s", (field, changes, message) => {
    expect(readSpecForm(form(changes))).toEqual({
      ok: false,
      message: expect.stringMatching(message),
      fieldPaths: [field],
    });
  });
});

it("refuses what is no form at all", () => {
  for (const input of [null, "x", {}, { ...form(), ebay: "ja" }]) {
    expect(readSpecForm(input)).toMatchObject({ ok: false });
  }
});
