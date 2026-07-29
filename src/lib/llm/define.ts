/**
 * The product definition conversation.
 *
 * The model is given exactly two tools and is *forced* to use one of them
 * (`tool_choice: "any"`): either it asks one question, or it delivers a
 * specification. Letting it answer in prose would reintroduce the thing the
 * two-tool design exists to remove — the difference between "asking" and
 * "done" would become a guess about text.
 *
 * The client is injected, like `search` in the pipeline and `fetch` in the
 * notifier. Tests drive this with a stub and issue no request; the suite has
 * never made a live provider call and must not start here.
 *
 * The model is **stateless**: every turn resends the whole conversation
 * including `tool_result` blocks, so cost grows with the square of the
 * exchange. `MAX_TURNS` bounds that and also catches a model asking in
 * circles.
 */
import type Anthropic from "@anthropic-ai/sdk";

import type { ProductSpec } from "@/lib/spec";

import { describeCheckableAttributes, guardProducedSpec } from "./guard";
import {
  ASK_CLARIFYING_QUESTION_TOOL,
  SAVE_PRODUCT_SPEC_TOOL,
} from "./toolSchema";

export const DEFAULT_MODEL = "claude-opus-5";

/**
 * Generous on purpose. Thinking is on by default on this model and
 * `max_tokens` caps thinking *plus* the response together — a tight budget
 * truncates the answer rather than the reasoning.
 */
export const MAX_TOKENS = 16000;

/**
 * Bounds the quadratic cost and catches non-convergence. Reaching it is
 * reported as a failure, never as "save what we have" — a specification the
 * user never finished is not one they agreed to.
 */
export const MAX_TURNS = 12;

export interface DefineDeps {
  /** Injected so tests never reach the network. */
  createMessage: (
    request: Anthropic.MessageCreateParamsNonStreaming,
  ) => Promise<Anthropic.Message>;
  model?: string;
}

/**
 * A discriminated union so no caller can read a question as a specification.
 *
 * `rejected` is deliberately distinct from `failed`: the first means the model
 * produced something unusable and can try again, the second that the provider
 * did not answer at all.
 */
export type DefineTurn =
  | { kind: "question"; question: string; transcript: Anthropic.MessageParam[] }
  | { kind: "spec"; spec: ProductSpec; transcript: Anthropic.MessageParam[] }
  | {
      kind: "rejected";
      message: string;
      fieldPaths: string[];
      transcript: Anthropic.MessageParam[];
    }
  | { kind: "failed"; message: string; transcript: Anthropic.MessageParam[] };

export function buildSystemPrompt(): string {
  return [
    "Du hilfst, ein Produkt für ein Preisalarm-Tool exakt zu definieren.",
    "",
    "Es gibt konkrete Produkte (z. B. „Sony WH-1000XM5“) und unscharfe",
    "Kategorien (z. B. „Winterreifen 205/55 R16, Marken Continental oder",
    "Michelin, 4 Stück“).",
    "",
    "Frage gezielt nach, solange Pflichtangaben fehlen oder mehrdeutig sind.",
    "Stelle immer nur EINE Frage zur Zeit.",
    "",
    "Regeln, die nicht verhandelbar sind:",
    "",
    `- requiredAttributes darf nur diese Schlüssel verwenden: ${describeCheckableAttributes()}.`,
    "  Andere Merkmale können nicht automatisch geprüft werden — ein Produkt",
    "  damit würde bei jedem Angebot nachfragen, ohne dass eine Antwort hilft.",
    "  Gehört ein Merkmal nicht dazu, nimm es in optionalAttributes auf oder",
    "  arbeite es in die Suchanfragen ein.",
    "- Höchstens 5 searchQueries, mindestens 1. Jede Anfrage wird bei jedem",
    "  Lauf verbraucht und das monatliche Kontingent ist knapp.",
    "- Bei einer Kategorie mit Menge > 1 muss geklärt sein, ob das Preisziel",
    "  pro Stück oder für den ganzen Satz gilt. Frage danach, rate nicht.",
    "",
    "Wenn alles geklärt ist, rufe save_product_spec auf.",
  ].join("\n");
}

/**
 * One turn of the conversation.
 *
 * `transcript` is everything so far; pass the returned transcript back in for
 * the next turn. The caller owns it — see the design note on why there is no
 * drafts table.
 */
export async function runDefinitionTurn(
  deps: DefineDeps,
  transcript: Anthropic.MessageParam[],
  userMessage: string,
): Promise<DefineTurn> {
  const next: Anthropic.MessageParam[] = [
    ...transcript,
    { role: "user", content: userMessage },
  ];

  if (next.length > MAX_TURNS * 2) {
    return {
      kind: "failed",
      message:
        "Das Gespräch führt zu keinem Ergebnis. Beschreibe das Produkt bitte " +
        "in einem Satz neu — mit Größe, Marke, Menge und Preisziel.",
      transcript,
    };
  }

  let response: Anthropic.Message;
  try {
    response = await deps.createMessage({
      model: deps.model ?? DEFAULT_MODEL,
      max_tokens: MAX_TOKENS,
      system: buildSystemPrompt(),
      messages: next,
      tools: [ASK_CLARIFYING_QUESTION_TOOL, SAVE_PRODUCT_SPEC_TOOL],
      // Forces one of the two tools. Anything else is a provider error rather
      // than an answer this code has to interpret.
      tool_choice: { type: "any" },
    });
  } catch (error) {
    return {
      kind: "failed",
      message: error instanceof Error ? error.message : String(error),
      // Returned unchanged, so a failed turn does not discard the conversation.
      transcript,
    };
  }

  // Checked before reading `content`: a declined request returns HTTP 200 with
  // an empty or partial content array, so indexing into it first would look
  // like "the model called no tool" and hide the real cause.
  if (response.stop_reason === "refusal") {
    return {
      kind: "failed",
      message:
        "Die Anfrage wurde abgelehnt. Formuliere die Produktbeschreibung bitte neu.",
      transcript,
    };
  }

  const call = response.content.find(
    (block): block is Anthropic.ToolUseBlock => block.type === "tool_use",
  );

  if (call === undefined) {
    return {
      kind: "failed",
      message:
        "Das Modell hat kein Werkzeug aufgerufen. Bitte erneut versuchen.",
      transcript,
    };
  }

  const withAnswer: Anthropic.MessageParam[] = [
    ...next,
    { role: "assistant", content: response.content },
  ];

  if (call.name === ASK_CLARIFYING_QUESTION_TOOL.name) {
    const question = readQuestion(call.input);
    if (question === null) {
      return {
        kind: "failed",
        message: "Die Rückfrage des Modells war nicht lesbar.",
        transcript,
      };
    }
    return { kind: "question", question, transcript: withAnswer };
  }

  if (call.name === SAVE_PRODUCT_SPEC_TOOL.name) {
    const guarded = guardProducedSpec(call.input);
    return guarded.ok
      ? { kind: "spec", spec: guarded.spec, transcript: withAnswer }
      : {
          kind: "rejected",
          message: guarded.message,
          fieldPaths: guarded.fieldPaths,
          transcript: withAnswer,
        };
  }

  return {
    kind: "failed",
    message: `Unbekanntes Werkzeug „${call.name}".`,
    transcript,
  };
}

function readQuestion(input: unknown): string | null {
  if (input === null || typeof input !== "object") return null;
  const value = (input as Record<string, unknown>)["question"];
  return typeof value === "string" && value.trim() !== "" ? value : null;
}
