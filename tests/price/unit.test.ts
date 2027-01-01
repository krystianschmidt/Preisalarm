import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  MAX_PLAUSIBLE_BUNDLE_COUNT,
  comparisonValue,
  detectExplicitMarkers,
  detectSetVocabulary,
  resolveOfferForSpec,
  resolveUnit,
  type ResolvedUnit,
  type UnitResolution,
} from "../../src/lib/price/unit";
import { aPage } from "../helpers/finds";

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const CORPUS_DIR = join(PROJECT_ROOT, "fixtures", "titles");

function loadCorpus<T>(filename: string): T[] {
  return JSON.parse(readFileSync(join(CORPUS_DIR, filename), "utf8")) as T[];
}

/** Narrows to the resolved branch, failing the test if it is unknown. */
function expectResolved(result: UnitResolution): ResolvedUnit {
  if (result.verdict !== "resolved") {
    throw new Error(
      `Expected a resolved verdict, got unknown (${result.reason}).`,
    );
  }
  return result;
}

// ---------------------------------------------------------------------------
// Curated corpus
// ---------------------------------------------------------------------------

interface BundleCase {
  title: string;
  desiredQuantity: number;
  expect: {
    verdict: "resolved" | "unknown";
    bundleCount?: number;
    confidence?: string;
    reason?: string;
  };
  note: string;
}

interface NegativeCase {
  title: string;
  note: string;
}

describe("curated title corpus", () => {
  const cases = loadCorpus<BundleCase>("bundle-markers.json");

  it.each(cases)("$title → $expect.verdict ($note)", (testCase) => {
    const result = resolveUnit({
      price: 400,
      title: testCase.title,
      desiredQuantity: testCase.desiredQuantity,
    });

    expect(result.verdict).toBe(testCase.expect.verdict);

    if (result.verdict === "resolved") {
      expect(result.bundleCount).toBe(testCase.expect.bundleCount);
      expect(result.confidence).toBe(testCase.expect.confidence);
    } else {
      expect(result.reason).toBe(testCase.expect.reason);
    }
  });
});

