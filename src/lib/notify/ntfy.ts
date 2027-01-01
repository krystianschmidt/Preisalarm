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

/** What is sent, whatever it is about. */
export interface Notification {
  title: string;
  message: string;
  /** On ntfy's scale from 1 to 5. 3 when left out, 4 is what it calls high. */
  priority?: number;
  /** Shown as pictures before the title, by ntfy's own names for them. */
  tags: string[];
  /** Opened when the notification is tapped. */
  click?: string;
  /** A button below it. */
  button?: { label: string; url: string };
  /** Held back by the server until then. */
  deliverAt?: Date;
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

/**
 * Sends one notification.
 *
 * Raises {@link NtfyConfigError} when it cannot be attempted at all; every
 * failure of the attempt itself is returned.
 */
export async function sendNotification(
  { button, deliverAt, ...notification }: Notification,
  deps: NtfyDeps = {},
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
      body: JSON.stringify({
        topic,
        ...notification,
        ...(button === undefined
          ? {}
          : { actions: [{ action: "view", ...button }] }),
        // A moment in seconds, which ntfy takes for a date and not a duration.
        ...(deliverAt === undefined
          ? {}
          : { delay: String(Math.floor(deliverAt.getTime() / 1000)) }),
      }),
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

/**
 * Asked for on the settings screen, to see whether anything arrives. With the
 * same button as every other message, because whether the phone reaches that
 * address can only be seen there.
 */
export function sendTestMessage(
  appAddress: string | null,
  deps: NtfyDeps = {},
): Promise<DeliveryResult> {
  return sendNotification(
    {
      title: "Preiswächter: Testnachricht",
      message:
        "Kommt an. So meldet sich der Preiswächter, wenn ein Preis dein Ziel erreicht.",
      tags: ["white_check_mark"],
      ...(appAddress === null
        ? {}
        : { button: { label: "Preiswächter öffnen", url: appAddress } }),
    },
    deps,
  );
}
