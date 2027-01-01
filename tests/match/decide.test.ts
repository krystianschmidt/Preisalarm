import { describe, expect, it } from "vitest";

import {
  decideOffer,
  objectionsIn,
  type Answer,
  type Situation,
} from "../../src/lib/match/decide";
import { objectionKey } from "../../src/lib/match/filter";
import { resolveOfferForSpec } from "../../src/lib/price/unit";
import type { RawOffer } from "../../src/lib/search/offer";
import { validateSpec } from "../../src/lib/spec";
import { euroOffer } from "../helpers/finds";

const tyres = validateSpec({
  type: "category",
  title: "Winterreifen 205/55 R16",
  category: "Winterreifen",
  requiredAttributes: { size: "205/55 R16" },
  quantity: 4,
  priceThreshold: { scope: "total", amount: 480 },
  searchQueries: ["Winterreifen 205/55 R16"],
  matchRules: { mustExclude: ["Runflat"] },
});

const STATED = "4x Continental TS870 205/55 R16";
/** It does not say which size the price is for. */
const UNSTATED = "4x Continental TS870 (alle Größen)";

function decide(
  title: string,
  {
    price = 460,
    facts = {},
    spec = tyres,
    ...said
  }: Partial<
    Pick<Situation, "reading" | "answer" | "modelExcluded" | "usual">
  > & {
    price?: number | null;
    facts?: Partial<RawOffer>;
    spec?: typeof tyres;
  } = {},
) {
  const situation = situationOf(title, price, facts, spec);
  return decideOffer({ ...situation, ...said });
}

function situationOf(
  title: string,
  price: number | null = 460,
  facts: Partial<RawOffer> = {},
  spec = tyres,
): Situation {
  const offer = euroOffer(title, price, facts);
  return {
    spec,
    currency: "EUR",
    offer,
    resolution: resolveOfferForSpec(spec, offer),
    reading: null,
    answer: null,
    modelExcluded: false,
    usual: null,
  };
}

const said = (
  decision: Answer["decision"],
  settled: string[] | null = [],
  bundleCount: number | null = null,
): Answer => ({
  decision,
  bundleCount,
  settled: settled === null ? null : new Set(settled),
});

/** A yes to everything that is held against the offer now. */
function yesTo(title: string, bundleCount: number | null = null): Answer {
  const { rejections, doubts } = objectionsIn(situationOf(title));
  return said(
    "accepted",
    [...rejections, ...doubts].map(objectionKey),
    bundleCount,
  );
}

