/** What the same thing usually costs, going by what it is offered for. */
import { describe, expect, it } from "vitest";

import {
  medianOf,
  strikinglyBelow,
  usualPriceAmong,
  type Decided,
} from "../../src/lib/price/usual";
import { anOffer, type RawOffer } from "../../src/lib/search/offer";
import { validateSpec } from "../../src/lib/spec";

const NOW = new Date("2027-01-05T06:00:00Z");
const DAY = 24 * 60 * 60 * 1000;

const lens = validateSpec({
  type: "concrete",
  title: "Norda Festbrennweite 50 mm",
  category: "Objektiv",
  condition: "any",
  searchQueries: ["Norda 50 mm"],
  matchRules: { mustInclude: ["Norda"] },
});
const lenses = validateSpec({
  ...lens,
  type: "category",
  title: "Festbrennweite 50 mm",
});

const at = (
  price: number | null,
  facts: Partial<Decided> = {},
  offer: Partial<RawOffer> = {},
): Decided => ({
  offer: anOffer({ rawTitle: "Norda 50 mm", price, ...offer }),
  verdict: "match",
  bundleCount: 1,
  modelKey: null,
  lastSeen: NOW,
  ...facts,
});
const used = (price: number, facts?: Partial<Decided>) =>
  at(price, facts, { secondHand: true });

const NEW_ONE = { rawTitle: "Norda 50 mm", secondHand: false };
const USED_ONE = { rawTitle: "Norda 50 mm", secondHand: true };

it("takes the middle of the prices, and of an even number between two", () => {
  expect(medianOf([900, 100, 200])).toBe(200);
  expect(medianOf([400, 100, 900, 200])).toBe(300);
});

describe("the usual price", () => {
  it("is known from the fifth offer on", () => {
    const four = [300, 310, 320, 330].map((price) => at(price));
    expect(usualPriceAmong(lens, four, NOW)(NEW_ONE, null)).toBeNull();
    expect(usualPriceAmong(lens, [...four, at(340)], NOW)(NEW_ONE, null)).toBe(
      320,
    );
  });

  it("is that of used ones for a used one, and that of all for any other", () => {
    const offers = [
      ...[300, 310, 320, 330, 340].map((price) => at(price)),
      ...[90, 100, 110, 120].map((price) => used(price)),
    ];
    // Four of them say nothing yet, and a used one may well cost a third.
    expect(usualPriceAmong(lens, offers, NOW)(USED_ONE, null)).toBeNull();

    const usual = usualPriceAmong(lens, [...offers, used(130)], NOW);
    expect(usual(USED_ONE, null)).toBe(110);
    expect(usual(NEW_ONE, null)).toBe(215);
    // Where only the title says so.
    expect(usual({ ...NEW_ONE, rawTitle: "Norda gebraucht" }, null)).toBe(110);
  });

  it("is that of the same model where several are welcome", () => {
    const offers = [
      ...[300, 310, 320, 330, 340].map((price) => at(price, { modelKey: "A" })),
      ...[60, 70].map((price) => at(price, { modelKey: "B" })),
      ...[10, 11, 12, 13, 14].map((price) => at(price)),
    ];
    const usual = usualPriceAmong(lenses, offers, NOW);
    expect(usual(NEW_ONE, "A")).toBe(320);
    expect(usual(NEW_ONE, "B")).toBeNull();
    // Nobody knows what those have in common.
    expect(usual(NEW_ONE, null)).toBeNull();
  });

  it("is that of the same variant where the model is not known", () => {
    const variants = validateSpec({
      ...lenses,
      matchRules: { mustIncludeAny: ["f/1.4", "f/1.8"] },
    });
    const of = (variant: string, prices: number[], modelKey?: string) =>
      prices.map((price) =>
        at(
          price,
          { modelKey: modelKey ?? null },
          { rawTitle: `Norda 50 mm ${variant}` },
        ),
      );
    const usual = usualPriceAmong(
      variants,
      [
        ...of("f/1.4", [900, 910, 920, 930], "A"),
        ...of("f/1.4", [700, 710, 720]),
        ...of("f/1.8", [100, 110, 120, 130, 140]),
      ],
      NOW,
    );
    const fast = { ...NEW_ONE, rawTitle: "Norda 50 mm f/1.4 schwarz" };
    expect(usual(fast, null)).toBe(900);
    // Four of its own model are too few.
    expect(usual(fast, "A")).toBe(900);
    expect(usual({ ...fast, rawTitle: "Norda f/1.8" }, null)).toBe(120);
  });

  it("counts what fits, names a price and was seen within two months", () => {
    const offers = [
      ...[300, 310, 320, 330].map((price) => at(price)),
      at(20, { verdict: "rejected" }),
      at(20, { verdict: "question" }),
      at(20, { verdict: "excluded" }),
      at(null, { verdict: "listed" }),
      at(20, { lastSeen: new Date(NOW.getTime() - 61 * DAY) }),
    ];
    expect(usualPriceAmong(lens, offers, NOW)(NEW_ONE, null)).toBeNull();
    // One that is gone by today still says what such a thing costs.
    const gone = at(340, { lastSeen: new Date(NOW.getTime() - 20 * DAY) });
    expect(usualPriceAmong(lens, [...offers, gone], NOW)(NEW_ONE, null)).toBe(
      320,
    );
  });

  it("is on the target's basis, with shipping where it is known", () => {
    const pairs = validateSpec({
      ...lens,
      quantity: 2,
      priceThreshold: { scope: "total", amount: 500 },
    });
    const single = [300, 300, 300].map((price) => at(price));
    const double = [590, 610].map((price) =>
      at(price - 10, { bundleCount: 2 }, { shipping: 10 }),
    );
    const offers = [...single, ...double];
    expect(usualPriceAmong(pairs, offers, NOW)(NEW_ONE, null)).toBe(600);

    const each = validateSpec({
      ...pairs,
      priceThreshold: { scope: "per_unit", amount: 250 },
    });
    expect(usualPriceAmong(each, offers, NOW)(NEW_ONE, null)).toBe(300);
  });
});

it("calls a price striking from less than half of what is usual", () => {
  expect(strikinglyBelow(649, 1300)).toBe(1300);
  expect(strikinglyBelow(650, 1300)).toBeNull();
  expect(strikinglyBelow(1, null)).toBeNull();
});
