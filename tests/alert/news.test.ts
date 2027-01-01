/** „Bei jedem neuen Angebot“: what counts as new, and until when. */
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { setAlertWishes } from "../../src/db/mutations";
import { alerts, products } from "../../src/db/schema";
import { runPipelineForProduct } from "../../src/lib/pipeline/run";
import type { RawOffer } from "../../src/lib/search/offer";
import { validateSpec } from "../../src/lib/spec";
import { createTempDatabase, type TempDatabase } from "../db/helpers";
import { euroOffer, track } from "../helpers/finds";
import { sourcesWith } from "../helpers/sources";

const headphones = validateSpec({
  type: "concrete",
  title: "Sony WH-1000XM5",
  category: "Kopfhörer",
  condition: "any",
  searchQueries: ["Sony WH-1000XM5"],
  sources: { classifieds: true },
  matchRules: { mustInclude: ["WH-1000XM5"] },
});

let ctx: TempDatabase;
let productId: number;
/** The text of every message that got out. */
let sent: string[];
let reachable: boolean;

beforeEach(() => {
  ctx = createTempDatabase();
  productId = track(ctx.db, headphones);
  sent = [];
  reachable = true;
});
afterEach(() => {
  ctx.cleanup();
});

const wantEverything = () =>
  setAlertWishes(ctx.db, productId, { alertMode: "every-new" });

/** One search of Google Shopping and one of Kleinanzeigen. */
async function search(shopping: RawOffer[], ads: RawOffer[] = []) {
  // Runs are told apart by the second they began in.
  ctx.sqlite.exec(
    `UPDATE offers SET first_seen = first_seen - 86400, last_seen = last_seen - 86400;
     UPDATE price_points SET timestamp = timestamp - 86400;`,
  );
  const product = ctx.db
    .select()
    .from(products)
    .where(eq(products.id, productId))
    .get()!;
  return runPipelineForProduct(ctx.db, product, {
    sources: sourcesWith({
      shopping: () => Promise.resolve(shopping),
      classifieds: () => Promise.resolve(ads),
    }),
    env: { NTFY_TOPIC: "test", NTFY_SERVER: "https://ntfy.test" },
    fetch: (async (_url: string, init: RequestInit) => {
      if (!reachable) throw new Error("connect ECONNREFUSED");
      const { message } = JSON.parse(String(init.body)) as { message: string };
      sent.push(message);
      return new Response("{}");
    }) as unknown as typeof fetch,
  });
}

const target = (amount: number) =>
  ctx.db
    .update(products)
    .set({
      specJson: JSON.stringify({
        ...headphones,
        priceThreshold: { scope: "total", amount, currency: "EUR" },
      }),
    })
    .where(eq(products.id, productId))
    .run();

const TITLE = "Sony WH-1000XM5 Kopfhörer";
const tonWerk = euroOffer(TITLE, 299, { merchant: "TonWerk" });
const klangHaus = euroOffer(TITLE, 289, { merchant: "KlangHaus" });
const adFrom = (place: string, price: number | null) =>
  euroOffer(`${TITLE} OVP ${place}`, price, {
    origin: "classifieds",
    merchant: "Kleinanzeigen",
    place,
  });
const ad = adFrom("Köln", null);

describe("every new offer", () => {
  it("is told once, and the ones already told are not", async () => {
    wantEverything();
    await search([tonWerk]);
    await search([tonWerk]);
    await search([tonWerk, klangHaus]);

    expect(sent).toHaveLength(2);
    expect(sent[0]).toContain("TonWerk");
    expect(sent[1]).toContain("KlangHaus");
    expect(sent[1]).not.toContain("TonWerk");
  });

  it("is told from the day on which somebody asks for it", async () => {
    await search([tonWerk]);
    wantEverything();
    await search([tonWerk, klangHaus]);

    expect(sent).toHaveLength(1);
    expect(sent[0]).not.toContain("TonWerk");
  });

  it("is an advertisement as well, which names no price", async () => {
    wantEverything();
    await search([], [ad]);

    expect(sent).toEqual([expect.stringContaining("Anzeige ohne Preis")]);
    // There is no measurement the record could refer to.
    expect(ctx.db.select().from(alerts).get()).toMatchObject({
      kind: "new-offers",
      pricePointId: null,
      comparisonValue: null,
      message: sent[0],
    });
  });

  it("does not come back when a search leaves it out for a day", async () => {
    wantEverything();
    await search([tonWerk, klangHaus]);
    await search([tonWerk]);
    await search([tonWerk, klangHaus]);

    expect(sent).toHaveLength(1);
  });

  it("is still owed after a message that did not get out", async () => {
    wantEverything();
    reachable = false;
    const { failures } = await search([tonWerk]);
    expect(failures).toHaveLength(1);

    reachable = true;
    await search([tonWerk]);
    expect(sent).toHaveLength(1);
  });

  it("is not owed any more once it has gone", async () => {
    wantEverything();
    reachable = false;
    await search([tonWerk, klangHaus]);

    reachable = true;
    await search([klangHaus]);
    expect(sent).toHaveLength(1);
    expect(sent[0]).not.toContain("TonWerk");
  });
});

