/**
 * Captures a real SerpApi response to a fixture file.
 *
 * SPENDS QUOTA — roughly 1% of the monthly free allowance per run. Every run
 * writes to disk so no query is ever paid for twice; iterate against the saved
 * payload, not against the API. Identical queries are cached by SerpApi for
 * about an hour, so an immediate re-run is free.
 *
 * Usage:
 *   pnpm capture:serp "<query>" <output-filename.json>
 *
 * Example:
 *   pnpm capture:serp "Winterreifen 205/55 R16 Continental" serp-winterreifen-continental.json
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  buildSearchParams,
  redactKey,
  SerpApiConfigError,
} from "../src/lib/search/serpapi";

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const FIXTURE_DIR = join(PROJECT_ROOT, "fixtures");
const BASE_URL = "https://serpapi.com/search";

/**
 * Minimal .env reader. Deliberately not a dependency: this is the only place
 * in the project that needs one, and Node 20.11 predates `process.loadEnvFile`.
 * Handles `KEY=value`, comments, blank lines, and surrounding quotes.
 */
function loadEnvFile(path: string): void {
  if (!existsSync(path)) return;

  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;

    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (key && process.env[key] === undefined) process.env[key] = value;
  }
}

function fail(message: string): never {
  console.error(`\n  ${message}\n`);
  process.exit(1);
}

async function main(): Promise<void> {
  loadEnvFile(join(PROJECT_ROOT, ".env"));

  const [query, filename] = process.argv.slice(2);

  if (!query || !filename) {
    fail(
      'Usage: pnpm capture:serp "<query>" <output-filename.json>\n' +
        '  e.g. pnpm capture:serp "Winterreifen 205/55 R16 Continental" serp-winterreifen-continental.json',
    );
  }
  if (!filename.endsWith(".json")) {
    fail(`Output filename must end in .json (got "${filename}").`);
  }

  let params: URLSearchParams;
  try {
    params = buildSearchParams(query);
  } catch (error) {
    if (error instanceof SerpApiConfigError) {
      fail(
        `${error.message}\n` +
          `  A SerpApi key is required to capture a fixture. ` +
          `Get one at https://serpapi.com/ (free tier ~100 searches/month).`,
      );
    }
    throw error;
  }

  const apiKey = process.env.SERPAPI_KEY?.trim();

  console.log(`  Query   : ${query}`);
  console.log(
    `  Region  : gl=${params.get("gl")} hl=${params.get("hl")} domain=${params.get("google_domain")}`,
  );
  console.log(`  Spending one search from the monthly quota…`);

  const startedAt = new Date();
  const response = await fetch(`${BASE_URL}?${params.toString()}`);
  const bodyText = await response.text();

  if (!response.ok) {
    fail(
      `SerpApi responded ${response.status}.\n` +
        `  ${redactKey(bodyText.slice(0, 400), apiKey)}`,
    );
  }

  // Strip the key before anything touches disk. The key can appear inside
  // search_metadata on some engines.
  const redacted = redactKey(bodyText, apiKey);

  if (apiKey && redacted.includes(apiKey)) {
    fail("Refusing to write: the API key survived redaction.");
  }

  mkdirSync(FIXTURE_DIR, { recursive: true });
  const outputPath = join(FIXTURE_DIR, filename);

  // Re-serialize for a readable diff; the field names and value shapes are
  // preserved exactly. Never hand-edit the result.
  writeFileSync(
    outputPath,
    `${JSON.stringify(JSON.parse(redacted), null, 2)}\n`,
    "utf8",
  );

  // Read back and re-assert, so a bug in the write path cannot leak the key.
  if (apiKey && readFileSync(outputPath, "utf8").includes(apiKey)) {
    fail(`Wrote ${outputPath} but it contains the API key. Delete it now.`);
  }

  const parsed = JSON.parse(redacted) as { shopping_results?: unknown[] };
  const count = Array.isArray(parsed.shopping_results)
    ? parsed.shopping_results.length
    : 0;

  console.log(`\n  Written : fixtures/${filename}`);
  console.log(`  Results : ${count}`);
  console.log(`  At      : ${startedAt.toISOString()}`);
  console.log(
    `\n  Record the query, timestamp and remaining quota in ` +
      `docs/findings/serpapi-response.md (task 3.6).\n`,
  );
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
