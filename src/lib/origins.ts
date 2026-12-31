/**
 * Under which addresses this installation answers, and from where it may be
 * written to.
 *
 * Nobody signs in here, so a browser that can reach the address may do
 * everything its owner may — and a foreign web page can use that browser in
 * two ways:
 *
 * - **It posts to this address.** The `Origin` header gives it away.
 * - **It makes its own name point here** (DNS rebinding). The browser then
 *   takes that page and this application for the same site: the origin
 *   matches, and even what the screens show can be read. All that is left to
 *   notice is that nobody calls this installation by that name.
 *
 * So a name somebody could have pointed here has to be configured. That is
 * asked of page loads as well, which also makes the mistake easy to find: a
 * missing entry used to look like a working application that saves nothing.
 *
 * This is no access control. Whoever reaches the address directly is in.
 */

/** Starts every refusal, so that the screens can tell one from an outage. */
export const REFUSED = "Zugriff abgelehnt";

/** What `proxy.ts` knows about a request, header by header. */
export interface RequestAddress {
  method: string;
  /** Set by the browser. No script in a page can change it. */
  host: string | null;
  /** Set by a reverse proxy — or by a script, which may add this one. */
  forwardedHost: string | null;
  origin: string | null;
}

export type AddressVerdict =
  | { kind: "answer" }
  /** Fine, but Next has to be told the name the browser used. */
  | { kind: "answer-as"; host: string }
  /**
   * `reason` is written for the person who can change it, but anybody may have
   * asked. So it repeats what was received and never what is configured.
   */
  | { kind: "refuse"; reason: string };

/** Methods that can carry a server action. */
const WRITE_METHODS: ReadonlySet<string> = new Set([
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
]);

export function isWrite(method: string): boolean {
  return WRITE_METHODS.has(method);
}

/**
 * The configured hosts, in order, without blanks or duplicates.
 *
 * People write down what they see in the address bar, so a scheme, a trailing
 * slash and capitals are all likely, and none of them is worth refusing. What
 * cannot be read as an address stays as it was typed: it matches nothing, but
 * shows up where the list is quoted.
 */
export function parseAllowedOrigins(value: string | undefined): string[] {
  const hosts = (value ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "")
    .map((entry) => {
      const url = entry.includes("://") ? entry : `http://${entry}`;
      return URL.parse(url)?.host ?? entry;
    });

  return [...new Set(hosts)];
}

/** The host this text names, or null when it holds anything but one. */
function readHost(text: string): string | null {
  const url = URL.parse(`http://${text}`);
  return url !== null && url.href === `http://${url.host}/` ? url.host : null;
}

function withoutPort(host: string): string {
  return host.replace(/:\d+$/, "");
}

/** On any port: which one is published is decided in front of the app. */
function isConfigured(host: string, configured: readonly string[]): boolean {
  return configured.some((entry) => withoutPort(entry) === withoutPort(host));
}

/**
 * Whether nobody on the internet could have pointed this name here.
 *
 * An address in numbers is no name. And neither `localhost`, `nas`, a
 * container's `app` nor `raspberrypi.local` is ever asked of a public name
 * server — a name somebody can register has a dot in it.
 */
function isLocal(host: string): boolean {
  const name = withoutPort(host);
  return (
    name.startsWith("[") ||
    /^[\d.]+$/.test(name) ||
    !name.includes(".") ||
    name.endsWith(".local")
  );
}

/**
 * Every name the request was sent under: what the reverse proxies on the way
 * passed on, the browser's first, and what this application itself was called.
 */
function namesOf(request: RequestAddress): string[] {
  const passedOn = request.forwardedHost?.trim() ?? "";
  return [
    ...(passedOn === "" ? [] : passedOn.split(",")),
    request.host ?? "",
  ].map((name) => name.trim());
}

export function judgeAddress(
  request: RequestAddress,
  configured: readonly string[],
): AddressVerdict {
  const names = namesOf(request);

  // Each of them has to be ours, because none speaks for the others. A page can
  // write a configured name into a request to its own, and a reverse proxy may
  // add the name it was called by behind the one a page had written there.
  for (const name of names) {
    const host = readHost(name);
    if (host === null) {
      return refuse(
        `Die Anfrage nennt keinen gültigen Host${name === "" ? "" : `, sondern „${shorten(name)}“`}.`,
      );
    }
    if (!isLocal(host) && !isConfigured(host, configured)) {
      return refuse(
        `Diese Installation antwortet nicht unter „${shorten(host)}“. ${ENTER_IT}`,
      );
    }
  }

  if (!isWrite(request.method) || request.origin === null) {
    return { kind: "answer" };
  }

  const origin = URL.parse(request.origin)?.host ?? null;
  // The first name is what Next compares the origin with, after this.
  if (origin !== null && origin === readHost(names[0] ?? "")) {
    return { kind: "answer" };
  }
  if (origin !== null && configured.includes(origin)) {
    return { kind: "answer-as", host: origin };
  }
  return refuse(
    `Gespeichert werden sollte von „${shorten(origin ?? request.origin)}“ aus, und das ist nicht diese Installation. ${ENTER_IT}`,
  );
}

const ENTER_IT =
  "Ist das deine eigene Adresse dafür, trage sie in APP_ORIGINS ein und starte die App neu.";

function refuse(what: string): AddressVerdict {
  return { kind: "refuse", reason: `${REFUSED}. ${what}` };
}

/** Headers come from outside, in any length. */
function shorten(value: string): string {
  return value.length > 100 ? `${value.slice(0, 100)}…` : value;
}
