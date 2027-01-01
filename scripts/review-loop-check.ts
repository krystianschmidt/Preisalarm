/**
 * Proves the review loop closes, against the real database file.
 *
 * Two claims, and they are opposite sides of one rule:
 *
 *  1. **An answer stops the question returning.** Without it the queue refills
 *     faster the more diligently it is worked through.
 *  2. **The answer does not outrank the specification.** It settles what was
 *     held against the offer when it was given. Once an edit rules the offer
 *     out, it has to stop counting although it was confirmed — and has to
 *     count again when the edit is taken back.
 *
 * Each is a claim about pipeline runs with a mutation in between, which no
 * single unit test observes end to end against real storage. They belong side
 * by side because the second is exactly the property the first would break if
 * taken one step too far.
 *
 * **This modifies the seed product's specification.** Run `pnpm db:seed` after.
 *
 * What the searches bring is injected, so this spends **no SerpApi quota** and
 * needs no key. Everything after them is the production path: deciding, asking,
 * the mutation the screen calls, and what the next run makes of it.
 *
 * Usage: pnpm review:check   (run pnpm db:seed first)
 */
import { setTimeout as sleep } from "node:timers/promises";

import { eq } from "drizzle-orm";

import { confirmReviewItem } from "@/db/decisions";
import { closeDb, getDb } from "@/db/index";
import { updateSpec } from "@/db/mutations";
import { selectPriceHistory } from "@/db/queries";
import { products, reviewItems, type ProductRow } from "@/db/schema";
import { runPipelineForProduct, type RunSummary } from "@/lib/pipeline/run";
import { anOffer } from "@/lib/search/offer";
import type { Sources } from "@/lib/search/sources";
import { parseSpec } from "@/lib/spec";

const PRODUCT_TITLE = "Winterreifen 205/55 R16";
const MARKER = "review-loop-check";

/** Ambiguous on purpose: no bundle marker on a product that wants four. */
const OFFER = anOffer({
  rawTitle: "Continental WinterContact TS860 205/55 R16 91H",
  price: 131.5,
  currency: "EUR",
  merchant: "LoopCheck",
  url: `https://example.test/${MARKER}/ts860`,
});

const sources: Sources = {
  shopping: async () => [OFFER],
  ebay: async () => [],
  classifieds: async () => [],
  productPage: async () => null,
  ebayItem: async () => null,
  reports: async () => [],
};

const deps = {
  sources,
  env: {},
  // Alerting must never reach the network from a check script.
  fetch: (async () => {
    throw new Error("kein Versand in diesem Skript");
  }) as unknown as typeof fetch,
};

async function main(): Promise<void> {
  const db = getDb();

  const product = db
    .select()
    .from(products)
    .where(eq(products.title, PRODUCT_TITLE))
    .get();

  if (product === undefined) {
    console.error(`Produkt „${PRODUCT_TITLE}“ fehlt. Erst: pnpm db:seed`);
    process.exit(1);
  }

  const current = (): ProductRow =>
    db.select().from(products).where(eq(products.id, product.id)).get()!;

  /** Measurements of the offer that count at the moment. */
  const counting = () =>
    selectPriceHistory(db, product.id).filter((point) =>
      point.url?.includes(MARKER),
    ).length;

  async function run(name: string): Promise<RunSummary> {
    // A run is told from the next by its second.
    await sleep(1100);
    const summary = await runPipelineForProduct(db, current(), deps);
    console.log(
      `${name}: ${summary.reviewItemsCreated} Frage(n), ${summary.pricePointsCreated} neue Messung(en), ${counting()} zählen`,
    );
    return summary;
  }

  await run("Lauf 1 ");

  const asked = db
    .select()
    .from(reviewItems)
    .where(eq(reviewItems.productId, product.id))
    .all()
    .find((row) => row.status === "open" && row.candidateJson.includes(MARKER));

  if (asked === undefined) {
    console.error("Die erwartete Frage wurde nicht gestellt.");
    closeDb();
    process.exit(1);
  }

  // The unit was unresolvable, so the answer has to supply it — exactly what
  // the screen asks for.
  const answer = confirmReviewItem(db, asked.id, { bundleCount: 1 });
  console.log(
    `Antwort: ${answer.ok ? "angenommen, 1 Stück" : `FEHLER — ${answer.message}`}`,
  );
  const answered = counting();

  const second = await run("Lauf 2 ");
  const measured = counting();

  /** Requires a word no offer has, or takes that back. */
  function require(mustInclude: string[]): void {
    const edited = updateSpec(db, product!.id, {
      matchRules: { ...parseSpec(current().specJson).matchRules, mustInclude },
    });
    console.log(
      `Regel  : ${edited.ok ? `Pflichtbegriffe [${mustInclude.join(", ")}]` : `FEHLER — ${edited.message}`}, ${counting()} zählen`,
    );
  }

  require(["gibt-es-nicht"]);
  const third = await run("Lauf 3 ");
  const ruledOut = counting();

  require([]);
  const restored = counting();

  const checks: [boolean, string][] = [
    [answered === 1, "Mit der Antwort zählt der Preis, ohne neuen Lauf."],
    [
      second.reviewItemsCreated === 0,
      "Die beantwortete Frage kommt nicht zurück.",
    ],
    [
      second.pricePointsCreated === 1 && measured === 2,
      "Das bestätigte Angebot wird pro Lauf genau einmal gemessen.",
    ],
    [
      third.pricePointsCreated === 0 && ruledOut === 0,
      "Eine neue Regel gilt auch für das bestätigte Angebot und seinen Verlauf.",
    ],
    [
      // The third run found it as well. With the rule gone, that counts too.
      restored === 3,
      "Ohne die Regel ist der ganze Verlauf wieder da.",
    ],
  ];

  console.log("");
  for (const [passed, description] of checks) {
    console.log(`${passed ? "OK    " : "FEHLER"}  ${description}`);
  }

  // The tyre specification has three queries and the injected search returns
  // the offer for each of them, so this number is the proof that repeats are
  // recognised rather than recorded.
  console.log("");
  console.log(
    `Doppelt gesehen und übersprungen: ${second.duplicatesSkipped} (bei ${second.searchesUsed} Anfragen)`,
  );
  console.log(
    "Hinweis: Das Skript verändert die Spezifikation des Seed-Produkts. Danach: pnpm db:seed",
  );

  closeDb();
  process.exit(checks.every(([passed]) => passed) ? 0 : 1);
}

void main();