describe("nobody has said anything", () => {
  it("goes by the rules", () => {
    expect(decide(STATED)).toEqual({ verdict: "match", bundleCount: 4 });
    expect(decide(`${STATED} Runflat`)).toMatchObject({
      verdict: "rejected",
      reason: { rule: "excluded-term" },
    });
    expect(decide(UNSTATED)).toMatchObject({
      verdict: "question",
      reason: { rule: "unstated-attribute", attribute: "size" },
    });
  });

  it("asks nothing about what is far too dear, whatever the answer", () => {
    // The target is 480 €.
    expect(decide(UNSTATED, { price: 720 }).verdict).toBe("question");
    expect(decide(UNSTATED, { price: 721 })).toEqual({
      verdict: "rejected",
      reason: {
        rule: "not-worth-asking",
        doubt: {
          rule: "unstated-attribute",
          attribute: "size",
          required: "205/55 R16",
        },
      },
    });
    // It may be dear and clear, and is then listed like any other.
    expect(decide(STATED, { price: 900 }).verdict).toBe("match");
    // Somebody took it in all the same.
    expect(
      decide(UNSTATED, { price: 900, answer: yesTo(UNSTATED) }).verdict,
    ).toBe("match");

    const open = validateSpec({ ...tyres, priceThreshold: undefined });
    expect(decide(UNSTATED, { price: 9000, spec: open }).verdict).toBe(
      "question",
    );
  });

  it("asks how many there are only where the price leaves that open", () => {
    const silent = "Continental TS870 205/55 R16";
    // Even as a set it costs more than anybody would pay.
    expect(decide(silent, { price: 900 }).verdict).toBe("rejected");

    // For one piece out of it the price may be a bargain.
    const perUnit = validateSpec({
      ...tyres,
      priceThreshold: { scope: "per_unit", amount: 120 },
    });
    expect(decide(silent, { price: 900, spec: perUnit }).verdict).toBe(
      "question",
    );
  });

  it("does not believe a price far below what such a thing costs", () => {
    // The target says 480 €, the other offers about 1.000 €.
    const at = (price: number, usual: number | null, spec = tyres) =>
      decide(STATED, { price, usual, spec });
    expect(at(199, 1000)).toEqual({
      verdict: "rejected",
      reason: { rule: "price", comparisonValue: 199, limit: 200 },
    });
    expect(at(200, 1000).verdict).toBe("match");
    expect(at(199, null).verdict).toBe("match");

    // It takes no target to know that, and a question comes after it.
    const open = validateSpec({ ...tyres, priceThreshold: undefined });
    expect(at(199, 1000, open).verdict).toBe("rejected");
    expect(decide(UNSTATED, { price: 199, usual: 1000 }).verdict).toBe(
      "rejected",
    );

    // Where the usual price is low, the target still counts.
    expect(at(60, 100).verdict).toBe("rejected");
  });

  it("still says that a description is too loose, at any price", () => {
    const loose = validateSpec({ ...tyres, requiredAttributes: {} });

    expect(decide(STATED, { price: 2000, spec: loose })).toMatchObject({
      verdict: "question",
      reason: { rule: "not-discriminating" },
    });
  });

  it("lists what names no price, or more than one", () => {
    expect(decide(STATED, { price: null })).toMatchObject({
      verdict: "listed",
      doubt: null,
    });
    // Which of them the lowest is for, nobody knows.
    expect(decide(STATED, { facts: { severalPrices: true } })).toEqual({
      verdict: "listed",
      bundleCount: null,
      doubt: null,
    });
    // Unless it is something else altogether.
    expect(decide(`${STATED} Runflat`, { price: null }).verdict).toBe(
      "rejected",
    );
  });
});

describe("an advertisement", () => {
  const ad = (
    title: string,
    price: number | null = 300,
    { facts = {}, ...more }: Parameters<typeof decide>[1] = {},
  ) =>
    decide(title, {
      price,
      facts: { origin: "classifieds", ...facts },
      ...more,
    });

  it("is listed with what it asks, and is never a measurement", () => {
    expect(ad(STATED)).toEqual({
      verdict: "listed",
      bundleCount: 4,
      doubt: null,
    });
  });

  it("carries a doubt along, and nobody is asked about it", () => {
    expect(ad(UNSTATED)).toMatchObject({
      verdict: "listed",
      bundleCount: 4,
      doubt: { rule: "unstated-attribute", attribute: "size" },
    });
    expect(ad("Continental TS870 205/55 R16")).toMatchObject({
      verdict: "listed",
      bundleCount: null,
      doubt: { rule: "unresolved-unit" },
    });
    // That the description is too loose is no doubt about this one.
    const loose = validateSpec({ ...tyres, requiredAttributes: {} });
    expect(ad(STATED, 300, { spec: loose })).toMatchObject({ doubt: null });
  });

  it("is turned away like any other offer", () => {
    expect(ad(`${STATED} Runflat`)).toMatchObject({
      verdict: "rejected",
      reason: { rule: "excluded-term" },
    });
    // The target is 480 €.
    expect(ad(STATED, 40)).toMatchObject({
      verdict: "rejected",
      reason: { rule: "price" },
    });
    const limited = validateSpec({
      ...tyres,
      condition: "any",
      usedMaxPrice: 250,
    });
    const facts = { secondHand: true };
    expect(ad(STATED, 300, { spec: limited, facts })).toMatchObject({
      verdict: "rejected",
      reason: { rule: "used-price" },
    });
    expect(ad(STATED, 240, { spec: limited, facts }).verdict).toBe("listed");
  });
});

