/**
 * ntfy push delivery.
 *
 * No account, no API key — the topic is the whole configuration. Which is also
 * why the topic is a secret: ntfy has no authentication by default, so anyone
 * who learns it can subscribe and read every price alert, revealing what the
 * user is shopping for and when. It gets the same treatment as the SerpApi
 * key: environment only, never in a log line, never in an error message.
 *
 * Published as JSON, not as a text body with headers. A header holds Latin-1
 * at best: `fetch` refuses to send „–" or „€" in one, and an umlaut arrives
 * garbled. A product title is exactly where those turn up.
 *
 * Failures are returned rather than thrown. One unreachable server must not
 * end a run for the other products — the same per-product isolation the rest
 * of the pipeline follows.
 */
import { describeTransportError } from "@/lib/http";
import { redact } from "@/lib/redact";

/** Raised before any request, and names the variable rather than its value. */
export class NtfyConfigError extends Error {
  constructor(
    readonly variableName: string,
    hint: string,
  ) {
    super(`${variableName} ${hint}`);
    this.name = "NtfyConfigError";
  }
}

export type DeliveryResult =
  { delivered: true } | { delivered: false; reason: string; status?: number };

export interface NtfyEnv {
  NTFY_TOPIC?: string | undefined;
  NTFY_SERVER?: string | undefined;
  [key: string]: string | undefined;
}

export interface NtfyDeps {
  /** Injected in tests. The suite blocks the global fetch outright. */
  fetch?: typeof globalThis.fetch;
  env?: NtfyEnv;
}

const DEFAULT_SERVER = "https://ntfy.sh";

/**
 * A notification is one small request. Without a limit, a connection that
 * never answers holds the run and every product still waiting in it.
 */
const TIMEOUT_MS = 15_000;

/** On ntfy's scale from 1 to 5, the step it calls "high". */
const HIGH_PRIORITY = 4;

export interface AlertMessage {
  productTitle: string;
  /** Formatted price including currency, e.g. "472,00 €". */
  price: string;
  target: string;
  /** What both amounts cover, e.g. "für 4 Stück". Null for single items. */
  unitLabel: string | null;
  /**
   * What the offer itself is, e.g. "1 Stück für 118,00 €", where it does not
   * sell the wanted quantity. The shop shows that amount and not the one above.
   */
  offered: string | null;
  merchant: string | null;
  offerUrl: string | null;
}

export function formatAlertTitle(message: AlertMessage): string {
  return `Preisalarm: ${message.productTitle}`;
}

/** The notification body, kept separate so its wording is testable. */
export function formatAlertBody(message: AlertMessage): string {
  const unit = message.unitLabel === null ? "" : ` ${message.unitLabel}`;
  const where = message.merchant === null ? "" : ` bei ${message.merchant}`;

  const lines = [
    `${message.price}${unit}${where}`,
    `Ziel: ${message.target}${unit}`,
  ];
  if (message.offered !== null) lines.push(`Im Angebot: ${message.offered}`);

  return lines.join("\n");
}

/** ntfy takes JSON at the server's root, never at the topic's own address. */
function publishUrl(server: string): string {
  const parsed = URL.parse("/", server);
  if (parsed?.protocol !== "https:" && parsed?.protocol !== "http:") {
    throw new NtfyConfigError(
      "NTFY_SERVER",
      "ist keine Webadresse. Erwartet wird eine Angabe wie https://ntfy.sh.",
    );
  }
  return parsed.href;
}

interface Notification {
  title: string;
  message: string;
  priority?: number;
  tags: string[];
  /** Opened when the notification is tapped. */
  click?: string;
}

/**
 * Sends one notification.
 *
 * Raises {@link NtfyConfigError} when it cannot be attempted at all; every
 * failure of the attempt itself is returned.
 */
async function publish(
  notification: Notification,
  deps: NtfyDeps,
): Promise<DeliveryResult> {
  const env: NtfyEnv = deps.env ?? process.env;
  const doFetch = deps.fetch ?? globalThis.fetch;

  const topic = env.NTFY_TOPIC?.trim();
  if (!topic) {
    throw new NtfyConfigError(
      "NTFY_TOPIC",
      "ist nicht gesetzt. Ein schwer zu erratendes Topic wählen und in der " +
        "ntfy-App abonnieren.",
    );
  }

  const url = publishUrl(env.NTFY_SERVER?.trim() || DEFAULT_SERVER);

  let response: Response;
  try {
    response = await doFetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topic, ...notification }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (cause) {
    // Defensive: nothing here should carry the topic any more, but redacting
    // is cheap and a topic in a log file cannot be recalled.
    const detail = redact(describeTransportError(cause), topic);
    return { delivered: false, reason: `ntfy nicht erreichbar: ${detail}` };
  }

  if (!response.ok) {
    return {
      delivered: false,
      reason: `ntfy antwortete mit Status ${response.status}`,
      status: response.status,
    };
  }

  return { delivered: true };
}

export function sendAlert(
  message: AlertMessage,
  deps: NtfyDeps = {},
): Promise<DeliveryResult> {
  return publish(
    {
      title: formatAlertTitle(message),
      message: formatAlertBody(message),
      priority: HIGH_PRIORITY,
      tags: ["tada"],
      // Tapping the notification opens the offer. Not in the text as well: the
      // address is several times longer than everything else there.
      ...(message.offerUrl === null ? {} : { click: message.offerUrl }),
    },
    deps,
  );
}

/** Asked for on the settings screen, to see whether anything arrives. */
export function sendTestMessage(deps: NtfyDeps = {}): Promise<DeliveryResult> {
  return publish(
    {
      title: "Preiswächter: Testnachricht",
      message:
        "Kommt an. So meldet sich der Preiswächter, wenn ein Preis dein Ziel erreicht.",
      tags: ["white_check_mark"],
    },
    deps,
  );
}
