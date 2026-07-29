import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";

import {
  buildSystemPrompt,
  MAX_TOKENS,
  MAX_TURNS,
  runDefinitionTurn,
  type DefineDeps,
} from "../../src/lib/llm/define";
import { MATCHED_ATTRIBUTE_KEYS } from "../../src/lib/match/attributes";

/**
 * Every test drives an injected stub. Nothing here reaches a provider — the
 * suite has never made a live call and must not start with the one dependency
 * that bills per token.
 */
function reply(content: Anthropic.ContentBlock[]): Anthropic.Message {
  return {
    id: "msg_test",
    type: "message",
    role: "assistant",
    model: "claude-opus-5",
    content,
    stop_reason: "tool_use",
    stop_sequence: null,
    usage: { input_tokens: 0, output_tokens: 0 },
  } as unknown as Anthropic.Message;
}

function toolCall(name: string, input: unknown): Anthropic.ContentBlock {
  return {
    type: "tool_use",
    id: "toolu_1",
    name,
    input,
  } as Anthropic.ContentBlock;
}

function deps(createMessage: DefineDeps["createMessage"]): DefineDeps {
  return { createMessage };
}

const VALID_SPEC = {
  type: "category",
  title: "Winterreifen 205/55 R16",
  category: "Winterreifen",
  requiredAttributes: { size: "205/55 R16", season: "winter" },
  brandAllowlist: ["Continental"],
  quantity: 4,
  condition: "new",
  priceThreshold: { scope: "total", amount: 480, currency: "EUR" },
  searchQueries: ["Winterreifen 205/55 R16 Continental"],
};

// ---------------------------------------------------------------------------

describe("the system prompt", () => {
  it("names the checkable attribute keys, derived not hardcoded", () => {
    // A matcher added to the table has to reach the model without a second
    // edit, or the model keeps avoiding a key that would now work.
    const prompt = buildSystemPrompt();

    for (const key of MATCHED_ATTRIBUTE_KEYS) {
      expect(prompt).toContain(key);
    }
  });

  it("states the per-unit versus per-set question", () => {
    expect(buildSystemPrompt()).toContain("pro Stück");
  });
});

describe("the request the model receives", () => {
  it("forces a tool, so a turn is never prose", () => {
    const createMessage = vi.fn<DefineDeps["createMessage"]>(async () =>
      reply([
        toolCall("ask_clarifying_question", { question: "Welche Größe?" }),
      ]),
    );

    return runDefinitionTurn(deps(createMessage), [], "Winterreifen").then(
      () => {
        const request = createMessage.mock.calls[0]![0];
        expect(request.tool_choice).toEqual({ type: "any" });
        expect(request.tools).toHaveLength(2);
      },
    );
  });

  it("sets a generous max_tokens, which caps thinking and answer together", async () => {
    const createMessage = vi.fn<DefineDeps["createMessage"]>(async () =>
      reply([toolCall("ask_clarifying_question", { question: "?" })]),
    );

    await runDefinitionTurn(deps(createMessage), [], "x");

    expect(createMessage.mock.calls[0]![0].max_tokens).toBe(MAX_TOKENS);
  });

  it("resends the whole conversation — the model is stateless", async () => {
    const createMessage = vi.fn<DefineDeps["createMessage"]>(async () =>
      reply([toolCall("ask_clarifying_question", { question: "Und weiter?" })]),
    );
    const prior: Anthropic.MessageParam[] = [
      { role: "user", content: "Winterreifen" },
      { role: "assistant", content: "..." },
    ];

    await runDefinitionTurn(deps(createMessage), prior, "205/55 R16");

    expect(createMessage.mock.calls[0]![0].messages).toHaveLength(3);
  });
});

describe("a clarifying question", () => {
  it("is surfaced with the transcript to continue from", async () => {
    const result = await runDefinitionTurn(
      deps(async () =>
        reply([
          toolCall("ask_clarifying_question", { question: "Welche Marken?" }),
        ]),
      ),
      [],
      "Winterreifen",
    );

    expect(result.kind).toBe("question");
    if (result.kind === "question") {
      expect(result.question).toBe("Welche Marken?");
      // User turn plus assistant turn, so the next call continues the thread.
      expect(result.transcript).toHaveLength(2);
    }
  });

  it("fails rather than showing an unreadable question", async () => {
    const result = await runDefinitionTurn(
      deps(async () => reply([toolCall("ask_clarifying_question", {})])),
      [],
      "Winterreifen",
    );

    expect(result.kind).toBe("failed");
  });
});