describe("technical numbers are never bundle markers", () => {
  const cases = loadCorpus<NegativeCase>("negative-markers.json");

  it.each(cases)("$title ($note)", (testCase) => {
    expect(detectExplicitMarkers(testCase.title)).toEqual([]);
  });

  it("bolt patterns and rim sizes yield no markers at all", () => {
    expect(detectExplicitMarkers("5x112")).toEqual([]);
    expect(detectExplicitMarkers("4x100")).toEqual([]);
    expect(detectExplicitMarkers("7x16")).toEqual([]);
    expect(detectExplicitMarkers("6.5x16")).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Marker forms (spec: bundle count detection)
// ---------------------------------------------------------------------------

describe("bundle marker detection", () => {
  it("reads a leading multiplier", () => {
    const result = expectResolved(
      resolveUnit({
        price: 498,
        title: "4x Continental TS860 205/55 R16 91H",
        desiredQuantity: 4,
      }),
    );
    expect(result.bundleCount).toBe(4);
  });

  it("reads an explicit piece count", () => {
    const result = expectResolved(
      resolveUnit({
        price: 512,
        title: "Continental TS860 205/55 R16 (4 Stück)",
        desiredQuantity: 4,
      }),
    );
    expect(result.bundleCount).toBe(4);
  });

  it("reads set vocabulary as the desired quantity", () => {
    const result = expectResolved(
      resolveUnit({
        price: 505,
        title: "Continental TS860 205/55 R16 Satz",
        desiredQuantity: 4,
      }),
    );
    expect(result.bundleCount).toBe(4);
    expect(result.evidence.kind).toBe("set-vocabulary");
  });

  it("is case-insensitive", () => {
    const upper = expectResolved(
      resolveUnit({
        price: 498,
        title: "4X CONTINENTAL TS860 205/55 R16",
        desiredQuantity: 4,
      }),
    );
    expect(upper.bundleCount).toBe(4);
  });

  it("returns unknown when markers conflict", () => {
    const result = resolveUnit({
      price: 400,
      title: "2x Continental TS860 - 4 Stück",
      desiredQuantity: 4,
    });
    expect(result).toMatchObject({
      verdict: "unknown",
      reason: "conflicting-markers",
    });
    if (result.verdict === "unknown") {
      expect(result.evidence.length).toBeGreaterThan(1);
    }
  });

  it("returns unknown above the plausibility ceiling", () => {
    const result = resolveUnit({
      price: 400,
      title: `${MAX_PLAUSIBLE_BUNDLE_COUNT + 1}x Continental TS860`,
      desiredQuantity: 4,
    });
    expect(result).toMatchObject({
      verdict: "unknown",
      reason: "implausible-count",
    });
  });

  it("needs no such ceiling for somebody who wants one", () => {
    const result = expectResolved(
      resolveUnit({
        price: 8265.44,
        title: "25x Kopfhörer mit Logo bedrucken",
        desiredQuantity: 1,
      }),
    );
    expect(result.bundleCount).toBe(25);
    // The pack has to be bought as a whole.
    expect(comparisonValue(result, "total")).toBe(8265.44);
    expect(comparisonValue(result, "per_unit")).toBe(8265.44);
  });

  it("prefers an explicit number over neighbouring set vocabulary", () => {
    const result = expectResolved(
      resolveUnit({
        price: 480,
        title: "Michelin Alpin 6 205/55 R16 2er Satz",
        desiredQuantity: 4,
      }),
    );
    expect(result.bundleCount).toBe(2);
    expect(result.confidence).toBe("explicit");
  });
});

// ---------------------------------------------------------------------------
// Numbers that describe the goods
// ---------------------------------------------------------------------------

describe("a number that describes the goods divides no price", () => {
  // Each of these used to turn 400 € into a fraction of it — below nearly any
  // target, and announced as a hit.
  it.each([
    "Insta360 X4 Actionkamera",
    "Fußmatten für BMW X5",
    "Fußmatten BMW 3er E90",
    "Herrenhemd 3XL blau",
    "Kamera mit 10x Zoom",
    "Monitor 27 Zoll 2x HDMI",
    "Alufelge 7 x 16 Lochkreis 5 x 112",
    "Pavillon 3 x 3 m",
    "Kingston 16GB (2 x 8 GB) DDR5",
  ])("„%s“ is one item when one is wanted", (title) => {
    const result = expectResolved(
      resolveUnit({ price: 400, title, desiredQuantity: 1 }),
    );
    expect(result.bundleCount).toBe(1);
    expect(result.perUnitPrice).toBe(400);
  });

  it("does not contradict the count beside it", () => {
    const result = expectResolved(
      resolveUnit({
        price: 640,
        title: "4x Winterreifen für BMW 3er 225/45 R17",
        desiredQuantity: 4,
      }),
    );
    expect(result.bundleCount).toBe(4);
  });

  it("leaves the question open when several are wanted", () => {
    for (const title of [
      "Winterreifen BMW X4 245/50 R19",
      "Winterreifen BMW 4er 225/45 R18",
    ]) {
      expect(
        resolveUnit({ price: 150, title, desiredQuantity: 4 }),
        title,
      ).toMatchObject({ verdict: "unknown", reason: "absent-marker" });
    }
  });
});

describe("where a listing states its quantity", () => {
  it.each([
    ["4x 205/55 R16 91H Continental TS870", 4],
    ["4x205/55R16 Continental TS870", 4],
    ["Continental TS870 4 x 205 55 R16", 4],
    ["2 x Sony WH-1000XM5", 2],
    ["Osram LED E27 6er-Pack", 6],
    ["Osram LED E27 6er Set", 6],
    ["(2x) Baratza Encore", 2],
    // Titles from the real answers in `fixtures/serp-*.json`.
    ["2-er Satz Continental WinterContact TS-870 205/55 R16 91T", 2],
    ["4 Winterreifen Continental Wintercontact Ts 870 205/55 R16 91t Evc", 4],
    ["2 Winterreifen Continental WinterContact TS830 P MO 205/55 R16", 2],
    ["Sony WH-1000XM5 Doppelpack Blau Kopfhörer - Over-Ear", 2],
  ])("„%s“ is a count of %i, whatever is wanted", (title, count) => {
    for (const desiredQuantity of [1, 4]) {
      const result = expectResolved(
        resolveUnit({ price: 400, title, desiredQuantity }),
      );
      expect(result.bundleCount).toBe(count);
      expect(result.confidence).toBe("explicit");
    }
  });

  it("takes a multiplier elsewhere only for the count that is wanted", () => {
    const title = "Winterreifen 4x Continental TS870 91H";

    expect(
      expectResolved(resolveUnit({ price: 400, title, desiredQuantity: 4 }))
        .bundleCount,
    ).toBe(4);
    expect(
      resolveUnit({ price: 400, title, desiredQuantity: 2 }),
    ).toMatchObject({ verdict: "unknown", reason: "absent-marker" });
  });

  it("reads the model in front of tyres as a car, not as a count", () => {
    expect(
      resolveUnit({
        price: 98,
        title: "VW Golf 4 Winterreifen 195/65 R15",
        desiredQuantity: 4,
      }),
    ).toMatchObject({ verdict: "unknown", reason: "absent-marker" });

    // Dividing by five would report 160 € for a wheel that costs 200 €.
    const wheels = expectResolved(
      resolveUnit({
        price: 800,
        title: "BMW 5er Radsatz 225/55 R17 Winterreifen",
        desiredQuantity: 4,
      }),
    );
    expect(wheels.bundleCount).toBe(4);
    expect(wheels.confidence).toBe("inferred");
  });
});

// ---------------------------------------------------------------------------
// Absent marker (spec: bundling plausibility)
// ---------------------------------------------------------------------------

describe("absent marker resolves by bundling plausibility", () => {
  it("resolves to one item for a single-quantity specification", () => {
    const result = expectResolved(
      resolveUnit({
        price: 268.99,
        title: "Sony WH-1000XM5 Kopfhörer schwarz",
        desiredQuantity: 1,
      }),
    );
    expect(result.bundleCount).toBe(1);
    expect(result.evidence.kind).toBe("bundling-implausible");
  });

  it("returns unknown for a multi-quantity specification", () => {
    const result = resolveUnit({
      price: 124,
      title: "Continental TS860 205/55 R16 91H",
      desiredQuantity: 4,
    });
    expect(result).toMatchObject({
      verdict: "unknown",
      reason: "absent-marker",
    });
  });
});

// ---------------------------------------------------------------------------
// Verdict shape
// ---------------------------------------------------------------------------

describe("verdict shape", () => {
  it("unknown carries no count or price fields", () => {
    const result = resolveUnit({
      price: 124,
      title: "Continental TS860 205/55 R16",
      desiredQuantity: 4,
    });
    expect(result.verdict).toBe("unknown");
    expect(result).not.toHaveProperty("bundleCount");
    expect(result).not.toHaveProperty("perUnitPrice");
  });

  it("resolved carries a positive integer count", () => {
    const result = expectResolved(
      resolveUnit({ price: 498, title: "4x Reifen", desiredQuantity: 4 }),
    );
    expect(Number.isInteger(result.bundleCount)).toBe(true);
    expect(result.bundleCount).toBeGreaterThan(0);
  });

  it("returns unknown for an offer without a price", () => {
    const result = resolveUnit({
      price: null,
      title: "4x Continental TS860 205/55 R16",
      desiredQuantity: 4,
    });
    expect(result).toMatchObject({
      verdict: "unknown",
      reason: "missing-price",
    });
  });
});

// ---------------------------------------------------------------------------
// Evidence and confidence
// ---------------------------------------------------------------------------

describe("evidence and confidence", () => {
  it("records the matched marker text for an explicit marker", () => {
    const result = expectResolved(
      resolveUnit({
        price: 498,
        title: "4x Continental TS860 205/55 R16",
        desiredQuantity: 4,
      }),
    );
    expect(result.evidence).toMatchObject({ kind: "multiplier", marker: "4x" });
    expect(result.confidence).toBe("explicit");
  });

  it("tells set-vocabulary inference from an explicit marker", () => {
    const inferred = expectResolved(
      resolveUnit({
        price: 505,
        title: "Continental TS860 Satz",
        desiredQuantity: 4,
      }),
    );
    const explicit = expectResolved(
      resolveUnit({
        price: 498,
        title: "4x Continental TS860",
        desiredQuantity: 4,
      }),
    );

    expect(inferred.confidence).toBe("inferred");
    expect(explicit.confidence).toBe("explicit");
  });

  it("records a reason on every unknown", () => {
    const conflicting = resolveUnit({
      price: 400,
      title: "2x Reifen 4 Stück",
      desiredQuantity: 4,
    });
    const absent = resolveUnit({
      price: 400,
      title: "Continental TS860",
      desiredQuantity: 4,
    });

    expect(conflicting).toMatchObject({ reason: "conflicting-markers" });
    expect(absent).toMatchObject({ reason: "absent-marker" });
  });

  it("detects set vocabulary independently", () => {
    expect(detectSetVocabulary("Continental TS860 Satz")).toBe("Satz");
    expect(detectSetVocabulary("Continental TS860 91H")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Normalization
// ---------------------------------------------------------------------------

describe("per-unit normalization", () => {
  it("divides a bundle price by the bundle count", () => {
    const result = expectResolved(
      resolveUnit({
        price: 498,
        title: "4x Continental TS860",
        desiredQuantity: 4,
      }),
    );
    expect(result.perUnitPrice).toBe(124.5);
  });

  it("leaves a single-item price untouched", () => {
    const result = expectResolved(
      resolveUnit({
        price: 268.99,
        title: "Sony WH-1000XM5",
        desiredQuantity: 1,
      }),
    );
    expect(result.perUnitPrice).toBe(268.99);
  });

  it("does not round", () => {
    const result = expectResolved(
      resolveUnit({ price: 100, title: "3x Reifen", desiredQuantity: 3 }),
    );
    expect(result.perUnitPrice).toBeCloseTo(33.333333, 6);
    expect(result.perUnitPrice).not.toBe(33.33);
  });
});

// ---------------------------------------------------------------------------
// Threshold comparison (spec scenarios verbatim)
// ---------------------------------------------------------------------------

describe("threshold comparison basis", () => {
  it("total scope against a matching bundle: 498 € for 4 → 498 €", () => {
    const result = expectResolved(
      resolveUnit({
        price: 498,
        title: "4x Continental TS860",
        desiredQuantity: 4,
      }),
    );
    expect(comparisonValue(result, "total")).toBe(498);
  });

  it("total scope against a single-item offer: 118 € each → 472 € for four", () => {
    const result = expectResolved(
      resolveUnit({
        price: 118,
        title: "Continental TS860 1 Stück",
        desiredQuantity: 4,
      }),
    );
    expect(comparisonValue(result, "total")).toBe(472);
  });

  it("total scope against a mismatched bundle: 240 € for 2 → 480 € for four", () => {
    const result = expectResolved(
      resolveUnit({
        price: 240,
        title: "2x Continental TS860",
        desiredQuantity: 4,
      }),
    );
    expect(result.quantityMismatch).toBe(true);
    expect(comparisonValue(result, "total")).toBe(480);
  });

  it("per-unit scope: 498 € for 4 → 124,50 €", () => {
    const result = expectResolved(
      resolveUnit({
        price: 498,
        title: "4x Continental TS860",
        desiredQuantity: 4,
      }),
    );
    expect(comparisonValue(result, "per_unit")).toBe(124.5);
  });

  it("total scope never uses the raw offer price for a smaller bundle", () => {
    // The tempting shortcut — comparing 240 € directly against 480 € — would
    // call this a bargain when four tyres actually cost exactly the threshold.
    const result = expectResolved(
      resolveUnit({ price: 240, title: "2x Reifen", desiredQuantity: 4 }),
    );
    expect(comparisonValue(result, "total")).not.toBe(240);
  });

  it.each([
    // [price, title, wanted, scope, what it costs]
    [372, "4x Continental TS870", 2, "total", 372],
    [372, "4x Continental TS870", 2, "per_unit", 93],
    [492, "Sony WH-1000XM5 Doppelpack", 1, "total", 492],
    [492, "Sony WH-1000XM5 Doppelpack", 1, "per_unit", 492],
    [90, "3x Leuchtmittel E27", 4, "total", 180],
  ] as const)(
    "%i € for „%s“ with %i wanted, %s → %i €",
    (price, title, desiredQuantity, scope, cost) => {
      // Half a set is not for sale. Its share of the price was announced all
      // the same: 186 € for two tyres that cost 372 €.
      const result = expectResolved(
        resolveUnit({ price, title, desiredQuantity }),
      );
      expect(comparisonValue(result, scope)).toBe(cost);
    },
  );
});

describe("quantity mismatch reporting", () => {
  it("flags a bundle smaller than the desired quantity", () => {
    const result = expectResolved(
      resolveUnit({ price: 240, title: "2x Reifen", desiredQuantity: 4 }),
    );
    expect(result.quantityMismatch).toBe(true);
    expect(result.bundleCount).toBe(2);
    expect(result.desiredQuantity).toBe(4);
  });

  it("records no mismatch when the bundle matches", () => {
    const result = expectResolved(
      resolveUnit({ price: 498, title: "4x Reifen", desiredQuantity: 4 }),
    );
    expect(result.quantityMismatch).toBe(false);
  });
});

describe("an offer the shop words otherwise than the search did", () => {
  const TYRE = "Norda WinterGrip 205/55 R16";
  const countOf = (rawTitle: string, title: string) => {
    const resolution = resolveOfferForSpec(
      { quantity: 4 },
      { rawTitle, price: 480, page: aPage({ title }) },
    );
    return resolution.verdict === "resolved" ? resolution.bundleCount : null;
  };

  it("covers as many pieces as the one says that names a number", () => {
    expect(countOf(TYRE, `4x ${TYRE}`)).toBe(4);
    expect(countOf(`4x ${TYRE}`, TYRE)).toBe(4);
  });

  it("covers what the shop itself says where both name one", () => {
    expect(countOf(`4x ${TYRE}`, `2x ${TYRE}`)).toBe(2);
  });

  it("stays open where neither says it", () => {
    expect(countOf(TYRE, `${TYRE} 91H`)).toBeNull();
  });
});
