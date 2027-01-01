import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";

import {
  buildSystemPrompt,
  MAX_TOKENS,
  MAX_TURNS,
  runDefinitionTurn,
  type DefineDeps,
  type DefineTurn,
} from "../../src/lib/llm/define";
import { readTranscript } from "../../src/lib/llm/transcript";
import { MATCHED_ATTRIBUTE_KEYS } from "../../src/lib/match/attributes";
import { MAX_SEARCH_QUERIES } from "../../src/lib/spec-guard";
import { reply as replyWith, text } from "../helpers/messages";

/**
 * Every test drives an injected stub. Nothing here reaches a provider — the
 * suite has never made a live call and must not start with the one dependency
 * that bills per token.
 */
const reply = (
  content: Anthropic.ContentBlock[],
  stopReason: Anthropic.StopReason = "tool_use",
) => replyWith(content, stopReason);

function toolCall(
  name: string,
  input: unknown,
  id = "toolu_1",
): Anthropic.ContentBlock {
  return { type: "tool_use", id, name, input } as Anthropic.ContentBlock;
}

const question = (value: string, id?: string) =>
  toolCall("ask_clarifying_question", { question: value }, id);

function deps(createMessage: DefineDeps["createMessage"]): DefineDeps {
  return { createMessage };
}

/** One turn against a provider that gives this one answer. */
function turn(
  response: Anthropic.Message,
  prior: Anthropic.MessageParam[] = [],
  message = "Winterreifen",
): Promise<DefineTurn> {
  return runDefinitionTurn(
    deps(async () => response),
    prior,
    message,
  );
}

/** The conversation to go on with. A failed turn has none. */
function transcriptOf(result: DefineTurn): Anthropic.MessageParam[] {
  if (result.kind === "failed") throw new Error(result.message);
  return result.transcript;
}

/**
 * Refuses what the real API refuses: a tool call whose result does not come
 * first in the very next message.
 */
function assertAnswered(messages: Anthropic.MessageParam[]): void {
  messages.forEach((message, index) => {
    if (message.role !== "assistant" || typeof message.content === "string") {
      return;
    }
    const calls = message.content.filter((block) => block.type === "tool_use");
    const next = messages[index + 1]?.content;
    calls.forEach((call, position) => {
      const block = Array.isArray(next) ? next[position] : undefined;
      if (block?.type !== "tool_result" || block.tool_use_id !== call.id) {
        throw new Error(
          `400 tool_use ids were found without tool_result blocks: ${call.id}`,
        );
      }
    });
  });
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

const UNCHECKABLE_SPEC = {
  ...VALID_SPEC,
  requiredAttributes: { farbe: "schwarz" },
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

  it("says which values are understood, not only which keys", () => {
    // „season: Winterzeit" has a matcher and still checks nothing.
    const prompt = buildSystemPrompt();

    for (const value of ["205/55 R16", "summer", "winter", "all"]) {
      expect(prompt).toContain(value);
    }
  });

  it("says why a rule may be too narrow", () => {
    // The model's own mistake, and the one nobody notices: „Rad“ required
    // while bicycles are searched for.
    const prompt = buildSystemPrompt();
    expect(prompt).toContain("unter vier Buchstaben");
    expect(prompt).toContain("mustIncludeAny");
  });

  it("knows where else to look, and that each of them costs a search", () => {
    const prompt = buildSystemPrompt();
    for (const source of ["ebay", "classifieds", "stores"]) {
      expect(prompt).toContain(`sources.${source}`);
    }
    expect(prompt).toContain("das Kontingent ist knapp");
  });

  it("states the per-unit versus per-set question", () => {
    expect(buildSystemPrompt()).toContain("pro Stück");
  });

  it("states the query limit the guard enforces", () => {
    expect(buildSystemPrompt()).toContain(String(MAX_SEARCH_QUERIES));
  });

  it("asks for a required brand in the search itself", () => {
    // Of forty real offers for a search without one, 37 were other brands.
    expect(buildSystemPrompt()).toContain("eine je Marke");
  });
});