describe("a produced specification", () => {
  it("comes back validated", async () => {
    const result = await runDefinitionTurn(
      deps(async () => reply([toolCall("save_product_spec", VALID_SPEC)])),
      [],
      "Winterreifen",
    );

    expect(result.kind).toBe("spec");
    if (result.kind === "spec") expect(result.spec.quantity).toBe(4);
  });

  it("is rejected — not failed — when the guard refuses it", async () => {
    // Two different outcomes on purpose: `rejected` means the model produced
    // something unusable and can try again; `failed` means the provider did
    // not answer at all.
    const result = await runDefinitionTurn(
      deps(async () =>
        reply([
          toolCall("save_product_spec", {
            ...VALID_SPEC,
            requiredAttributes: { farbe: "schwarz" },
          }),
        ]),
      ),
      [],
      "Winterreifen",
    );

    expect(result.kind).toBe("rejected");
    if (result.kind === "rejected") expect(result.message).toContain("farbe");
  });

  it("keeps the transcript after a rejection, so the model can correct itself", async () => {
    const result = await runDefinitionTurn(
      deps(async () =>
        reply([toolCall("save_product_spec", { title: "kaputt" })]),
      ),
      [],
      "Winterreifen",
    );

    if (result.kind === "rejected") expect(result.transcript.length).toBe(2);
  });
});

describe("when the provider does not answer", () => {
  it("reports the failure and keeps the conversation", async () => {
    const prior: Anthropic.MessageParam[] = [
      { role: "user", content: "Winterreifen" },
    ];

    const result = await runDefinitionTurn(
      deps(async () => {
        throw new Error("503 Service Unavailable");
      }),
      prior,
      "205/55 R16",
    );

    expect(result.kind).toBe("failed");
    if (result.kind === "failed") {
      expect(result.message).toContain("503");
      // Unchanged, so a failed turn does not discard what came before.
      expect(result.transcript).toEqual(prior);
    }
  });

  it("treats a declined request as a failure, not as a missing tool call", async () => {
    // A refusal returns HTTP 200 with empty content. Reading content first
    // would report "no tool called" and hide the real cause.
    const declined = {
      ...reply([]),
      stop_reason: "refusal",
    } as unknown as Anthropic.Message;

    const result = await runDefinitionTurn(
      deps(async () => declined),
      [],
      "Winterreifen",
    );

    expect(result.kind).toBe("failed");
    if (result.kind === "failed") {
      expect(result.message).toContain("abgelehnt");
    }
  });

  it("fails when the model answers without calling a tool", async () => {
    const result = await runDefinitionTurn(
      deps(async () =>
        reply([{ type: "text", text: "Gerne!" } as Anthropic.ContentBlock]),
      ),
      [],
      "Winterreifen",
    );

    expect(result.kind).toBe("failed");
  });

  it("fails on a tool it does not know", async () => {
    const result = await runDefinitionTurn(
      deps(async () => reply([toolCall("delete_everything", {})])),
      [],
      "Winterreifen",
    );

    expect(result.kind).toBe("failed");
  });
});

describe("a conversation that does not converge", () => {
  it("stops instead of saving what was collected", async () => {
    const createMessage = vi.fn<DefineDeps["createMessage"]>(async () =>
      reply([toolCall("ask_clarifying_question", { question: "Und?" })]),
    );
    const long: Anthropic.MessageParam[] = Array.from(
      { length: MAX_TURNS * 2 },
      () => ({ role: "user", content: "..." }) as Anthropic.MessageParam,
    );

    const result = await runDefinitionTurn(
      deps(createMessage),
      long,
      "noch was",
    );

    expect(result.kind).toBe("failed");
    // No request is made once the bound is reached.
    expect(createMessage).not.toHaveBeenCalled();
  });
});
