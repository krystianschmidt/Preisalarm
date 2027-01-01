import { describe, expect, it } from "vitest";

import { summarize, type Material } from "../../src/lib/assistant/summarize";
import { answering, questionIn } from "../helpers/messages";

const digest = {
  verdict: "good",
  summary: "Leise und gleichmäßig.",
  pros: ["leise"],
  cons: [],
};

const nothing: Material = {
  rating: 4.4,
  reviews: 480,
  spread: [{ stars: 5, count: 300 }],
  opinions: [],
  reports: [],
};
const material: Material = {
  ...nothing,
  opinions: [
    { title: "Leise", text: "Man hört ihn kaum.", stars: 5, source: "Shop" },
  ],
  reports: [
    {
      title: "Kühlschränke im Test",
      url: "https://pruefhaus.example/kuehlschraenke",
      source: "Prüfhaus",
      excerpt: "Der KS 60 kühlt gleichmäßig.",
    },
  ],
};

it("sums up what was found, and hands over nothing but that", async () => {
  const { createMessage, asked } = answering(digest);

  await expect(
    summarize({ level: "thrifty", createMessage }, "Norda KS 60", material),
  ).resolves.toEqual(digest);

  expect(JSON.parse(questionIn(asked[0]))).toEqual({
    produkt: "Norda KS 60",
    sterne: {
      durchschnitt: 4.4,
      anzahl: 480,
      verteilung: [{ stars: 5, count: 300 }],
    },
    kaeufer: [{ sterne: 5, titel: "Leise", text: "Man hört ihn kaum." }],
    tests: [
      {
        seite: "Prüfhaus",
        titel: "Kühlschränke im Test",
        auszug: "Der KS 60 kühlt gleichmäßig.",
      },
    ],
  });
});

describe("what is not worth asking about", () => {
  it("is stars alone: there is nothing to sum up", async () => {
    // Refuses to be asked at all.
    const { createMessage } = answering();

    await expect(
      summarize({ level: "thrifty", createMessage }, "Norda KS 60", nothing),
    ).resolves.toBeNull();
  });

  it("is the end of a very long opinion", async () => {
    const { createMessage, asked } = answering(digest);
    const [opinion] = material.opinions;
    await summarize({ level: "thrifty", createMessage }, "Norda KS 60", {
      ...material,
      opinions: [{ ...opinion!, text: `${"Sehr leise. ".repeat(100)}ENDE` }],
    });

    const question = questionIn(asked[0]);
    expect(question).toContain("Sehr leise. Sehr leise.");
    expect(question).not.toContain("ENDE");
  });
});
