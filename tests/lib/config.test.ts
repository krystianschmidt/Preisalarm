import { describe, expect, it } from "vitest";

import { isConfigured } from "../../src/lib/config";
import { checkSchedule, describeStartup } from "../../src/worker/runtime";

const validSchedule = checkSchedule("0 6 * * *", () => true);

/** What the worker prints, for the cases below. */
function startupLines(env: Record<string, string | undefined>): string {
  return describeStartup(env, true, validSchedule).lines.join("\n");
}

describe("what counts as configured", () => {
  it("accepts a real value", () => {
    expect(isConfigured({ SERPAPI_KEY: "abc123" }, "SERPAPI_KEY")).toBe(true);
  });

  it("rejects an absent variable", () => {
    expect(isConfigured({}, "SERPAPI_KEY")).toBe(false);
  });

  it("rejects an empty string", () => {
    expect(isConfigured({ SERPAPI_KEY: "" }, "SERPAPI_KEY")).toBe(false);
  });

  it("rejects whitespace only", () => {
    // The edge where two implementations would first disagree: a key of three
    // spaces reads as configured on a naive check and fails every request —
    // exactly the "looks healthy while failing nightly" shape.
    expect(isConfigured({ SERPAPI_KEY: "   " }, "SERPAPI_KEY")).toBe(false);
    expect(isConfigured({ SERPAPI_KEY: "\t\n" }, "SERPAPI_KEY")).toBe(false);
  });
});

describe("the worker judges the same way", () => {
  it("calls a whitespace-only key missing", () => {
    expect(startupLines({ SERPAPI_KEY: "  ", NTFY_TOPIC: "t" })).toContain(
      "SERPAPI_KEY fehlt",
    );
  });

  it("calls a whitespace-only topic missing", () => {
    expect(startupLines({ SERPAPI_KEY: "k", NTFY_TOPIC: " " })).toContain(
      "NTFY_TOPIC fehlt",
    );
  });

  it("agrees with the shared predicate on every edge value", () => {
    // One decision, asserted from both sides rather than assumed.
    for (const value of [undefined, "", " ", "\t", "wert"]) {
      const env = { SERPAPI_KEY: value, NTFY_TOPIC: "t" };
      const workerSaysMissing = startupLines(env).includes("SERPAPI_KEY fehlt");

      expect(workerSaysMissing, `for ${JSON.stringify(value)}`).toBe(
        !isConfigured(env, "SERPAPI_KEY"),
      );
    }
  });

  it("prints no value either way", () => {
    const lines = startupLines({
      SERPAPI_KEY: "geheim-123",
      NTFY_TOPIC: "topic-xyz",
    });

    expect(lines).not.toContain("geheim-123");
    expect(lines).not.toContain("topic-xyz");
  });
});
