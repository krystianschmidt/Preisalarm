"use server";

import { recordUsage } from "@/db/assistant-usage";
import { getDb } from "@/db/index";
import { createProduct, requestSearch } from "@/db/mutations";
import { refreshAfter } from "@/lib/actions";
import { createLlmDeps, hasApiKey } from "@/lib/llm/client";
import { runDefinitionTurn } from "@/lib/llm/define";
import { readTranscript, type Transcript } from "@/lib/llm/transcript";
import { markOnboardingComplete } from "@/lib/onboarding-state";
import { createGuardedProduct, type CreateResult } from "@/lib/product-create";
import type { ProductSpec } from "@/lib/spec";
import {
  readSpecForm,
  toNewSpec,
  toSpecForm,
  type SpecForm,
} from "@/lib/spec-form";
import { describeProposal } from "@/lib/view/definition";
import type { SpecEntry } from "@/lib/view/spec-entries";

/**
 * Server Actions for a new product, from the chat or from the form.
 *
 * The SDK and the key live only here and in `client.ts` — importing either
 * from a client component would put the key in a browser bundle.
 *
 * The browser holds the conversation, so it could hand in any other. What it
 * hands in must at least be a conversation this chat can have had, and
 * whatever was said in it, the specification is validated again before
 * anything is written.
 */

/** A failed turn changed nothing, so it has no conversation to go on with. */
export type TurnResult =
  | {
      kind: "question" | "rejected";
      message: string;
      transcript: Transcript;
    }
  | {
      kind: "spec";
      message: string;
      transcript: Transcript;
      /** Already validated. */
      spec: ProductSpec;
      /** The same, prepared for the panel. */
      fields: SpecEntry[];
      /** And for whoever wants to change something about it by hand. */
      form: SpecForm;
    }
  | { kind: "failed"; message: string };

/** Far beyond any description of a product; a pasted page is not one. */
const MAX_MESSAGE_LENGTH = 4000;

function failed(message: string): TurnResult {
  return { kind: "failed", message };
}

export async function sendDefinitionMessage(
  transcript: unknown,
  userMessage: unknown,
): Promise<TurnResult> {
  const text = typeof userMessage === "string" ? userMessage.trim() : "";
  if (text === "") return failed("Bitte beschreibe das Produkt.");
  if (text.length > MAX_MESSAGE_LENGTH) {
    return failed(
      `Die Nachricht ist zu lang — höchstens ${MAX_MESSAGE_LENGTH} Zeichen.`,
    );
  }

  const conversation = readTranscript(transcript);
  if (conversation === null) {
    return failed(
      "Das bisherige Gespräch ist nicht lesbar. Lade die Seite neu und beginne von vorn.",
    );
  }

  if (!hasApiKey()) {
    return failed(
      "Der Definitionschat ist nicht verfügbar: ANTHROPIC_API_KEY fehlt.",
    );
  }

  const llm = createLlmDeps(process.env, {
    onUsage: (usage) => recordUsage(getDb(), "chat", usage),
  });
  const turn = await runDefinitionTurn(llm, conversation, text);

  switch (turn.kind) {
    case "question":
      return {
        kind: "question",
        message: turn.question,
        transcript: turn.transcript,
      };

    case "spec":
      return {
        kind: "spec",
        message:
          "So würde ich suchen. Schau es dir an, passe etwas an oder leg es gleich an.",
        transcript: turn.transcript,
        spec: turn.spec,
        fields: describeProposal(turn.spec),
        form: toSpecForm(turn.spec),
      };

    case "rejected":
      return {
        kind: "rejected",
        // The model is told why with the user's next message, so there has to
        // be one.
        message: `${turn.message} Schreib, wie es weitergehen soll — oder einfach „bitte anpassen“.`,
        transcript: turn.transcript,
      };

    case "failed":
      return turn;
  }
}

/**
 * Creates the product from a specification the chat produced.
 *
 * Validated again here rather than trusted: the value made a round trip
 * through the browser, and the guard is cheap.
 */
export async function createFromSpecAction(
  spec: unknown,
): Promise<CreateResult> {
  return create(spec);
}

export async function createFromFormAction(
  form: unknown,
): Promise<CreateResult> {
  const read = readSpecForm(form);
  return read.ok ? create(toNewSpec(read)) : read;
}

async function create(spec: unknown): Promise<CreateResult> {
  return refreshAfter(
    await createGuardedProduct(spec, {
      create: (guarded) => {
        const created = createProduct(getDb(), guarded);
        // Searched right away. Until the next morning nobody could tell
        // whether the description finds the right thing.
        if (created.ok) requestSearch(getDb(), created.productId);
        return created;
      },
      markOnboardingComplete,
    }),
  );
}
