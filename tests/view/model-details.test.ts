import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { storeModelDetails } from "../../src/db/models";
import type { ModelDetails } from "../../src/lib/model-details";
import { readStanding } from "../../src/lib/pipeline/situation";
import { formatPriceWithUnit } from "../../src/lib/price/format";
import { validateSpec } from "../../src/lib/spec";
import {
  loadModelDetails,
  presentDetails,
} from "../../src/lib/view/model-details";
import { createTempDatabase, type TempDatabase } from "../db/helpers";
import { euroOffer, track } from "../helpers/finds";
import { normalizeSpaces } from "../helpers/text";

const fridge = validateSpec({
  type: "category",
  title: "Kühlschrank 60 cm",
  category: "Kühlschrank",
  searchQueries: ["Kühlschrank 60 cm"],
  matchRules: { mustInclude: ["Kühlschrank"] },
});

const nothing: ModelDetails = {
  rating: null,
  reviews: null,
  spread: [],
  opinions: [],
  videos: [],
  reports: [],
  stores: [],
  digest: null,
};

const AT = new Date("2027-01-05T14:20:00");

let ctx: TempDatabase;
let productId: number;

beforeEach(() => {
  ctx = createTempDatabase();
  productId = track(ctx.db, fridge);
});
afterEach(() => {
  ctx.cleanup();
});

const standing = () => readStanding(ctx.db, productId)!;
const present = (details: Partial<ModelDetails>) =>
  presentDetails(standing(), { ...nothing, ...details }, AT, AT);

const opinion = {
  title: "Leise",
  text: "Man hört ihn kaum.",
  stars: 5,
  source: "Klangwelt",
};

// ---------------------------------------------------------------------------

describe("what was found out about a model", () => {
  it("says how it was rated, by how many, and when that was", () => {
    expect(
      present({
        rating: 4.55,
        reviews: 200,
        spread: [
          { stars: 1, count: 20 },
          { stars: 5, count: 150 },
          { stars: 4, count: 30 },
        ],
      }),
    ).toMatchObject({
      asOf: "heute 14:20",
      stars: "4,6 Sterne aus 200 Bewertungen",
      spread: [
        { stars: 5, share: 75 },
        { stars: 4, share: 15 },
        { stars: 1, share: 10 },
      ],
    });
  });

  it("leaves out what nobody said, rather than showing a zero", () => {
    expect(present({})).toMatchObject({
      stars: null,
      spread: [],
      digest: null,
      opinions: [],
      stores: [],
    });
    expect(present({ rating: 4 }).stars).toBe("4,0 Sterne");
  });

  it("puts the verdict into words", () => {
    const digest = { summary: "Leise.", pros: ["leise"], cons: [] };

    expect(present({ digest: { ...digest, verdict: "mixed" } }).digest).toEqual(
      {
        ...digest,
        verdict: { text: "Gemischt", tone: "neutral" },
      },
    );
    // The material said nothing about that. So there is no verdict.
    expect(
      present({ digest: { ...digest, verdict: null } }).digest?.verdict,
    ).toBeNull();
  });

  it("shows a few opinions, the long ones cut off", () => {
    const { opinions } = present({
      opinions: [
        opinion,
        { ...opinion, stars: 1, source: null },
        { ...opinion, stars: null, text: "Sehr leise. ".repeat(80) },
        opinion,
        { ...opinion, title: "Der fünfte" },
      ],
    });

    expect(opinions.map(({ by }) => by)).toEqual([
      "5,0 Sterne · Klangwelt",
      "1,0 Stern",
      "Klangwelt",
      "5,0 Sterne · Klangwelt",
    ]);
    expect(opinions[0]?.text).toBe(opinion.text);
    expect(opinions[2]?.text).toMatch(/^Sehr leise\. .* …$/);
    expect(opinions[2]?.text.length).toBeLessThan(410);
  });

  it("shows a few videos, of those that say how good it is", () => {
    const video = (title: string) => ({
      title,
      url: `https://videos.example/${title.length}`,
      by: null,
    });
    const { videos } = present({
      videos: [
        video("Norda KS 60 auspacken"),
        ...["Test", "Review", "im Vergleich", "Check", "Erfahrungen"].map(
          (word) => video(`Norda KS 60 ${word}`),
        ),
      ],
    });

    expect(videos.map(({ title }) => title)).toEqual([
      "Norda KS 60 Test",
      "Norda KS 60 Review",
      "Norda KS 60 im Vergleich",
      "Norda KS 60 Check",
    ]);
  });

  it("lists the shops, the cheapest first and shipping included", () => {
    const { stores } = present({
      stores: [
        euroOffer("Norda KS 60", 300, { merchant: "Klangwelt", shipping: 0 }),
        euroOffer("Norda KS 60", null, { merchant: "Ohne Preis" }),
        euroOffer("Norda KS 60", 290, {
          merchant: "Technikhaus",
          shipping: 29.9,
        }),
        euroOffer("Norda KS 60", 295, { merchant: "Laden" }),
      ],
    });

    expect(
      stores.map(({ merchant, price, shipping }) => [
        merchant,
        price && normalizeSpaces(formatPriceWithUnit(price)),
        normalizeSpaces(shipping),
      ]),
    ).toEqual([
      ["Laden", "295,00 €", "Versand nicht genannt"],
      ["Klangwelt", "300,00 €", "Versand kostenlos"],
      ["Technikhaus", "319,90 €", "inkl. 29,90 € Versand"],
      ["Ohne Preis", null, "Versand nicht genannt"],
    ]);
  });
});

describe("the models on the page", () => {
  it("have an entry each, empty until somebody has asked", () => {
    storeModelDetails(
      ctx.db,
      productId,
      { key: "KS60", name: "Norda KS 60" },
      { ...nothing, rating: 4.4 },
      AT,
    );

    const details = loadModelDetails(ctx.db, standing(), ["KS60", "KS70"], AT);

    expect(details.get("KS60")?.found?.stars).toBe("4,4 Sterne");
    expect(details.get("KS70")).toMatchObject({
      found: null,
      request: { state: "idle", answer: null },
    });
  });
});
