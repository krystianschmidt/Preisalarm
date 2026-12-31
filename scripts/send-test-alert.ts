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
import { loadEnvFile } from "../src/lib/cli";
import {
  NtfyConfigError,
  formatAlertBody,
  formatAlertTitle,
  sendAlert,
} from "../src/lib/notify/ntfy";

function fail(message: string): never {
  console.error(`\n  ${message}\n`);
  process.exit(1);
}

const message = {
  // Dash, euro sign and umlaut on purpose: these are what used to stop a
  // notification from being sent, so the test has to carry them.
  productTitle: "Testalarm – Kühlschrank bis 300 €",
  price: "472,00 €",
  unitLabel: "für 4 Stück",
  offered: "1 Stück für 118,00 €",
  target: "480,00 €",
  merchant: "ReifenDirekt",
  // A page that exists, because tapping the notification is part of the test.
  offerUrl: "https://example.com/",
};

async function main(): Promise<void> {
  loadEnvFile();

  console.log("  Das wird gesendet:\n");
  console.log(`  Titel: ${formatAlertTitle(message)}`);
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
  console.log("  Schau aufs Handy: Titel und Text prüfen, dann antippen.");
  console.log("  Es muss sich die Seite „Example Domain“ öffnen.\n");
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
