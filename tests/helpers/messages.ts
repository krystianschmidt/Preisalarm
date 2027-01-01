import type Anthropic from "@anthropic-ai/sdk";

type Request = Anthropic.MessageCreateParamsNonStreaming;

/** An answer from the provider, as far as anything here reads one. */
export function reply(
  content: Anthropic.ContentBlock[],
  stopReason: Anthropic.StopReason,
): Anthropic.Message {
  return {
    id: "msg_test",
    type: "message",
    role: "assistant",
    model: "claude-opus-5-6",
    content,
    stop_reason: stopReason,
    stop_sequence: null,
    usage: { input_tokens: 0, output_tokens: 0 },
  } as unknown as Anthropic.Message;
}

export function text(value: string): Anthropic.ContentBlock {
  return { type: "text", text: value } as Anthropic.ContentBlock;
}

/** What the provider answers with a 400 when it stands in a schema. */
const UNSUPPORTED = [
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
  "multipleOf",
  "minLength",
  "maxLength",
  "maxItems",
  "nullable",
];

function assertAcceptable(schema: unknown): void {
  if (schema === null || typeof schema !== "object") return;
  if (!Array.isArray(schema)) {
    const refused = UNSUPPORTED.find((keyword) => keyword in schema);
    if (refused !== undefined) throw new Error(`400 schema: ${refused}`);
    if (
      "type" in schema &&
      schema.type === "object" &&
      !("additionalProperties" in schema && !schema.additionalProperties)
    ) {
      throw new Error("400 schema: additionalProperties must be false");
    }
  }
  Object.values(schema).forEach(assertAcceptable);
}

/**
 * Stands in for the provider where an answer has a fixed form: gives these one
 * after the other, as JSON or as the message they are. Refuses the schemas the
 * provider refuses.
 */
export function answering(...answers: readonly unknown[]) {
  const asked: Request[] = [];
  const createMessage = async (request: Request) => {
    assertAcceptable(request.output_config?.format);
    asked.push(request);

    const answer = answers[asked.length - 1];
    if (answer instanceof Error) throw answer;
    if (answer === undefined) throw new Error("asked once too often");
    return typeof answer === "object" && answer !== null && "content" in answer
      ? (answer as Anthropic.Message)
      : reply([text(JSON.stringify(answer))], "end_turn");
  };
  return { createMessage, asked };
}

/** What stands in the question, whatever the instructions say. */
export function questionIn(request: Request | undefined): string {
  const content = request?.messages[0]?.content;
  if (typeof content !== "string") throw new Error("no question");
  return content;
}
