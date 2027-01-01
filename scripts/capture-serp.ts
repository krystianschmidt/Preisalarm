/**
 * Records a real answer of the search provider in a fixture file.
 *
 * SPENDS QUOTA — one of the 250 searches a free month allows. Every run
 * writes to disk so no query is ever paid for twice; iterate against the saved
 * payload, not against the API. Identical queries are cached by SerpApi for
 * about an hour, so an immediate re-run is free.
 *
 * Usage:
 *   pnpm capture:serp "<query>" <output-filename.json> [shopping|ebay]
 *
 * Example:
 *   pnpm capture:serp "Winterreifen 205/55 R16 Continental" serp-winterreifen-continental.json
 *
 * Advertisements on Kleinanzeigen are missing on purpose: they are written by
 * private people and have no place in a public repository.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { loadEnvFile } from "../src/lib/cli";
import { redact } from "../src/lib/redact";
import { ebayQuestion } from "../src/lib/search/ebay";
import {
  askSerpApi,
  SerpApiError,
  shoppingQuestion,
} from "../src/lib/search/serpapi";

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const FIXTURE_DIR = join(PROJECT_ROOT, "fixtures");

const ENGINES = {
  shopping: (query: string) => shoppingQuestion(query),
  ebay: (query: string) => ebayQuestion({ query, condition: "any" }),
};

function fail(message: string): never {
  console.error(`\n  ${message}\n`);
  process.exit(1);
}

async function main(): Promise<void> {
  loadEnvFile();

  const [query, filename, engine = "shopping"] = process.argv.slice(2);

  if (!query || !filename || !Object.hasOwn(ENGINES, engine)) {
    fail(
      'Usage: pnpm capture:serp "<query>" <output-filename.json> [shopping|ebay]\n' +
        '  e.g. pnpm capture:serp "Winterreifen 205/55 R16 Continental" serp-winterreifen-continental.json',
    );
  }
  if (!filename.endsWith(".json")) {
    fail(`Output filename must end in .json (got "${filename}").`);
  }

  const question = ENGINES[engine as keyof typeof ENGINES](query);
  console.log(`  Asking  : ${JSON.stringify(question)}`);
  console.log(`  Spending one search from the monthly quota…`);

  const startedAt = new Date();
  let answer: unknown;
  try {
    answer = await askSerpApi(question);
  } catch (error) {
    if (error instanceof SerpApiError) fail(error.message);
    throw error;
  }

  // Strip the key before anything touches disk. It can appear inside
  // search_metadata on some engines. Written indented for a readable diff; the
  // field names and value shapes are preserved exactly. Never hand-edit it.
  const apiKey = process.env.SERPAPI_KEY?.trim();
  const redacted = redact(JSON.stringify(answer, null, 2), apiKey);
  if (apiKey && redacted.includes(apiKey)) {
    fail("Refusing to write: the API key survived redaction.");
  }

  mkdirSync(FIXTURE_DIR, { recursive: true });
  const outputPath = join(FIXTURE_DIR, filename);
  writeFileSync(outputPath, `${redacted}\n`, "utf8");

  // Read back and re-assert, so a bug in the write path cannot leak the key.
  if (apiKey && readFileSync(outputPath, "utf8").includes(apiKey)) {
    fail(`Wrote ${outputPath} but it contains the API key. Delete it now.`);
  }

  const { shopping_results, organic_results } = answer as Record<
    string,
    unknown[] | undefined
  >;
  console.log(`\n  Written : fixtures/${filename}`);
  console.log(
    `  Results : ${(shopping_results ?? organic_results ?? []).length}`,
  );
  console.log(`  At      : ${startedAt.toISOString()}`);
  console.log(
    `\n  Record the query and the timestamp in docs/findings/serpapi-response.md.\n`,
  );
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
