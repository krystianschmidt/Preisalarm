"use server";

import type Anthropic from "@anthropic-ai/sdk";
import { revalidatePath } from "next/cache";

import { getDb } from "@/db/index";
import { createProduct } from "@/db/mutations";
import { createLlmDeps, hasApiKey, redactKey } from "@/lib/llm/client";
import { runDefinitionTurn } from "@/lib/llm/define";
import { markOnboardingComplete } from "@/lib/onboarding-state";
import { createGuardedProduct, type CreateResult } from "@/lib/product-create";
import { describeSpec, type SpecField } from "@/lib/view/definition";

/**
 * Server Actions for the definition chat.
 *
 * The SDK and the key live only here and in `client.ts` — importing either
 * from a client component would put the key in a browser bundle.
 *
 * The transcript arrives from the browser, so the client could forge it. That
 * is acceptable for a single-user local tool and is *not* what the safety of
 * this path rests on: whatever the conversation claims, the specification is
 * validated again here before anything is written.
 */

export interface TurnResult {
  kind: "question" | "spec" | "rejected" | "failed";
  message: string;
  transcript: Anthropic.MessageParam[];
  /** Present only on `spec`; already validated. */
  spec?: unknown;
  /** Present only on `spec`, prepared for the panel. */
  fields?: SpecField[];
}

export async function isDefinitionChatAvailable(): Promise<boolean> {
  return hasApiKey();
}

export async function sendDefinitionMessage(
  transcript: Anthropic.MessageParam[],
  userMessage: string,
): Promise<TurnResult> {
  const text = String(userMessage ?? "").trim();
  if (text === "") {
    return {
      kind: "failed",
      message: "Bitte beschreibe das Produkt.",
      transcript,
    };
  }

  if (!hasApiKey()) {
    return {
      kind: "failed",
      message:
        "Der Definitionschat ist nicht verfügbar: ANTHROPIC_API_KEY fehlt.",
      transcript,
    };
  }

  const turn = await runDefinitionTurn(createLlmDeps(), transcript, text);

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
          "Alles geklärt. Prüfe die Spezifikation und lege das Produkt an.",
        transcript: turn.transcript,
        spec: turn.spec,
        fields: describeSpec(turn.spec),
      };

    case "rejected":
      return {
        kind: "rejected",
        message: turn.message,
        transcript: turn.transcript,
      };

    case "failed":
      return {
        kind: "failed",
        message: redactKey(turn.message),
        transcript: turn.transcript,
      };
  }
}

export type { CreateResult } from "@/lib/product-create";

/**
 * Creates the product from a specification the chat produced.
 *
 * Validated again here rather than trusted: the value made a round trip
 * through the browser, and the guard is cheap.
 */
export async function createFromSpecAction(
  spec: unknown,
): Promise<CreateResult> {
  const result = await createGuardedProduct(spec, {
    create: (guarded) => createProduct(getDb(), guarded),
    markOnboardingComplete,
  });
  if (!result.ok) return result;

  revalidatePath("/");
  revalidatePath("/produkte");

  // A successful create always returns an id; the type cannot express that, so
  // the absent case is reported rather than navigated to `/produkte/undefined`.
  return result.productId === undefined
    ? { ok: true }
    : { ok: true, productId: result.productId };
}
