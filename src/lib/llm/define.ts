/**
 * The product definition conversation.
 *
 * The model has two tools: one asks a question, one delivers a specification.
 * **Only the second can end the conversation.** That is what the design is
 * for — whether the model is still asking or done is never a guess about text.
 * It is told to answer through a tool every time, but it cannot be forced to:
 * current models refuse a request that tries. An answer in plain text is
 * therefore simply something said to the user.
 *
 * The client is injected, like `search` in the pipeline and `fetch` in the
 * notifier. Tests drive this with a stub and issue no request; the suite has
 * never made a live provider call and must not start here.
 *
 * The model is **stateless**: every turn resends the whole conversation, so
 * cost grows with the square of the exchange. `MAX_TURNS` bounds that and also
 * catches a model asking in circles. The history is only ever appended to —
 * the model's reasoning in it stops being valid when anything before it
 * changes, and the request is then refused.
 */
import type Anthropic from "@anthropic-ai/sdk";

import type { ProductSpec } from "@/lib/spec";

import {
  describeCheckableAttributes,
  guardProducedSpec,
  MAX_SEARCH_QUERIES,
} from "./guard";
import {
  ASK_CLARIFYING_QUESTION_TOOL,
  SAVE_PRODUCT_SPEC_TOOL,
} from "./toolSchema";
import type { Transcript } from "./transcript";

export const DEFAULT_MODEL = "claude-opus-5-6";

/**
 * Generous on purpose. The model always thinks first, and `max_tokens` caps
 * thinking *plus* the response together — a tight budget truncates the answer
 * rather than the reasoning.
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
 * produced something unusable and can try again, the second that there was no
 * usable answer at all. A failed turn carries no transcript because it adds
 * nothing to one — the caller goes on with the conversation it has.
 */
export type DefineTurn =
  | { kind: "question"; question: string; transcript: Transcript }
  | { kind: "spec"; spec: ProductSpec; transcript: Transcript }
  | {
      kind: "rejected";
      message: string;
      fieldPaths: string[];
      transcript: Transcript;
    }
  | { kind: "failed"; message: string };

