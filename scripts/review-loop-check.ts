/**
 * Proves the review loop closes, against the real database file.
 *
 * The one thing this change is worthless without: an answer has to stop the
 * question returning. That is a claim about two pipeline runs with a mutation
 * in between, which no single unit test observes end to end against real
 * storage.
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
import { resolveReviewItem } from "@/db/mutations";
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
    `Lauf 1 : ${first.reviewItemsCreated} Frage(n), ${first.pricePointsCreated} Preispunkt(e)`,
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
    `Lauf 2 : ${second.reviewItemsCreated} Frage(n), ${second.pricePointsCreated} Preispunkt(e)`,
  );

  const checks: [boolean, string][] = [
    [
      second.reviewItemsCreated === 0,
      "Die beantwortete Frage kommt nicht zurück.",
    ],
    [
      second.pricePointsCreated > 0,
      "Das bestätigte Angebot wird weiter gemessen.",
    ],
  ];

  console.log("");
  for (const [passed, description] of checks) {
    console.log(`${passed ? "OK    " : "FEHLER"}  ${description}`);
  }

  // Not an assertion, an observation. The same offer comes back from every
  // query of the specification, and nothing deduplicates price points within
  // a run — so a three-query product records it three times. That predates
  // this change (an accepted offer always behaved this way) and is noted here
  // because this script is where it becomes visible.
  if (second.pricePointsCreated > 1) {
    console.log("");
    console.log(
      `Hinweis: ${second.pricePointsCreated} Preispunkte für EIN Angebot —`,
    );
    console.log(
      "  einer je Suchanfrage. Vorbestehendes Verhalten, siehe docs/findings/.",
    );
  }

  closeDb();
  process.exit(checks.every(([passed]) => passed) ? 0 : 1);
}

void main();
