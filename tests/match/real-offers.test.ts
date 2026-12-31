/**
 * The rules against offers nobody wrote for them.
 *
 * Every other title in this folder was made up by somebody who knew the rule.
 * These came back from Google Shopping, and each amount below was checked by
 * reading the title. A rule that is changed shows here what that does to them.
 */
import { describe, expect, it } from "vitest";

import { classifyOffer } from "../../src/lib/match/filter";
import { comparisonValue, resolveOfferForSpec } from "../../src/lib/price/unit";
import { validateSpec, type ProductSpec } from "../../src/lib/spec";
import { REAL_ANSWERS, realOffers } from "../helpers/real-answers";

/** Word for word what the definition chat delivered, except for the target. */
const tyres = validateSpec({
  type: "category",
  title: "Winterreifen 205/55 R16 (Continental/Michelin/Goodyear), 4 Stück",
  category: "Winterreifen",
  requiredAttributes: {
    size: "205/55 R16",
    season: "winter",
    condition: "new",
  },
  brandAllowlist: ["Continental", "Michelin", "Goodyear"],
  quantity: 4,
  condition: "new",
  priceThreshold: { scope: "total", amount: 480, currency: "EUR" },
  searchQueries: ["Continental Winterreifen 205/55 R16"],
  matchRules: { mustInclude: [], mustMatchBrand: true },
});

const headphones = validateSpec({
  type: "concrete",
  title: "Sony WH-1000XM5",
  category: "Kopfhörer",
  quantity: 1,
  condition: "new",
  priceThreshold: { scope: "total", amount: 250, currency: "EUR" },
  searchQueries: ["Sony WH-1000XM5"],
  matchRules: { mustInclude: ["WH-1000XM5"], mustMatchBrand: false },
});

function judge(
  spec: ProductSpec,
  file: (typeof REAL_ANSWERS)[keyof typeof REAL_ANSWERS],
) {
  const judged = realOffers(file).map((offer) => {
    const unit = resolveOfferForSpec(spec, offer);
    return {
      offer,
      cost: unit.verdict === "resolved" ? comparisonValue(unit, "total") : null,
      result: classifyOffer(spec, offer, unit, "EUR"),
    };
  });

  const tally: Record<string, number> = {};
  for (const { result } of judged) {
    if (result.verdict === "accept") continue;
    const key = `${result.verdict}: ${result.reason.rule}`;
    tally[key] = (tally[key] ?? 0) + 1;
  }

  return {
    accepted: judged
      .filter(({ result }) => result.verdict === "accept")
      .map(({ offer, cost }) => [cost, offer.rawTitle] as const)
      .sort(([a], [b]) => (a ?? 0) - (b ?? 0)),
    tally,
  };
}

describe("winter tyres, four of them, new", () => {
  it("takes the sets and the pair, each for what four cost", () => {
    const { accepted, tally } = judge(tyres, REAL_ANSWERS.tyresByBrand);

    expect(accepted).toEqual([
      [
        365.44,
        "2-er Satz Continental WinterContact TS-870 3PMSF 4PR 205/55 R16 91T Winterreifen",
      ],
      [
        371.52,
        "4x Winter-Reifen 205/55 R16 91T Continental WinterContact TS-870 3PMSF Pneu Satz",
      ],
      [
        377.9,
        "4 Winterreifen Continental Wintercontact Ts 870 205/55 R16 91t Evc",
      ],
      [
        402.4,
        "4x Continental Wintercontact Ts 830 P M+s 205/55 R16 91h 2055516",
      ],
      [445, "4x Continental WinterContact TS 870 205/55 R16 91H M+S"],
      [
        650.99,
        "4x Continental Wintercontact Ts 870 Xl M+s 3pmsf 205/55r16 94v Reifen",
      ],
    ]);

    expect(tally).toEqual({
      // 13 marked by the provider, two only by the tread depth in the title.
      "reject: required-attributes": 15,
      // „Conti“, and every one of them sells tyres on rims.
      "reject: brand": 5,
      // A shop's title often leaves the size or the count to its own page.
      "uncertain: unstated-attribute": 9,
      "uncertain: unresolved-unit": 5,
    });
  });

  it("finds next to nothing in a search without a brand", () => {
    const { accepted, tally } = judge(tyres, REAL_ANSWERS.tyres);

    expect(accepted).toEqual([]);
    expect(tally).toEqual({
      "reject: brand": 37,
      "uncertain: unstated-attribute": 3,
    });
  });
});

describe("one pair of headphones, new", () => {
  it("takes what is new and asks about bulk orders only", () => {
    const { accepted, tally } = judge(headphones, REAL_ANSWERS.headphones);

    expect(accepted).toHaveLength(20);
    expect(tally).toEqual({
      "reject: condition": 14,
      // Shops in Jordan and Tanzania, shown at Google's conversion.
      "reject: currency": 2,
      // 15,71 € for headphones that cost 250.
      "reject: price": 1,
      // „25x … mit Logo bedrucken“
      "uncertain: unresolved-unit": 3,
    });
  });

  it("charges the whole pack of two to somebody who wants one", () => {
    const { accepted } = judge(headphones, REAL_ANSWERS.headphones);

    expect(accepted.at(-1)?.[0]).toBe(491.9);
    expect(accepted.at(-1)?.[1]).toContain("Doppelpack");
  });
});
