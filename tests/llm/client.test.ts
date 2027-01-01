import { describe, expect, it, vi } from "vitest";

import type { Usage } from "../../src/lib/assistant/levels";
import {
  AnthropicConfigError,
  createLlmDeps,
  hasApiKey,
} from "../../src/lib/llm/client";
import { DEFAULT_MODEL, runDefinitionTurn } from "../../src/lib/llm/define";

const KEY = "sk-ant-api03-Zq8vN7f3k9x2q";

/** What the user is told when the provider answers like this. */
async function failureFor(answer: () => Promise<Response>): Promise<string> {
  const deps = createLlmDeps(
    { ANTHROPIC_API_KEY: ` ${KEY}\n` },
    { fetch: answer, maxRetries: 0 },
  );
  const turn = await runDefinitionTurn(deps, [], "Winterreifen");
  if (turn.kind !== "failed") throw new Error(`unexpected: ${turn.kind}`);
  return turn.message;
}

function apiError(status: number, message: string) {
  return async () =>
    Response.json(
      { type: "error", error: { type: "api_error", message } },
      { status },
    );
}

describe("what a provider failure tells the user", () => {
  it("never contains the key, even when the provider quotes it", async () => {
    const message = await failureFor(
      apiError(401, `invalid x-api-key: ${KEY} (${KEY})`),
    );

    expect(message).not.toContain(KEY);
    expect(message).toContain("invalid x-api-key");
  });

  it.each([
    [401, "invalid x-api-key", "ANTHROPIC_API_KEY"],
    [404, "model: claude-opus-4", "ANTHROPIC_MODEL"],
    [529, "Overloaded", "erneut senden"],
  ])("says what to do about a %i", async (status, reason, hint) => {
    const message = await failureFor(apiError(status, reason));

    expect(message).toContain(hint);
    expect(message).toContain(reason);
  });

  it("keeps the provider's reason, which is often the only one", async () => {
    // Not a status anybody would look up: an empty account is a plain 400.
    const message = await failureFor(
      apiError(400, "Your credit balance is too low"),
    );

    expect(message).toContain("Your credit balance is too low");
  });

  it("names the network problem instead of „Connection error“", async () => {
    const message = await failureFor(async () => {
      throw new TypeError("fetch failed", {
        cause: new Error("getaddrinfo ENOTFOUND api.anthropic.com"),
      });
    });

    expect(message).toContain("nicht erreichbar");
    expect(message).toContain("ENOTFOUND");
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

  it("uses the default model unless one is named", () => {
    // Downgrading is a deliberate decision, never a default: a specification
    // is written once and then runs unattended for months.
    expect(createLlmDeps({ ANTHROPIC_API_KEY: KEY }).model).toBe(DEFAULT_MODEL);
  });

  it("honours an explicit model", () => {
    const deps = createLlmDeps({
      ANTHROPIC_API_KEY: KEY,
      ANTHROPIC_MODEL: "claude-sonnet-5-6",
    });

    expect(deps.model).toBe("claude-sonnet-5-6");
  });

  it("ignores a blank model override rather than sending an empty string", () => {
    const deps = createLlmDeps({
      ANTHROPIC_API_KEY: KEY,
      ANTHROPIC_MODEL: "   ",
    });

    expect(deps.model).toBe(DEFAULT_MODEL);
  });

  it("reports what every answer used, also one that is no use", async () => {
    const used: Usage[] = [];
    const deps = createLlmDeps(
      { ANTHROPIC_API_KEY: KEY },
      {
        onUsage: (usage) => used.push(usage),
        fetch: async () =>
          Response.json({
            content: [],
            stop_reason: "refusal",
            usage: { input_tokens: 1200, output_tokens: 3 },
          }),
      },
    );

    const turn = await runDefinitionTurn(deps, [], "Winterreifen");

    expect(turn.kind).toBe("failed");
    expect(used).toEqual([
      { model: DEFAULT_MODEL, inputTokens: 1200, outputTokens: 3 },
    ]);
  });

  it("does not carry the key on the returned dependency", () => {
    // Whatever this object is passed to must not be able to read the key off
    // it. Constructing the client is where the key stops.
    const deps = createLlmDeps({ ANTHROPIC_API_KEY: KEY });

    expect(JSON.stringify(deps.model)).not.toContain(KEY);
    expect(Object.keys(deps)).toEqual(["model", "createMessage"]);
  });

  it("sends the key trimmed, in a header and nowhere else", async () => {
    const fetch = vi.fn(async (_url: unknown, _init?: RequestInit) =>
      Response.json({
        content: [{ type: "text", text: "Welche Größe?" }],
        stop_reason: "end_turn",
        usage: { input_tokens: 1, output_tokens: 1 },
      }),
    );
    const deps = createLlmDeps({ ANTHROPIC_API_KEY: ` ${KEY}\n` }, { fetch });

    await runDefinitionTurn(deps, [], "Winterreifen");

    const [url, init] = fetch.mock.calls[0]!;
    // Which header is the SDK's business.
    const headers = [...new Headers(init?.headers).values()].join("\n");
    expect(headers).toMatch(new RegExp(`${KEY}$`, "m"));
    expect(String(url)).not.toContain(KEY);
    expect(String(init?.body)).not.toContain(KEY);
  });
});