describe("a price far below the others", () => {
  const at = (price: number, merchant: string) =>
    euroOffer(TITLE, price, { merchant });
  const usual = [279, 285, 290, 295, 299].map((price, index) =>
    at(price, `Shop ${index}`),
  );

  it("is said to be one, and not believed where it is absurd", async () => {
    wantEverything();
    await search(usual);
    await search([...usual, at(129, "TonWerk"), at(40, "Restekiste")]);

    expect(sent).toHaveLength(2);
    expect(sent[1]).toMatch(/^129,00\s€ bei TonWerk, auffallend günstig$/);
  });

  it("comes with what is usual where it reaches the target", async () => {
    target(200);
    await search(usual);
    await search([...usual, at(129, "TonWerk")]);

    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatch(
      /^Auffallend günstig, üblich sind etwa 288,00\s€\. Sieh genau hin\.$/m,
    );
  });
});

describe("an advertisement with a price", () => {
  it("is news within the target, and once it has come down to it", async () => {
    target(250);
    wantEverything();
    await search([], [adFrom("Köln", 320), adFrom("Ulm", 240)]);
    await search([], [adFrom("Köln", 240), adFrom("Ulm", 240)]);

    expect(sent).toHaveLength(2);
    expect(sent[0]).toMatch(/^240,00\s€, Anzeige aus Ulm: [^\n]+$/);
    expect(sent[1]).toMatch(/^240,00\s€, Anzeige aus Köln: [^\n]+$/);
  });

  it("is told once to somebody who only waits for the target", async () => {
    target(250);
    const ads = [adFrom("Köln", 320), adFrom("Ulm", 240), adFrom("Bonn", null)];
    await search([tonWerk], ads);
    await search([tonWerk], ads);

    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatch(/^240,00\s€, Anzeige aus Ulm: [^\n]+$/);
  });

  it("is not worth a message to them while a shop is as cheap", async () => {
    target(250);
    const cheap = { ...tonWerk, price: 249 };
    await search([cheap]);
    await search([cheap], [adFrom("Ulm", 240)]);
    expect(sent).toHaveLength(1);

    // It is still there when the shop has become dearer.
    await search([tonWerk], [adFrom("Ulm", 240)]);
    expect(sent).toHaveLength(2);
    expect(sent[1]).toContain("Anzeige aus Ulm");
  });

  it("is not told them where nobody knows whether it is the right one", async () => {
    const tyres = validateSpec({
      type: "category",
      title: "Winterreifen 205/55 R16",
      category: "Winterreifen",
      condition: "any",
      requiredAttributes: { size: "205/55 R16" },
      quantity: 4,
      priceThreshold: { scope: "total", amount: 250 },
      searchQueries: ["Winterreifen 205/55 R16"],
      sources: { classifieds: true },
    });
    productId = track(ctx.db, tyres);
    const offered = (title: string) =>
      euroOffer(title, 200, {
        origin: "classifieds",
        merchant: "Kleinanzeigen",
      });
    await search([], [offered("4 Winterreifen"), offered("Winterreifen R16")]);
    expect(sent).toEqual([]);

    await search([], [offered("4 Winterreifen 205/55 R16")]);
    expect(sent).toHaveLength(1);
  });
});

describe("with a target", () => {
  it("only what is within it is news, and so is a price that falls to it", async () => {
    target(250);
    wantEverything();
    await search([tonWerk, klangHaus]);
    expect(sent).toHaveLength(0);

    await search([tonWerk, { ...klangHaus, price: 239 }]);
    await search([
      { ...tonWerk, price: 245 },
      { ...klangHaus, price: 239 },
    ]);

    expect(sent).toHaveLength(2);
    expect(sent[0]).toContain("KlangHaus");
    expect(sent[1]).toContain("TonWerk");
    expect(sent[1]).not.toContain("KlangHaus");
  });
});
