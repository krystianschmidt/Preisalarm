/**
 * Sends ONE real ntfy notification.
 *
 * The test suite blocks all network access, so the delivery path is exercised
 * only with an injected fetch. This script is the only thing that proves ntfy
 * still accepts the request shape — and even then, a 200 proves the request
 * was accepted, not that the message is readable. Look at the phone.
 *
 * Usage:
 *   pnpm alert:test
 *
 * Requires NTFY_TOPIC in .env, and the ntfy app subscribed to that topic.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  NtfyConfigError,
  formatAlertBody,
  sendAlert,
} from "../src/lib/notify/ntfy";

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Same minimal reader as the capture script; Node 20.11 has no loadEnvFile. */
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

const message = {
  productTitle: "Winterreifen 205/55 R16 (Testalarm)",
  price: "472,00 €",
  unitLabel: "für 4 Stück",
  target: "480,00 €",
  merchant: "ReifenDirekt",
  offerUrl: "https://example.test/offer",
};

async function main(): Promise<void> {
  loadEnvFile(join(PROJECT_ROOT, ".env"));

  console.log("  Das wird gesendet:\n");
  console.log(`  Titel: Preisalarm: ${message.productTitle}`);
  for (const line of formatAlertBody(message).split("\n")) {
    console.log(`         ${line}`);
  }
  console.log();

  let result;
  try {
    result = await sendAlert(message);
  } catch (error) {
    if (error instanceof NtfyConfigError) {
      fail(
        `${error.message}\n` +
          `  Kein Account nötig: Topic ausdenken, in .env eintragen,\n` +
          `  ntfy-App installieren und dieses Topic abonnieren.`,
      );
    }
    throw error;
  }

  if (!result.delivered) {
    fail(`Zustellung fehlgeschlagen: ${result.reason}`);
  }

  console.log("  Angenommen (HTTP 200).\n");
  console.log("  Das beweist NICHT, dass die Nachricht lesbar ist.");
  console.log("  Schau aufs Handy: Titel, Priorität und Text prüfen.\n");
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
