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
import Anthropic from "@anthropic-ai/sdk";

import { DEFAULT_MODEL, type DefineDeps } from "./define";

export class AnthropicConfigError extends Error {
  constructor() {
    super(
      "Environment variable ANTHROPIC_API_KEY is not set. " +
        "Copy .env.example to .env and fill it in.",
    );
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
  return Boolean(env.ANTHROPIC_API_KEY?.trim());
}

/**
 * Strips anything that looks like the key from a message.
 *
 * The SDK is generally careful, but an error surfaced to a screen or a log is
 * exactly where a key ends up in a screenshot. Cheap insurance, same treatment
 * as `redactKey` for SerpApi and `redactTopic` for ntfy.
 */
export function redactKey(message: string, env: LlmEnv = process.env): string {
  const key = env.ANTHROPIC_API_KEY?.trim();
  if (!key) return message;
  return message.split(key).join("***");
}

/** Builds the injected dependency `runDefinitionTurn` expects. */
export function createLlmDeps(env: LlmEnv = process.env): DefineDeps {
  const key = env.ANTHROPIC_API_KEY?.trim();
  if (!key) throw new AnthropicConfigError();

  const client = new Anthropic({ apiKey: key });

  return {
    model: env.ANTHROPIC_MODEL?.trim() || DEFAULT_MODEL,
    createMessage: async (request) => {
      try {
        return await client.messages.create(request);
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        throw new Error(redactKey(detail, env));
      }
    },
  };
}
