/**
 * The conversation as it comes back from the browser.
 *
 * The model keeps nothing between two requests, so the browser holds the
 * conversation and hands it in again with every message. That makes it input
 * like any other, and it is sent on under this installation's key.
 *
 * What is let through is what `define.ts` can have produced. Above all no
 * `system` message, which would speak with this application's authority, and
 * no block that makes the provider fetch an address.
 */
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";

export type Transcript = Anthropic.MessageParam[];

const textBlock = z.object({ type: z.literal("text"), text: z.string() });

const userMessage = z.object({
  role: z.literal("user"),
  content: z.union([
    z.string(),
    z.array(
      z.discriminatedUnion("type", [
        textBlock,
        z.object({
          type: z.literal("tool_result"),
          tool_use_id: z.string(),
          content: z.string(),
        }),
      ]),
    ),
  ]),
});

const assistantMessage = z.object({
  role: z.literal("assistant"),
  content: z.array(
    z.discriminatedUnion("type", [
      textBlock,
      z.object({ type: z.literal("thinking") }),
      z.object({ type: z.literal("redacted_thinking") }),
      z.object({
        type: z.literal("tool_use"),
        id: z.string(),
        name: z.string(),
      }),
    ]),
  ),
});

const exchanges = z.array(z.tuple([userMessage, assistantMessage]));

/**
 * The conversation, or `null` when it is not one.
 *
 * Returns the value it was given, never the parsed copy: a parsed copy lacks
 * every field the schema does not name, and the provider refuses a history in
 * which anything changed.
 */
export function readTranscript(value: unknown): Transcript | null {
  if (!Array.isArray(value) || value.length % 2 !== 0) return null;

  const pairs = Array.from({ length: value.length / 2 }, (_, index) =>
    value.slice(index * 2, index * 2 + 2),
  );
  return exchanges.safeParse(pairs).success ? (value as Transcript) : null;
}
