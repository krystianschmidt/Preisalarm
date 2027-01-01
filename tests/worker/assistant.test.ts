import type Anthropic from "@anthropic-ai/sdk";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { recordUsage, selectSpending } from "../../src/db/assistant-usage";
import { writeSetting } from "../../src/db/settings";
import { MODEL_OF } from "../../src/lib/assistant/levels";
import type { ReadRequest } from "../../src/lib/assistant/read-offers";
import type { Material } from "../../src/lib/assistant/summarize";
import { connect } from "../../src/lib/llm/client";
import { validateSpec } from "../../src/lib/spec";
import { createAssistant } from "../../src/worker/assistant";
import { createTempDatabase, type TempDatabase } from "../db/helpers";
import { aReading } from "../helpers/finds";
import { reply, text } from "../helpers/messages";

const KEY = { ANTHROPIC_API_KEY: "sk-ant-api03-Zq8vN" };

const request: ReadRequest = {
  spec: validateSpec({
    type: "concrete",
    title: "Norda KS 60",
    category: "Kühlschrank",
    searchQueries: ["Norda KS 60"],
  }),
  offers: [{ rawTitle: "Norda KS 60" }],
  examples: [],
  models: [],
};
const material: Material = {
  rating: null,
  reviews: null,
  spread: [],
  opinions: [{ title: null, text: "Leise.", stars: 5, source: null }],
  reports: [],
};
const digest = { verdict: "good", summary: "Leise.", pros: [], cons: [] };

let ctx: TempDatabase;

beforeEach(() => {
  ctx = createTempDatabase();
});
afterEach(() => {
  ctx.cleanup();
});

const switchOn = (level: "thrifty" | "thorough" = "thrifty") =>
  writeSetting(ctx.db, "assistant", {
    enabled: true,
    level,
    monthlyLimit: 2,
  });

/** The real client in front of a provider that says this. */
function assistantSaying(answer: unknown, env: Record<string, string> = KEY) {
  const asked: Anthropic.MessageCreateParams[] = [];
  const assistant = createAssistant(ctx.db, env, (given, options) =>
    connect(given, {
      ...options,
      maxRetries: 0,
      fetch: async (_url, init) => {
        asked.push(JSON.parse(String(init?.body)));
        return Response.json({
          ...reply([text(JSON.stringify(answer))], "end_turn"),
          usage: { input_tokens: 100_000, output_tokens: 20_000 },
        });
      },
    }),
  );
  return { ...assistant, asked };
}

const offers = { offers: [{ number: 1, ...aReading() }] };

describe("an assistant that may not be asked", () => {
  it("reads nothing and is no failure", async () => {
    const { read, summarize, asked } = assistantSaying(offers);

    expect(await read(request)).toEqual({ readings: new Map(), problem: null });
    expect(await summarize("Norda KS 60", material)).toBeNull();
    expect(asked).toEqual([]);
  });

  it("is one without a key as well", async () => {
    switchOn();
    const { read, asked } = assistantSaying(offers, {});

    expect(await read(request)).toMatchObject({ problem: null });
    expect(asked).toEqual([]);
  });

  it("is one from the moment the month's limit is reached", async () => {
    switchOn();
    const { read, asked } = assistantSaying(offers);
    await read(request);
    expect(asked).toHaveLength(1);

    recordUsage(ctx.db, "offers", {
      model: MODEL_OF.thrifty.model,
      inputTokens: 20_000_000,
      outputTokens: 0,
    });
    await read(request);
    expect(asked).toHaveLength(1);
  });

  it("is one in the middle of a product as well", async () => {
    switchOn();
    recordUsage(ctx.db, "offers", {
      model: MODEL_OF.thrifty.model,
      inputTokens: 19_900_000,
      outputTokens: 0,
    });
    const { read, asked } = assistantSaying(offers);

    // Three requests' worth. The first one uses up what was left.
    const hundred = Array.from({ length: 100 }, (_, i) => ({
      rawTitle: `Norda KS ${i}`,
    }));
    const { readings, problem } = await read({ ...request, offers: hundred });

    expect(asked).toHaveLength(1);
    expect([...readings.keys()]).toEqual([{ rawTitle: "Norda KS 0" }]);
    expect(problem).toBeNull();
  });
});

describe("an assistant that is switched on", () => {
  it("answers by the level that is set, looked up every time", async () => {
    switchOn();
    const { read, asked } = assistantSaying(offers);
    expect((await read(request)).readings.size).toBe(1);

    switchOn("thorough");
    await read(request);

    expect(asked.map(({ model }) => model)).toEqual([
      MODEL_OF.thrifty.model,
      MODEL_OF.thorough.model,
    ]);
  });

  it("has every answer entered under what it was for", async () => {
    switchOn();
    await assistantSaying(offers).read(request);
    await assistantSaying(digest).summarize("Norda KS 60", material);

    const { byPurpose } = selectSpending(ctx.db);
    // 100.000 tokens in at 0,10 $ and 20.000 out at 0,50 $ per million.
    expect(byPurpose.offers).toBeCloseTo(0.02, 6);
    expect(byPurpose.reports).toBeCloseTo(0.02, 6);
  });

  it("is paid for an answer nobody can use, and says why it failed", async () => {
    switchOn();
    const { read } = assistantSaying("Das weiß ich nicht.");

    expect(await read(request)).toEqual({
      readings: new Map(),
      problem: "Die Antwort ist nicht lesbar.",
    });
    expect(selectSpending(ctx.db).total).toBeGreaterThan(0);
  });
});
