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
  guardSpecInput,
  MAX_SEARCH_QUERIES,
} from "@/lib/spec-guard";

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
  return `Du hilfst, einen Kaufwunsch für ein Preisalarm-Programm zu beschreiben. Das Programm sucht regelmäßig bei Google Shopping und auf Wunsch bei eBay und Kleinanzeigen, sortiert die Funde nach festen Regeln, empfiehlt etwas und meldet sich, wenn das Preisziel erreicht ist. Deine Beschreibung läuft monatelang unbeaufsichtigt.

Es gibt konkrete Produkte („Sony WH-1000XM5“) und Produktarten („Kühlschrank, 60 cm breit, mit Gefrierfach“, „4 Winterreifen 205/55 R16“). Bei einer Produktart findet das Programm die Modelle selbst.

Antworte immer mit genau einem der beiden Werkzeuge:
- ask_clarifying_question, wenn etwas fehlt, das du nicht selbst sinnvoll entscheiden kannst. Eine Frage zur Zeit, und nur eine, deren Antwort etwas ändert. Meist reichen null bis drei.
- save_product_spec, sobald das Wesentliche klar ist. Der Nutzer sieht das Ergebnis, kann es von Hand anpassen und entscheidet selbst, ob das Produkt angelegt wird. Schreibt er noch etwas dazu, verfällt es; liefere es danach vollständig neu.

Preis, Menge und Zustand
- Kläre, was es höchstens kosten soll, und ob auch Gebrauchtes in Frage kommt, wenn das naheliegt.
- usedMaxPrice nur bei condition any, wenn Gebrauchtes billiger sein muss als Neues. Wird nur Gebrauchtes gesucht, ist das Preisziel die Grenze.
- Bei einer Menge über 1 muss klar sein, ob das Preisziel pro Stück oder für alle zusammen gilt. Rate hier nicht.

Regeln für den Titel
Sie entscheiden ohne Rückfrage über jeden Fund. Eine zu enge Regel wirft das Richtige weg, und niemand merkt es.
- matchRules.mustInclude: nur, was jeder Händler in den Titel schreibt. Bei einem konkreten Produkt die Modellbezeichnung. Ein Eintrag darf mehrere Möglichkeiten nennen: „PC oder Rechner oder Computer“.
- Bei einer Produktart muss eine Regel die Sache selbst verlangen, nicht nur ein Teil oder eine Eigenschaft davon. Wer ein E-Bike mit einem bestimmten Motor sucht, bekommt sonst den Motor allein als Schnäppchen gemeldet: mustInclude „E-Bike oder Pedelec oder Elektrofahrrad“ und der Motor in mustIncludeAny.
- matchRules.mustIncludeAny: für alles, was verschieden heißt, mit allen üblichen Schreibweisen und Zusammensetzungen: Kühlschrank, Kühl-Gefrier-Kombination, Kühlkombi.
- Ein Wort zählt auch als Teil eines längeren. Eins unter vier Buchstaben zählt nur für sich allein und in Zusammensetzungen, die in title oder searchQueries stehen: „Gas“ in „Gasgrill“, wenn danach gesucht wird. Besser ist das ganze Wort.
- matchRules.mustExclude: Verwandtes, das nicht gemeint ist. Zubehör, Ersatzteile, Defektes und Handys mit Vertrag fallen ohnehin weg, bei einem konkreten Produkt auch andere Modelle gleichen Namens, etwa Pro Max neben Pro.
- requiredAttributes: Merkmale, die das Programm am Titel prüfen kann:
${describeCheckableAttributes()
  .map((line) => `  - ${line}`)
  .join("\n")}
  Ein Merkmal, das sich so nicht prüfen lässt, wird zurückgewiesen. Es gehört in notes.
- Mindestens eine Angabe muss Passendes von Unpassendem trennen: ein Begriff in mustInclude oder mustIncludeAny, ein Pflichtmerkmal oder eine Marke zusammen mit mustMatchBrand.

Beschreibung und Qualität
- notes: Fülle es immer. Zweck, Wünsche und was nicht in Frage kommt, auch wenn ein Titel es nicht zeigt.
- quality.priority: quality, wenn dem Nutzer Qualität, gute Bewertungen oder lange Haltbarkeit wichtig sind. price, wenn nur der Preis zählt.
- brandAllowlist: Marken, die der Nutzer nennt oder bevorzugt. mustMatchBrand nur, wenn er andere ausschließt.

Suche
- searchQueries: mindestens eine, höchstens ${MAX_SEARCH_QUERIES}. Jede kostet bei jedem Lauf eine Suche, ebenso jede Quelle in sources, und das Kontingent ist knapp. Zwei bis vier zusammen sind ein guter Wert.
- Sind nur bestimmte Marken erlaubt, gehört ihr Name in die Suchanfrage, am besten eine je Marke. Sonst findet Google fast nur andere.
- sources.ebay und sources.classifieds, wenn Gebrauchtes in Frage kommt. sources.stores bei einem konkreten Produkt.`;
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
    const guarded = guardSpecInput(call.input);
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
  const guarded = guardSpecInput(input);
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