describe("the request the model receives", () => {
  function capture() {
    return vi.fn<DefineDeps["createMessage"]>(async () =>
      reply([question("Welche Größe?")]),
    );
  }

  it("offers both tools and leaves the choice to the model", async () => {
    // Forcing a tool is refused by every current model with a 400.
    const createMessage = capture();

    await runDefinitionTurn(deps(createMessage), [], "Winterreifen");

    const request = createMessage.mock.calls[0]![0];
    expect(request.tools).toHaveLength(2);
    expect(request.tool_choice).toEqual({
      type: "auto",
      disable_parallel_tool_use: true,
    });
  });

  it("states the effort instead of inheriting a default that moved", async () => {
    const createMessage = capture();

    await runDefinitionTurn(deps(createMessage), [], "x");

    expect(createMessage.mock.calls[0]![0].output_config).toEqual({
      effort: "medium",
    });
  });

  it("sends none of the settings current models refuse", async () => {
    const createMessage = capture();

    await runDefinitionTurn(deps(createMessage), [], "x");

    const request = createMessage.mock.calls[0]![0];
    for (const key of ["thinking", "temperature", "top_p", "top_k"]) {
      expect(request).not.toHaveProperty(key);
    }
  });

  it("sets a generous max_tokens, which caps thinking and answer together", async () => {
    const createMessage = capture();

    await runDefinitionTurn(deps(createMessage), [], "x");

    expect(createMessage.mock.calls[0]![0].max_tokens).toBe(MAX_TOKENS);
  });

  it("resends the whole conversation — the model is stateless", async () => {
    const createMessage = capture();
    const prior: Anthropic.MessageParam[] = [
      { role: "user", content: "Winterreifen" },
      { role: "assistant", content: [{ type: "text", text: "…" }] },
    ];

    await runDefinitionTurn(deps(createMessage), prior, "205/55 R16");

    const { messages } = createMessage.mock.calls[0]![0];
    expect(messages).toHaveLength(3);
    // Unchanged down to the object: an edited history is refused, because the
    // reasoning blocks in it are only valid in the conversation they came from.
    expect(messages[0]).toBe(prior[0]);
    expect(messages[1]).toBe(prior[1]);
  });
});

describe("answering what the model asked", () => {
  it("sends the user's words as the result of the open question", async () => {
    // The question arrived as a tool call. A plain message in reply leaves the
    // call unanswered, and the provider refuses the whole conversation.
    const first = await turn(reply([question("Welche Größe?", "toolu_a")]));
    const second = await turn(
      reply([question("Welche Marken?", "toolu_b")]),
      transcriptOf(first),
      "205/55 R16",
    );

    const [, , answer] = transcriptOf(second);
    expect(answer).toEqual({
      role: "user",
      content: [
        {
          type: "tool_result",
          tool_use_id: "toolu_a",
          content: "205/55 R16",
        },
      ],
    });
  });

  it("gives a refused specification back as an error, with the reason", async () => {
    const refused = await turn(
      reply([toolCall("save_product_spec", UNCHECKABLE_SPEC)]),
    );
    const next = await turn(
      reply([question("?", "toolu_2")]),
      transcriptOf(refused),
      "Dann ohne Farbe",
    );

    const answer = transcriptOf(next)[2]!;
    expect(answer.content).toEqual([
      expect.objectContaining({
        type: "tool_result",
        tool_use_id: "toolu_1",
        is_error: true,
        content: expect.stringContaining("requiredAttributes.farbe"),
      }),
      { type: "text", text: "Dann ohne Farbe" },
    ]);
  });

  it("lets the user change an accepted specification", async () => {
    const offered = await turn(
      reply([toolCall("save_product_spec", VALID_SPEC)]),
    );
    const next = await turn(
      reply([question("?", "toolu_2")]),
      transcriptOf(offered),
      "Doch nur zwei Stück",
    );

    const answer = transcriptOf(next)[2]!;
    expect(answer.content).toEqual([
      expect.objectContaining({ type: "tool_result", tool_use_id: "toolu_1" }),
      { type: "text", text: "Doch nur zwei Stück" },
    ]);
    // Being changed is not having been wrong.
    expect(answer.content[0]).not.toHaveProperty("is_error");
  });

  it("holds a whole conversation the provider would accept", async () => {
    const answers = [
      reply([question("Welche Größe?", "toolu_1")]),
      reply([toolCall("save_product_spec", UNCHECKABLE_SPEC, "toolu_2")]),
      reply([text("Soll die Farbe wegfallen?")], "end_turn"),
      reply([toolCall("save_product_spec", VALID_SPEC, "toolu_3")]),
      reply([toolCall("save_product_spec", VALID_SPEC, "toolu_4")]),
    ];
    const provider = deps(async ({ messages }) => {
      assertAnswered(messages);
      return answers.shift()!;
    });

    let transcript: Anthropic.MessageParam[] = [];
    const kinds: string[] = [];
    for (const message of ["Reifen", "205/55", "Wie?", "Ja", "Doch zwei"]) {
      const result = await runDefinitionTurn(provider, transcript, message);
      transcript = transcriptOf(result);
      kinds.push(result.kind);
      // What goes out to the browser has to be accepted when it comes back.
      expect(readTranscript(JSON.parse(JSON.stringify(transcript)))).toEqual(
        transcript,
      );
    }

    expect(kinds).toEqual(["question", "rejected", "question", "spec", "spec"]);
  });
});

