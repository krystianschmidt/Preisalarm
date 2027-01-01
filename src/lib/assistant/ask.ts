/**
 * One question to the assistant, with a fixed form of answer.
 *
 * No conversation and no tools: everything it needs stands in the question, and
 * the provider holds the answer to the schema.
 */
import type Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";

import { MODEL_OF, type Level } from "./levels";

export interface Assistant {
  level: Level;
  /**
   * Asked before every further request of the same task: one product can take
   * several, and the month's limit may be reached by the first.
   */
  mayGoOn?: () => boolean;
  /** Injected, so the tests never reach the network. */
  createMessage: (
    request: Anthropic.MessageCreateParamsNonStreaming,
  ) => Promise<Anthropic.Message>;
}

/** Thinking and answer together. A cut-off answer is not used at all. */
const MAX_TOKENS = 16_000;

export async function ask<T>(
  { level, createMessage }: Assistant,
  question: { system: string; content: string; answer: z.ZodType<T> },
): Promise<T> {
  const { model, effort } = MODEL_OF[level];
  const response = await createMessage({
    model,
    max_tokens: MAX_TOKENS,
    output_config: { effort, format: zodOutputFormat(question.answer) },
    system: question.system,
    messages: [{ role: "user", content: question.content }],
  });

  // Before the content: a refusal arrives as a success without one, and an
  // answer that was cut off may still parse.
  if (response.stop_reason === "refusal") {
    throw new Error("Die Anfrage wurde abgelehnt.");
  }
  if (response.stop_reason !== "end_turn") {
    throw new Error(`Die Antwort ist unvollständig (${response.stop_reason}).`);
  }

  const text = response.content
    .flatMap((block) => (block.type === "text" ? [block.text] : []))
    .at(-1);
  try {
    return question.answer.parse(JSON.parse(text ?? ""));
  } catch {
    throw new Error("Die Antwort ist nicht lesbar.");
  }
}
