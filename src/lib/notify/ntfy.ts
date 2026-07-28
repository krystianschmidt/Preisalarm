/**
 * ntfy push delivery.
 *
 * No account, no API key — the topic is the whole configuration. Which is also
 * why the topic is a secret: ntfy has no authentication by default, so anyone
 * who learns it can subscribe and read every price alert, revealing what the
 * user is shopping for and when. It gets the same treatment as the SerpApi
 * key: environment only, never in a log line, never in an error message.
 *
 * Failures are returned rather than thrown. One unreachable server must not
 * end a run for the other products — the same per-product isolation the rest
 * of the pipeline follows.
 */

export class NtfyConfigError extends Error {
  constructor(readonly variableName: string) {
    super(
      `Environment variable ${variableName} is not set. ` +
        `Pick a hard-to-guess topic and subscribe to it in the ntfy app.`,
    );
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

/** Removes the topic from any string bound for a log line or an error. */
export function redactTopic(text: string, topic: string | undefined): string {
  if (!topic) return text;
  return text.split(topic).join("[REDACTED]");
}

export interface AlertMessage {
  productTitle: string;
  /** Formatted price including currency, e.g. "472,00 €". */
  price: string;
  /** What that price covers, e.g. "für 4 Stück". Null for single items. */
  unitLabel: string | null;
  target: string;
  merchant: string | null;
  offerUrl: string | null;
}

/** The notification body, kept separate so its wording is testable. */
export function formatAlertBody(message: AlertMessage): string {
  const unit = message.unitLabel === null ? "" : ` ${message.unitLabel}`;
  const where = message.merchant === null ? "" : ` bei ${message.merchant}`;

  const lines = [`${message.price}${unit}${where}`, `Ziel: ${message.target}`];
  if (message.offerUrl !== null) lines.push(message.offerUrl);

  return lines.join("\n");
}

/**
 * Sends one notification.
 *
 * Raises {@link NtfyConfigError} when no topic is configured — deliberately
 * before any request, and naming the variable rather than the value.
 */
export async function sendAlert(
  message: AlertMessage,
  deps: NtfyDeps = {},
): Promise<DeliveryResult> {
  const env: NtfyEnv = deps.env ?? process.env;
  const doFetch = deps.fetch ?? globalThis.fetch;

  const topic = env.NTFY_TOPIC?.trim();
  if (!topic) throw new NtfyConfigError("NTFY_TOPIC");

  const server = env.NTFY_SERVER?.trim() || DEFAULT_SERVER;

  let response: Response;
  try {
    response = await doFetch(`${server.replace(/\/+$/, "")}/${topic}`, {
      method: "POST",
      headers: {
        Title: `Preisalarm: ${message.productTitle}`,
        Priority: "high",
        Tags: "tada",
      },
      body: formatAlertBody(message),
    });
  } catch (cause) {
    // Defensive: a transport error can carry the request URL, and the URL
    // contains the topic. Redacting is cheap; leaking the topic is not
    // recoverable once it is in a log file.
    const detail = redactTopic(
      cause instanceof Error ? cause.message : String(cause),
      topic,
    );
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