describe("a clarifying question", () => {
  it("is surfaced with the transcript to continue from", async () => {
    const result = await turn(reply([question("Welche Marken?")]));

    expect(result.kind).toBe("question");
    if (result.kind === "question") {
      expect(result.question).toBe("Welche Marken?");
      // User turn plus assistant turn, so the next call continues the thread.
      expect(result.transcript).toHaveLength(2);
    }
  });

  it("may arrive as plain text", async () => {
    // Only the tool delivers a specification, so text can never be mistaken
    // for „done": it is the model talking to the user.
    const result = await turn(
      reply([text("Für welches Auto sind die Reifen?")], "end_turn"),
    );

    expect(result).toMatchObject({
      kind: "question",
      question: "Für welches Auto sind die Reifen?",
    });
  });

  it("keeps the model's reasoning exactly as it came", async () => {
    // A thinking block that was changed, or dropped for being empty, makes the
    // next request a 400.
    const thinking = {
      type: "thinking",
      thinking: "",
      signature: "EqQBCgIYAhIM",
    } as Anthropic.ContentBlock;

    const result = await turn(reply([thinking, question("Welche Marken?")]));

    expect(transcriptOf(result)[1]).toEqual({
      role: "assistant",
      content: [thinking, question("Welche Marken?")],
    });
  });

  it("fails rather than showing an unreadable question", async () => {
    const result = await turn(reply([toolCall("ask_clarifying_question", {})]));

    expect(result.kind).toBe("failed");
  });
});

describe("a produced specification", () => {
  it("comes back validated", async () => {
    const result = await turn(
      reply([toolCall("save_product_spec", VALID_SPEC)]),
    );

    expect(result.kind).toBe("spec");
    if (result.kind === "spec") expect(result.spec.quantity).toBe(4);
  });

  it("is rejected — not failed — when the guard refuses it", async () => {
    // Two different outcomes on purpose: `rejected` means the model produced
    // something unusable and can try again; `failed` means the provider did
    // not answer at all.
    const result = await turn(
      reply([toolCall("save_product_spec", UNCHECKABLE_SPEC)]),
    );

    expect(result.kind).toBe("rejected");
    if (result.kind === "rejected") expect(result.message).toContain("farbe");
  });
});

describe("when there is no usable answer", () => {
  it("reports what the provider said", async () => {
    const result = await runDefinitionTurn(
      deps(async () => {
        throw new Error("503 Service Unavailable");
      }),
      [],
      "205/55 R16",
    );

    // No transcript in the result: nothing was added, so the caller keeps the
    // conversation it already has.
    expect(result).toEqual({
      kind: "failed",
      message: "503 Service Unavailable",
    });
  });

  it("treats a declined request as a failure, not as a missing tool call", async () => {
    // A refusal returns HTTP 200 with empty content. Reading content first
    // would report "no tool called" and hide the real cause.
    const result = await turn(reply([], "refusal"));

    expect(result.kind).toBe("failed");
    if (result.kind === "failed") expect(result.message).toContain("abgelehnt");
  });

  it.each<Anthropic.StopReason>([
    "max_tokens",
    "refusal",
    "schema_enforcement_failed",
    "model_context_window_exceeded",
  ])("does not act on a tool call cut off by %s", async (stopReason) => {
    // A cut-off call can still parse. Here the price target is missing, and
    // the product would be created without ever sending an alert.
    const { priceThreshold: _cutOff, ...rest } = VALID_SPEC;

    const result = await turn(
      reply([toolCall("save_product_spec", rest)], stopReason),
    );

    expect(result.kind).toBe("failed");
  });

  it("fails when there is neither a tool call nor any text", async () => {
    expect((await turn(reply([], "end_turn"))).kind).toBe("failed");
    expect((await turn(reply([text("  ")], "end_turn"))).kind).toBe("failed");
  });

  it("fails on a tool it does not know", async () => {
    const result = await turn(reply([toolCall("delete_everything", {})]));

    expect(result.kind).toBe("failed");
  });
});

describe("a conversation that does not converge", () => {
  it("stops instead of saving what was collected", async () => {
    const createMessage = vi.fn<DefineDeps["createMessage"]>(async () =>
      reply([question("Und?")]),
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
