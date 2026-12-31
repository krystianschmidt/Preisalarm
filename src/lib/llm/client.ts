/**
 * The one place the Anthropic SDK is constructed and the key is read.
 *
 * **Server only.** Importing this from a client component would put the key in
 * a browser bundle, which is the same as publishing it. Nothing here is
 * exported to anything that renders.
 *
 * `define.ts` never sees a key — it takes an injected `createMessage`. That is
 * what lets the whole conversation be tested without a provider, and it is why
 * this file is small enough to read in one go.
 */
import Anthropic, { type ClientOptions } from "@anthropic-ai/sdk";

import { isConfigured } from "@/lib/config";
import { describeTransportError } from "@/lib/http";
import { redact } from "@/lib/redact";

import { DEFAULT_MODEL, type DefineDeps } from "./define";

/**
 * Per attempt, and there are two. Enough for a model that thinks before it
 * answers; the SDK's own ten minutes would leave a person looking at a
 * disabled input for half an hour.
 */
const TIMEOUT_MS = 120_000;

export class AnthropicConfigError extends Error {
  constructor() {
    super("ANTHROPIC_API_KEY ist nicht gesetzt. Vorlage: .env.example.");
    this.name = new.target.name;
  }
}

export interface LlmEnv {
  ANTHROPIC_API_KEY?: string | undefined;
  ANTHROPIC_MODEL?: string | undefined;
  // Index signature so `process.env` is assignable: TypeScript treats an
  // all-optional interface as a weak type and rejects it otherwise.
  [key: string]: string | undefined;
}

export function hasApiKey(env: LlmEnv = process.env): boolean {
  return isConfigured(env, "ANTHROPIC_API_KEY");
}

/** What the user can do about it, where the status alone says so. */
const HINTS = new Map<number | undefined, string>([
  [401, "ANTHROPIC_API_KEY prüfen."],
  [404, "ANTHROPIC_MODEL prüfen."],
  [429, "Kurz warten und erneut senden."],
  [529, "Kurz warten und erneut senden."],
]);

/**
 * Keeps the provider's own words, because often only they name the cause: an
 * account without credit is an ordinary 400.
 */
function describeFailure(error: unknown): string {
  if (error instanceof Anthropic.APIConnectionTimeoutError) {
    return "Anthropic hat nicht rechtzeitig geantwortet. Bitte erneut senden.";
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return `Anthropic ist nicht erreichbar: ${describeTransportError(error.cause ?? error)}`;
  }
  if (error instanceof Anthropic.APIError) {
    const hint = HINTS.get(error.status);
    const reason = `Anthropic meldet einen Fehler: ${error.message}`;
    return hint === undefined ? reason : `${hint} ${reason}`;
  }
  return error instanceof Error ? error.message : String(error);
}

/** Builds the injected dependency `runDefinitionTurn` expects. */
export function createLlmDeps(
  env: LlmEnv = process.env,
  /** Injected by the tests, which must not reach the network. */
  options: Pick<ClientOptions, "fetch" | "maxRetries"> = {},
): DefineDeps {
  const key = env.ANTHROPIC_API_KEY?.trim();
  if (!key) throw new AnthropicConfigError();

  const client = new Anthropic({
    timeout: TIMEOUT_MS,
    maxRetries: 1,
    ...options,
    apiKey: key,
  });

  return {
    model: env.ANTHROPIC_MODEL?.trim() || DEFAULT_MODEL,
    createMessage: async (request) => {
      try {
        return await client.messages.create(request);
      } catch (error) {
        // An error on a screen or in a log is where a key ends up in a
        // screenshot. No `cause` either, for the same reason.
        throw new Error(redact(describeFailure(error), key));
      }
    },
  };
}
