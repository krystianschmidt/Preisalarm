/**
 * Which hosts this deployment answers write requests under.
 *
 * The entire write path is server actions, and Next rejects a server action
 * whose origin does not match the host it believes it is served from. Behind a
 * reverse proxy with an operator-assigned URL that produces the worst failure
 * available here: every screen loads, every save fails, and nothing names the
 * cause. So the permitted hosts have to be configurable from outside the image.
 *
 * Deliberately free of Node APIs and of any import that pulls one in: this is
 * read by `next.config.ts` at startup *and* by middleware, which runs in the
 * Edge runtime.
 *
 * This module decides nothing about access. Next performs the check; the list
 * only tells it what the operator considers their own address.
 */

/**
 * Reduces whatever was configured to the shape Next compares against: a bare
 * host, optionally with a port.
 *
 * People write down what they type into a browser, so a scheme, a trailing
 * slash or a path are all likely and none of them are errors worth refusing.
 * Case is dropped because host names are case-insensitive and a capitalised
 * entry that silently never matches is indistinguishable from a missing one.
 */
function normalizeHost(value: string): string {
  return value
    .trim()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//i, "")
    .replace(/\/.*$/, "")
    .toLowerCase();
}

/**
 * The configured hosts, in order, without blanks or duplicates.
 *
 * An empty result means "not configured" and must leave Next's behaviour
 * untouched — the local two-terminal setup has no proxy and needs no list.
 */
export function parseAllowedOrigins(value: string | undefined): string[] {
  if (value === undefined) return [];

  const seen = new Set<string>();
  for (const part of value.split(",")) {
    const host = normalizeHost(part);
    if (host !== "") seen.add(host);
  }
  return [...seen];
}

/**
 * Whether a received host is one of the configured ones.
 *
 * An empty list answers `true`: nothing was configured, so nothing is being
 * excluded, and reporting a mismatch against an empty list would put a warning
 * in front of every local developer for a setting they were never asked for.
 */
export function isAllowedOrigin(
  host: string | null | undefined,
  allowed: readonly string[],
): boolean {
  if (allowed.length === 0) return true;
  if (!host) return false;
  return allowed.includes(normalizeHost(host));
}

/**
 * The line printed when a write arrives under an unconfigured host.
 *
 * Names the received host and the variable to change, because the alternative —
 * Next's own generic rejection — leaves the reader with "saving does not work"
 * and no way to get from there to a missing entry in a list.
 */
export function describeOriginMismatch(
  host: string | null | undefined,
  allowed: readonly string[],
): string {
  return [
    `Schreibzugriff unter „${host ?? "(kein Host-Header)"}" abgelehnt:`,
    `dieser Host steht nicht in APP_ORIGINS (${allowed.join(", ")}).`,
    "Server Actions werden verworfen, solange er dort fehlt —",
    "die Oberfläche lädt weiter, aber nichts lässt sich speichern.",
  ].join(" ");
}
