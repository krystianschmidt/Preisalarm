/**
 * The assistant as the worker asks it.
 *
 * Whether it may be asked is looked up every time and not once at the start:
 * it can be switched off in the app at any moment, and the month's limit is
 * reached in the middle of a run. An assistant that may not be asked is no
 * failure. The rules go on without it, and the app says why.
 */
import type { AppDatabase } from "@/db/index";
import {
  readAssistant,
  recordUsage,
  type UsagePurpose,
} from "@/db/assistant-usage";
import type { Assistant } from "@/lib/assistant/ask";
import { readOffers, type OfferReader } from "@/lib/assistant/read-offers";
import { summarize, type Summarizer } from "@/lib/assistant/summarize";
import { connect, type LlmEnv } from "@/lib/llm/client";

type Connect = typeof connect;

export function createAssistant(
  db: AppDatabase,
  env: LlmEnv = process.env,
  /** Injected by the tests, which must not reach the network. */
  open: Connect = connect,
): { read: OfferReader; summarize: Summarizer } {
  const look = () => readAssistant(db, env);

  function current(purpose: UsagePurpose): Assistant | null {
    const { state, setting } = look();
    if (state !== "ready") return null;
    return {
      level: setting.level,
      mayGoOn: () => look().state === "ready",
      createMessage: open(env, {
        onUsage: (usage) => recordUsage(db, purpose, usage),
      }),
    };
  }

  return {
    read: async (request) => {
      const assistant = current("offers");
      return assistant === null
        ? { readings: new Map(), problem: null }
        : readOffers(assistant, request);
    },
    summarize: async (name, material) => {
      const assistant = current("reports");
      return assistant === null ? null : summarize(assistant, name, material);
    },
  };
}