describe("the user", () => {
  it("has the last word with a no", () => {
    expect(
      decide(STATED, {
        answer: said("rejected"),
        reading: { fits: "yes", reason: "" },
      }),
    ).toEqual({ verdict: "excluded", scope: "offer" });
    expect(decide(STATED, { modelExcluded: true })).toEqual({
      verdict: "excluded",
      scope: "model",
    });
  });

  it("settles with a yes what was held against the offer", () => {
    expect(decide(UNSTATED, { answer: yesTo(UNSTATED) }).verdict).toBe("match");

    const runflat = `${STATED} Runflat`;
    expect(decide(runflat, { answer: yesTo(runflat) }).verdict).toBe("match");
    expect(
      decide(STATED, {
        answer: said("accepted", ["assistant"]),
        reading: { fits: "no", reason: "Nur die Felge." },
      }).verdict,
    ).toBe("match");
  });

  it("has not settled what is held against it only since", () => {
    const answer = yesTo(UNSTATED);
    const other = validateSpec({
      ...tyres,
      requiredAttributes: { size: "195/65 R15" },
    });

    // Another size is asked for than the one they said yes to.
    expect(decide(UNSTATED, { answer, spec: other })).toMatchObject({
      verdict: "question",
      reason: { required: "195/65 R15" },
    });
    expect(
      decide(UNSTATED, { answer, facts: { secondHand: true } }),
    ).toMatchObject({ verdict: "rejected", reason: { rule: "condition" } });
  });

  it("settled every doubt and no rejection in an answer from before", () => {
    const answer = said("accepted", null);

    expect(decide(UNSTATED, { answer }).verdict).toBe("match");
    expect(decide(`${STATED} Runflat`, { answer }).verdict).toBe("rejected");
  });

  it("supplies the count only where the title has none", () => {
    const single = "Continental TS870 205/55 R16";
    const answer = yesTo(single, 2);

    expect(decide(single, { answer })).toEqual({
      verdict: "match",
      bundleCount: 2,
    });
    expect(decide(STATED, { answer })).toEqual({
      verdict: "match",
      bundleCount: 4,
    });
  });

  it("is still asked for the count when the yes brought none", () => {
    const single = "Continental TS870 205/55 R16";

    expect(decide(single, { answer: yesTo(single) })).toMatchObject({
      verdict: "question",
      reason: { rule: "unresolved-unit" },
    });
  });
});

describe("the assistant", () => {
  it("turns an offer away in its own words", () => {
    expect(
      decide(STATED, { reading: { fits: "no", reason: "Nur die Felge." } }),
    ).toEqual({
      verdict: "rejected",
      reason: { rule: "assistant", verdict: "Nur die Felge." },
    });
  });

  it("asks when it cannot tell either", () => {
    expect(
      decide(STATED, { reading: { fits: "unsure", reason: "Welcher Typ?" } }),
    ).toEqual({
      verdict: "question",
      reason: { rule: "assistant", doubt: "Welcher Typ?" },
    });
  });

  it("does not overrule a rule", () => {
    expect(
      decide(`${STATED} Runflat`, { reading: { fits: "yes", reason: "" } })
        .verdict,
    ).toBe("rejected");
  });

  it("does not supply what the title leaves out", () => {
    // It has read the same title. Whatever size it named would be a guess.
    expect(
      decide(UNSTATED, { reading: { fits: "yes", reason: "" } }),
    ).toMatchObject({
      verdict: "question",
      reason: { rule: "unstated-attribute" },
    });
  });

  it("settles whether a loosely described product is meant", () => {
    const shoes = validateSpec({
      type: "category",
      title: "Laufschuhe Größe 44",
      category: "Laufschuhe",
      requiredAttributes: { Schuhgröße: "44" },
      searchQueries: ["Laufschuhe 44"],
    });
    const title = "Bergo Trail 3 Laufschuh";

    expect(decide(title, { spec: shoes })).toMatchObject({
      verdict: "question",
      reason: { rule: "uncheckable-attribute" },
    });
    expect(
      decide(title, { spec: shoes, reading: { fits: "yes", reason: "" } }),
    ).toEqual({ verdict: "match", bundleCount: 1 });
  });
});
