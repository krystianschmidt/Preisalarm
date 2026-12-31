/**
 * Quota discipline: the test suite must never issue a live provider request,
 * regardless of whether SERPAPI_KEY happens to be present in the environment.
 * The free plan allows 250 searches a month, so an accidental live call in a
 * watch loop is genuinely expensive.
 *
 * Every `fetch` is replaced with one that throws. Tests that need to exercise
 * request building or response handling inject their own fetch implementation
 * instead of relying on the global.
 */
import { beforeEach } from "vitest";

export class LiveNetworkAttemptedError extends Error {
  constructor(url: string) {
    super(
      `Test suite attempted a live network request to ${url}. ` +
        `Tests must use a fixture or an injected fetch implementation.`,
    );
    this.name = "LiveNetworkAttemptedError";
  }
}

function blockedFetch(input: unknown): never {
  const url =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.href
        : ((input as { url?: string } | null)?.url ?? "<unknown>");
  throw new LiveNetworkAttemptedError(url);
}

// Applied before each test so a test that swaps the global cannot leak the
// swap into its neighbours.
beforeEach(() => {
  globalThis.fetch = blockedFetch as unknown as typeof fetch;
});

globalThis.fetch = blockedFetch as unknown as typeof fetch;