export function buildSystemPrompt(): string {
  return [
    "Du hilfst, ein Produkt für ein Preisalarm-Programm genau zu beschreiben.",
    "Das Programm sucht regelmäßig bei Google Shopping danach, prüft jedes",
    "gefundene Angebot nach festen Regeln und meldet, wenn das Preisziel",
    "erreicht ist. Deine Beschreibung läuft monatelang unbeaufsichtigt.",
    "",
    "Es gibt konkrete Produkte (z. B. „Sony WH-1000XM5“) und Kategorien",
    "(z. B. „Winterreifen 205/55 R16, Marken Continental oder Michelin,",
    "4 Stück“).",
    "",
    "Antworte immer mit genau einem der beiden Werkzeuge:",
    "- ask_clarifying_question, solange eine Angabe fehlt oder mehrdeutig ist.",
    "  Stelle nur eine Frage zur Zeit.",
    "- save_product_spec, sobald alles geklärt ist. Der Nutzer sieht das",
    "  Ergebnis und entscheidet selbst, ob das Produkt angelegt wird. Schreibt",
    "  er noch etwas dazu, verfällt es — liefere es danach vollständig neu.",
    "",
    "Regeln, die nicht verhandelbar sind:",
    "",
    "- Rate nicht. Bei einer Menge über 1 muss geklärt sein, ob das Preisziel",
    "  pro Stück oder für alle zusammen gilt.",
    "- requiredAttributes kennt nur diese Merkmale und Werte:",
    ...describeCheckableAttributes().map((line) => `  - ${line}`),
    "  Alles andere weist das Programm zurück, weil es sich nicht prüfen",
    "  lässt. Ist ein anderes Merkmal entscheidend, nimm das Wort, das Händler",
    "  dafür in den Titel schreiben, in matchRules.mustInclude auf. Ist es nur",
    "  ein Wunsch, gehört es in optionalAttributes.",
    "- Mindestens eine Angabe muss passende von unpassenden Angeboten trennen:",
    "  ein Pflichtmerkmal, ein Begriff in matchRules.mustInclude oder eine",
    "  Marke zusammen mit matchRules.mustMatchBrand. Bei einem konkreten",
    "  Produkt ist das die Modellnummer.",
    `- Höchstens ${MAX_SEARCH_QUERIES} searchQueries, mindestens eine. Jede kostet bei jedem Lauf`,
    "  eine Suche, und das monatliche Kontingent ist knapp.",
    "  Ist eine Marke Pflicht, gehört ihr Name in die Suchanfrage, am besten",
    "  eine Anfrage je Marke. Ohne ihn findet Google fast nur andere Marken.",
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
  transcript: Transcript,
  userMessage: string,
): Promise<DefineTurn> {
  const next: Transcript = [
    ...transcript,
    { role: "user", content: toUserContent(transcript, userMessage) },
  ];

  if (next.length > MAX_TURNS * 2) {
    return {
      kind: "failed",
      message:
        "Das Gespräch führt zu keinem Ergebnis. Lade die Seite neu und " +
        "beschreibe das Produkt in einem Satz — mit Größe, Marke, Menge und " +
        "Preisziel.",
    };
  }

  let response: Anthropic.Message;
  try {
    response = await deps.createMessage({
      model: deps.model ?? DEFAULT_MODEL,
      max_tokens: MAX_TOKENS,
      // Stated because the default differs from model to model.
      output_config: { effort: "medium" },
      system: buildSystemPrompt(),
      messages: next,
      tools: [ASK_CLARIFYING_QUESTION_TOOL, SAVE_PRODUCT_SPEC_TOOL],
      // At most one call, because there is one user to answer it.
      tool_choice: { type: "auto", disable_parallel_tool_use: true },
    });
  } catch (error) {
    return {
      kind: "failed",
      message: error instanceof Error ? error.message : String(error),
    };
  }

  // Decided by the stop reason, before reading `content`. A declined request
  // is HTTP 200 with little or no content, and an answer that was cut off can
  // hold a tool call that still parses — a specification missing its last
  // fields, which would be offered as if it were complete.
  if (response.stop_reason === "refusal") {
    return {
      kind: "failed",
      message:
        "Die Anfrage wurde abgelehnt. Formuliere die Produktbeschreibung bitte neu.",
    };
  }
  if (
    response.stop_reason !== "tool_use" &&
    response.stop_reason !== "end_turn"
  ) {
    return {
      kind: "failed",
      message: `Die Antwort ist unvollständig (${response.stop_reason}). Bitte erneut senden.`,
    };
  }

  const answered: Transcript = [
    ...next,
    { role: "assistant", content: response.content },
  ];
  const call = response.content.find((block) => block.type === "tool_use");

  if (call?.name === SAVE_PRODUCT_SPEC_TOOL.name) {
    const guarded = guardProducedSpec(call.input);
    return guarded.ok
      ? { kind: "spec", spec: guarded.spec, transcript: answered }
      : {
          kind: "rejected",
          message: guarded.message,
          fieldPaths: guarded.fieldPaths,
          transcript: answered,
        };
  }

  if (call !== undefined && call.name !== ASK_CLARIFYING_QUESTION_TOOL.name) {
    return { kind: "failed", message: `Unbekanntes Werkzeug „${call.name}“.` };
  }

  const question =
    call === undefined ? readText(response.content) : readQuestion(call.input);

  return question === null
    ? {
        kind: "failed",
        message: "Die Antwort des Modells war leer. Bitte erneut senden.",
      }
    : { kind: "question", question, transcript: answered };
}

/**
 * What the user typed, as the provider needs to receive it.
 *
 * A tool call has to be answered in the very next message, or the provider
 * refuses the conversation. For a question the answer *is* what the user
 * typed. A specification is answered with what became of it, and the user's
 * words follow.
 */
function toUserContent(
  transcript: Readonly<Transcript>,
  userMessage: string,
): Anthropic.UserMessageParam["content"] {
  const last = transcript.at(-1);
  const open =
    last?.role === "assistant" && Array.isArray(last.content)
      ? last.content.filter((block) => block.type === "tool_use")
      : [];

  if (open.length === 0) return userMessage;

  const isQuestion = (call: Anthropic.ToolUseBlockParam) =>
    call.name === ASK_CLARIFYING_QUESTION_TOOL.name;

  return [
    ...open.map((call): Anthropic.ToolResultBlockParam => ({
      type: "tool_result",
      tool_use_id: call.id,
      ...(isQuestion(call)
        ? { content: userMessage }
        : describeOutcome(call.input)),
    })),
    ...(open.every(isQuestion)
      ? []
      : [{ type: "text" as const, text: userMessage }]),
  ];
}

/** What became of a specification, told to the model that produced it. */
function describeOutcome(
  input: unknown,
): Pick<Anthropic.ToolResultBlockParam, "content" | "is_error"> {
  const guarded = guardProducedSpec(input);
  return guarded.ok
    ? { content: "Dem Nutzer gezeigt, noch nicht angelegt." }
    : {
        // The message names fields as the user knows them; the paths name them
        // as the tool does.
        content: `Zurückgewiesen (${guarded.fieldPaths.join(", ")}): ${guarded.message}`,
        is_error: true,
      };
}

function readQuestion(input: unknown): string | null {
  if (input === null || typeof input !== "object") return null;
  const value = (input as Record<string, unknown>)["question"];
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function readText(content: readonly Anthropic.ContentBlock[]): string | null {
  const text = content
    .flatMap((block) => (block.type === "text" ? [block.text] : []))
    .join("\n")
    .trim();
  return text === "" ? null : text;
}
