import { describe, expect, it } from "vitest";

import { redact } from "../../src/lib/redact";

describe("redact", () => {
  it("removes every occurrence of every secret", () => {
    const text = redact("key-1 / topic-2 / key-1", "key-1", "topic-2");

    expect(text).toBe("[REDACTED] / [REDACTED] / [REDACTED]");
  });

  it("finds a secret that was configured with whitespace around it", () => {
    // Requests are sent with the trimmed value, so that is what comes back in
    // an error. Searching for the untrimmed one finds nothing and lets the
    // real one through.
    expect(redact("401 for key-1", " key-1\t")).toBe("401 for [REDACTED]");
  });

  it("leaves the text alone when nothing is configured", () => {
    expect(redact("nichts geheimes", undefined, "", "   ")).toBe(
      "nichts geheimes",
    );
  });
});
