/** Which model the assistant uses, and what that costs. */
import type Anthropic from "@anthropic-ai/sdk";

export const LEVELS = ["thrifty", "thorough"] as const;

export type Level = (typeof LEVELS)[number];

/** Stated because the default differs from model to model. */
type Effort = NonNullable<Anthropic.OutputConfig["effort"]>;

export const MODEL_OF: Record<Level, { model: string; effort: Effort }> = {
  // Tells a phone from its case for a hundredth of a cent per offer.
  thrifty: { model: "claude-haiku-5-5", effort: "medium" },
  thorough: { model: "claude-opus-5-6", effort: "low" },
};

/** What one answer used. */
export interface Usage {
  model: string;
  inputTokens: number;
  outputTokens: number;
}

/** US dollars per million tokens, as listed in December 2026. */
const PRICES = new Map([
  ["claude-haiku-5-5", { input: 0.1, output: 0.5 }],
  ["claude-sonnet-5-6", { input: 2, output: 10 }],
  ["claude-sonnet-5-5", { input: 2, output: 10 }],
  ["claude-opus-5-6", { input: 4, output: 20 }],
  ["claude-opus-5-5", { input: 4, output: 20 }],
  ["claude-fable-5-2", { input: 8, output: 40 }],
]);

/** In US dollars, or null for a model whose price is not listed here. */
export function costOf(usage: Usage): number | null {
  const price = PRICES.get(usage.model);
  return price === undefined
    ? null
    : (usage.inputTokens * price.input + usage.outputTokens * price.output) /
        1_000_000;
}
