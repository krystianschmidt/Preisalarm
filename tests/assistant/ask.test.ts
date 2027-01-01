import { describe, expect, it } from "vitest";
import { z } from "zod";

import { ask } from "../../src/lib/assistant/ask";
import { costOf, LEVELS, MODEL_OF } from "../../src/lib/assistant/levels";
import { answering, reply, text } from "../helpers/messages";

const answer = z.object({ colour: z.string() });
const question = { system: "Antworte kurz.", content: "Farbe?", answer };

const askWith = (...answers: unknown[]) =>
  ask({ level: "thrifty", ...answering(...answers) }, question);

describe("one question", () => {
  it.each(LEVELS)("goes to the model of the level: %s", async (level) => {
    const { createMessage, asked } = answering({ colour: "blau" });

    await expect(ask({ level, createMessage }, question)).resolves.toEqual({
      colour: "blau",
    });

    const { model, effort } = MODEL_OF[level];
    expect(asked).toMatchObject([
      {
        model,
        output_config: { effort, format: { type: "json_schema" } },
        system: question.system,
        messages: [{ role: "user", content: question.content }],
      },
    ]);
    // Current models answer any of these with an error.
    for (const refused of ["temperature", "top_p", "top_k", "tool_choice"]) {
      expect(asked[0]).not.toHaveProperty(refused);
    }
  });

  it("reads the last piece of text, whatever comes before it", async () => {
    await expect(
      askWith(reply([text("Moment."), text('{"colour":"rot"}')], "end_turn")),
    ).resolves.toEqual({ colour: "rot" });
  });
});

describe("an answer that cannot be used", () => {
  it.each([
    ["was refused", reply([], "refusal"), "abgelehnt"],
    [
      // Cut off right behind the bracket, it would still parse.
      "was cut off",
      reply([text('{"colour":"rot"}')], "max_tokens"),
      "unvollständig (max_tokens)",
    ],
    ["is no JSON", reply([text("Rot.")], "end_turn"), "nicht lesbar"],
    ["is empty", reply([], "end_turn"), "nicht lesbar"],
    ["has another form", { colour: 7 }, "nicht lesbar"],
  ])("says so when it %s", async (_, given, words) => {
    await expect(askWith(given)).rejects.toThrow(words);
  });

  it("passes on why there was none", async () => {
    await expect(askWith(new Error("HTTP 529"))).rejects.toThrow("HTTP 529");
  });
});

describe("what an answer costs", () => {
  it("is known for every model that is asked", () => {
    for (const { model } of Object.values(MODEL_OF)) {
      expect(
        costOf({ model, inputTokens: 1, outputTokens: 1 }),
      ).toBeGreaterThan(0);
    }
  });

  it("follows the price list, which is per million", () => {
    expect(
      costOf({
        model: "claude-haiku-5-5",
        inputTokens: 1_000_000,
        outputTokens: 100_000,
      }),
    ).toBeCloseTo(0.15, 6);
  });

  it("is not made up for a model that is not on the list", () => {
    expect(
      costOf({ model: "claude-next", inputTokens: 1, outputTokens: 1 }),
    ).toBeNull();
  });
});
