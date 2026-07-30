import { describe, expect, it } from "vitest";

import {
  AnthropicConfigError,
  createLlmDeps,
  hasApiKey,
  redactKey,
} from "../../src/lib/llm/client";
import { DEFAULT_MODEL } from "../../src/lib/llm/define";

const KEY = "sk-ant-api03-Zq8vN7f3k9x2q";

describe("stripping the key from a message", () => {
  it("removes it wherever it appears", () => {
    // The failure this guards: an SDK error carrying the key reaches a screen
    // or a stored run failure, and from there a screenshot.
    const message = `401 unauthorized for ${KEY} (retry with ${KEY})`;

    const redacted = redactKey(message, { ANTHROPIC_API_KEY: KEY });

    expect(redacted).not.toContain(KEY);
    expect(redacted.split("***")).toHaveLength(3);
  });

  it("leaves the rest of the message intact", () => {
    const redacted = redactKey(`401 unauthorized for ${KEY}`, {
      ANTHROPIC_API_KEY: KEY,
    });

    expect(redacted).toContain("401 unauthorized for");
  });

  it("returns the message unchanged when no key is configured", () => {
    expect(redactKey("kein Schlüssel gesetzt", {})).toBe(
      "kein Schlüssel gesetzt",
    );
  });

  it("does not treat a whitespace-only key as something to strip", () => {
    // Splitting on a blank string would shred the message into characters.
    const message = "eine ganz normale Meldung";

    expect(redactKey(message, { ANTHROPIC_API_KEY: "   " })).toBe(message);
  });
});

describe("whether a key is present", () => {
  it("accepts a real value", () => {
    expect(hasApiKey({ ANTHROPIC_API_KEY: KEY })).toBe(true);
  });

  it("rejects absent, empty and whitespace", () => {
    expect(hasApiKey({})).toBe(false);
    expect(hasApiKey({ ANTHROPIC_API_KEY: "" })).toBe(false);
    expect(hasApiKey({ ANTHROPIC_API_KEY: "  \t" })).toBe(false);
  });
});

describe("building the injected dependency", () => {
  it("refuses without a key, naming the variable", () => {
    // The chat's whole surface depends on this: a missing key must fail here
    // with something a person can act on, not deeper as a provider error.
    expect(() => createLlmDeps({})).toThrow(AnthropicConfigError);
    expect(() => createLlmDeps({})).toThrow(/ANTHROPIC_API_KEY/);
  });

  it("refuses on a whitespace-only key", () => {
    expect(() => createLlmDeps({ ANTHROPIC_API_KEY: " " })).toThrow(
      AnthropicConfigError,
    );
  });

  it("uses the most capable model unless one is named", () => {
    // Downgrading is a deliberate decision, never a default: a specification
    // is written once and then runs unattended for months.
    expect(createLlmDeps({ ANTHROPIC_API_KEY: KEY }).model).toBe(DEFAULT_MODEL);
  });

  it("honours an explicit model", () => {
    const deps = createLlmDeps({
      ANTHROPIC_API_KEY: KEY,
      ANTHROPIC_MODEL: "claude-sonnet-5",
    });

    expect(deps.model).toBe("claude-sonnet-5");
  });

  it("ignores a blank model override rather than sending an empty string", () => {
    const deps = createLlmDeps({
      ANTHROPIC_API_KEY: KEY,
      ANTHROPIC_MODEL: "   ",
    });

    expect(deps.model).toBe(DEFAULT_MODEL);
  });

  it("does not carry the key on the returned dependency", () => {
    // Whatever this object is passed to must not be able to read the key off
    // it. Constructing the client is where the key stops.
    const deps = createLlmDeps({ ANTHROPIC_API_KEY: KEY });

    expect(JSON.stringify(deps.model)).not.toContain(KEY);
    expect(Object.keys(deps)).toEqual(["model", "createMessage"]);
  });
});

/*
 * Deliberately untested: the `createMessage` wrapper's catch branch, which
 * redacts an SDK error before rethrowing. Reaching it needs a stubbed client
 * whose `messages.create` rejects — a mock of a constructor written to touch
 * one line. `redactKey` is the part that could actually be wrong, and it is
 * covered above; the wrapper around it is three lines of plumbing.
 */
