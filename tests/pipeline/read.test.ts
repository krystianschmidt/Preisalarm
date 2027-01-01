/** Having the assistant read offers that no search has to find again. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { excludeOffer } from "../../src/db/decisions";
import { deleteProduct, updateSpec } from "../../src/db/mutations";
import { selectPriceHistory } from "../../src/db/queries";
import { reviewItems } from "../../src/db/schema";
import type {
  OfferReader,
  ReadRequest,
} from "../../src/lib/assistant/read-offers";
import type { OfferReading } from "../../src/lib/assistant/reading";
import { readProduct } from "../../src/lib/pipeline/read";
import { validateSpec } from "../../src/lib/spec";
import { createTempDatabase, type TempDatabase } from "../db/helpers";
import { aReading, euroOffer, find, onRecord, track } from "../helpers/finds";

const fridge = validateSpec({
  type: "category",
  title: "Kühlschrank 60 cm",
  category: "Kühlschrank",
  priceThreshold: { scope: "total", amount: 400 },
  searchQueries: ["Kühlschrank 60 cm"],
  matchRules: { mustInclude: ["Kühlschrank"] },
});

const MONDAY = new Date("2027-01-04T06:00:00Z");

const norda = euroOffer("Norda KS 60 Kühlschrank", 299);
/** Nothing in its title that a rule would know. */
const magnets = euroOffer("Magnettafel Kühlschrank Norda", 89);
const freezer = euroOffer("Norda Gefriertruhe", 199);

let ctx: TempDatabase;
let productId: number;

beforeEach(() => {
  ctx = createTempDatabase();
  productId = track(ctx.db, fridge);
});
afterEach(() => {
  ctx.cleanup();
});

const prices = () =>
  selectPriceHistory(ctx.db, productId).map(({ price }) => price / 100);

/** Answers from this table and notes what it was asked. */
function readerOf(
  known: Record<string, Partial<OfferReading>>,
  problem: string | null = null,
) {
  const asked: ReadRequest[] = [];
  const read: OfferReader = async (request) => {
    asked.push(request);
    return {
      readings: new Map(
        request.titles.flatMap((title) =>
          known[title] === undefined ? [] : [[title, aReading(known[title])]],
        ),
      ),
      problem,
    };
  };
  return { read, asked };
}

const everything = {
  [norda.rawTitle]: { brand: "Norda", model: "KS 60", tier: "mid" as const },
  [magnets.rawTitle]: { fits: "no" as const, reason: "Nur eine Tafel." },
};

// ---------------------------------------------------------------------------

describe("reading what has been found already", () => {
  it("applies at once, to the offers as well as to the history", async () => {
    find(ctx.db, productId, [norda, magnets], MONDAY);
    expect(prices()).toEqual([299, 89]);

    const { read } = readerOf(everything);
    expect(await readProduct(ctx.db, productId, read)).toEqual({
      problem: null,
      questions: 0,
    });

    expect(onRecord(ctx.db, productId, magnets.rawTitle)).toMatchObject({
      verdict: "rejected",
      rule: "assistant",
      reason: "Nur eine Tafel.",
    });
    expect(onRecord(ctx.db, productId, norda.rawTitle)).toMatchObject({
      verdict: "match",
      modelKey: "NORDAKS60",
    });
    expect(prices()).toEqual([299]);
  });

  it("asks about every title once, and about none that is settled", async () => {
    const elsewhere = {
      ...norda,
      merchant: "Klangwelt",
      url: "https://k.example/1",
    };
    const refused = euroOffer("Alpina Kühlschrank Vitrine", 349);
    find(ctx.db, productId, [norda, elsewhere, freezer, refused], MONDAY);
    excludeOffer(ctx.db, productId, {
      offerId: onRecord(ctx.db, productId, refused.rawTitle).id,
    });

    const { read, asked } = readerOf(everything);
    await readProduct(ctx.db, productId, read);
    await readProduct(ctx.db, productId, read);

    // The freezer lacks a required word, the other one the user has refused.
    expect(asked.map(({ titles }) => titles)).toEqual([[norda.rawTitle]]);
  });

  it("passes on what the user has decided and which models are known", async () => {
    find(
      ctx.db,
      productId,
      [
        [norda, aReading({ brand: "Norda", model: "KS 60" })],
        magnets,
        euroOffer("Alpina Kühlschrank AK 60", 349),
      ],
      MONDAY,
    );
    excludeOffer(ctx.db, productId, {
      offerId: onRecord(ctx.db, productId, magnets.rawTitle).id,
    });

    const { read, asked } = readerOf({});
    await readProduct(ctx.db, productId, read);

    expect(asked[0]).toMatchObject({
      spec: { title: fridge.title },
      examples: [{ title: magnets.rawTitle, fits: false }],
      models: [{ brand: "Norda", model: "KS 60" }],
    });
  });

  it("asks the user where it could not tell", async () => {
    const vague = euroOffer("Kühlschrank Restposten", 149);
    find(ctx.db, productId, [vague], MONDAY);

    const { read } = readerOf({
      [vague.rawTitle]: { fits: "unsure", reason: "Der Titel nennt kein Maß." },
    });

    expect(await readProduct(ctx.db, productId, read)).toMatchObject({
      questions: 1,
    });
    expect(ctx.db.select().from(reviewItems).all()).toMatchObject([
      { reasonRule: "assistant", status: "open" },
    ]);
    expect(prices()).toEqual([]);
  });

  it("keeps what was read when the rest was not", async () => {
    find(ctx.db, productId, [norda, magnets], MONDAY);

    const { read } = readerOf(
      { [magnets.rawTitle]: everything[magnets.rawTitle]! },
      "HTTP 529",
    );

    expect(await readProduct(ctx.db, productId, read)).toMatchObject({
      problem: "HTTP 529",
    });
    expect(onRecord(ctx.db, productId, magnets.rawTitle).verdict).toBe(
      "rejected",
    );
    expect(onRecord(ctx.db, productId, norda.rawTitle)).toMatchObject({
      verdict: "match",
      reading: null,
    });
  });
});

describe("while the assistant is still reading", () => {
  it("can be edited, and then goes by what it says now", async () => {
    find(ctx.db, productId, [norda, magnets], MONDAY);
    const { read } = readerOf(everything);

    await readProduct(ctx.db, productId, async (request) => {
      updateSpec(ctx.db, productId, { notes: "Eine Magnettafel zählt auch." });
      return read(request);
    });

    // Read for a product that was described otherwise. It does not count.
    expect(onRecord(ctx.db, productId, magnets.rawTitle).verdict).toBe("match");
  });

  it("can be deleted", async () => {
    find(ctx.db, productId, [norda], MONDAY);

    expect(
      await readProduct(ctx.db, productId, async () => {
        deleteProduct(ctx.db, productId);
        return { readings: new Map(), problem: null };
      }),
    ).toBeNull();
  });

  it("is not asked at all about a product that is gone", async () => {
    const read = vi.fn<OfferReader>();

    expect(await readProduct(ctx.db, 999, read)).toBeNull();
    expect(read).not.toHaveBeenCalled();
  });
});
