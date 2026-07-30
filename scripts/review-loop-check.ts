/**
 * Proves the review loop closes, against the real database file.
 *
 * Two claims, and they are opposite sides of one rule:
 *
 *  1. **An answer stops the question returning.** Without it the queue refills
 *     faster the more diligently it is worked through.
 *  2. **A specification edit puts the offer back to the filter.** The recorded
 *     answer is consulted *before* classification, so without this a sharpened
 *     specification would be stored, displayed, and never applied to an offer
 *     already decided.
 *
 * Each is a claim about pipeline runs with a mutation in between, which no
 * single unit test observes end to end against real storage. They belong side
 * by side because the second is exactly the property the first would break if
 * taken one step too far.
 *
 * **This modifies the seed product's specification.** Run `pnpm db:seed` after.
 *
 * The search is injected, so this spends **no SerpApi quota** and needs no
 * key. Everything after the search is the production path: classification,
 * review creation, the mutation the screen calls, and the next run's
 * suppression.
 *
 * Usage: pnpm review:check   (run pnpm db:seed first)
 */
import { eq } from "drizzle-orm";

import { closeDb, getDb } from "@/db/index";
import { resolveReviewItem, updateSpec } from "@/db/mutations";
import { products, reviewItems } from "@/db/schema";
import { runPipelineForProduct } from "@/lib/pipeline/run";
import type { RawOffer } from "@/lib/search/serpapi";

const PRODUCT_TITLE = "Winterreifen 205/55 R16";
const MARKER = "review-loop-check";

/** Ambiguous on purpose: no bundle marker on a product that wants four. */
const OFFER: RawOffer = {
  title: "Continental WinterContact TS860 205/55 R16 91H",
  rawTitle: "Continental WinterContact TS860 205/55 R16 91H",
  price: 131.5,
  currency: "EUR",
  merchant: "LoopCheck",
  url: `https://example.test/${MARKER}/ts860`,
  thumbnail: null,
};

const deps = {
  search: async () => [OFFER],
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
    console.error(`Produkt „${PRODUCT_TITLE}" fehlt. Erst: pnpm db:seed`);
    process.exit(1);
  }

  const first = await runPipelineForProduct(db, product, deps);
  console.log(
    `Lauf 1 : ${first.reviewItemsCreated} Frage(n), ${first.pricePointsCreated} Preispunkt(e), ${first.matchesRecorded} Treffer`,
  );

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
  const answer = resolveReviewItem(db, asked.id, {
    decision: "confirmed",
    bundleCount: 1,
  });
  console.log(
    `Antwort: ${answer.ok ? "angenommen, 1 Stück" : `FEHLER — ${answer.message}`}`,
  );

  const second = await runPipelineForProduct(db, product, deps);
  console.log(
    `Lauf 2 : ${second.reviewItemsCreated} Frage(n), ${second.pricePointsCreated} Preispunkt(e), ${second.matchesRecorded} Treffer`,
  );

  // The other half of the same rule. An answer stays answered *until the
  // question changes* — so a specification edit has to put the offer back to
  // the filter. Without it, every constraint added from here on would be
  // stored, displayed, and never applied to this offer: no error, nothing to
  // notice, and the sharpening simply does not happen.
  const edited = updateSpec(db, product.id, {
    matchRules: { mustInclude: ["gibt-es-nicht"], mustMatchBrand: false },
  });
  console.log(
    `Edit   : ${edited.ok ? "Pflichtbegriff ergänzt, den kein Angebot erfüllt" : `FEHLER — ${edited.message}`}`,
  );

  const sharpened = db
    .select()
    .from(products)
    .where(eq(products.id, product.id))
    .get()!;
  const third = await runPipelineForProduct(db, sharpened, deps);
  console.log(
    `Lauf 3 : ${third.reviewItemsCreated} Frage(n), ${third.pricePointsCreated} Preispunkt(e), ${third.matchesRecorded} Treffer`,
  );

  const checks: [boolean, string][] = [
    [
      second.reviewItemsCreated === 0,
      "Die beantwortete Frage kommt nicht zurück.",
    ],
    [
      second.pricePointsCreated === 1,
      "Das bestätigte Angebot wird genau einmal gemessen.",
    ],
    [
      second.matchesRecorded === 1,
      "Die Zusammenfassung zählt geschriebene Zeilen, keine Vorkommen.",
    ],
    [
      third.pricePointsCreated === 0,
      "Nach dem Schärfen wird das früher bestätigte Angebot nicht mehr gemessen.",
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
