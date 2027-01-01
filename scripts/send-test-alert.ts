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
import type { PricePointRow } from "../src/db/schema";
import { composeAlert } from "../src/lib/alert/message";
import { loadEnvFile } from "../src/lib/cli";
import { NtfyConfigError, sendNotification } from "../src/lib/notify/ntfy";
import { toMinorUnits } from "../src/lib/price/money";
import { validateSpec } from "../src/lib/spec";

function fail(message: string): never {
  console.error(`\n  ${message}\n`);
  process.exit(1);
}

const spec = validateSpec({
  type: "category",
  // Dash, euro sign and umlaut on purpose: these are what used to stop a
  // notification from being sent, so the test has to carry them.
  title: "Kühlschrank – nur ein Test für 480 €",
  category: "Test",
  quantity: 4,
  priceThreshold: { scope: "total", amount: 480 },
  searchQueries: ["Test"],
});

const point: PricePointRow = {
  id: 1,
  productId: 1,
  timestamp: new Date(),
  source: "Testhändler",
  // A page that exists, because tapping the notification is part of the test.
  url: "https://example.com/",
  price: toMinorUnits(118),
  shipping: 0,
  secondHand: false,
  currency: "EUR",
  rawTitle: "So steht hier sonst der Titel des Angebots",
  bundleCount: 1,
  unresolvedReason: null,
  disregardedAt: null,
  disregardedReason: null,
};

const notification = composeAlert({
  product: { id: 1, title: spec.title, currency: "EUR" },
  spec,
  owed: {
    owed: true,
    kind: "target",
    best: { point, value: 472 },
    threshold: spec.priceThreshold ?? null,
    usual: 540,
    lowestBefore: 489,
  },
  usually: null,
  news: [],
  appAddress: null,
});

async function main(): Promise<void> {
  loadEnvFile();

  console.log("  Das wird gesendet:\n");
  console.log(`  Titel: ${notification.title}`);
  for (const line of notification.message.split("\n")) {
    console.log(`         ${line}`);
  }
  console.log();

  let result;
  try {
    result = await sendNotification(notification);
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
  console.log("  Schau aufs Handy: Titel und Text prüfen, dann antippen.");
  console.log("  Es muss sich die Seite „Example Domain“ öffnen.\n");
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
