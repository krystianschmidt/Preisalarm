import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  readAssistant,
  recordUsage,
  selectSpending,
  startOfMonth,
} from "../../src/db/assistant-usage";
import { writeSetting } from "../../src/db/settings";
import { createTempDatabase, type TempDatabase } from "./helpers";

const KEY = { ANTHROPIC_API_KEY: "sk-ant-api03-Zq8vN" };
const NOW = new Date("2027-01-20T12:00:00Z");

let ctx: TempDatabase;

beforeEach(() => {
  ctx = createTempDatabase();
});
afterEach(() => {
  ctx.cleanup();
});

/** An answer that cost this many cents, by the price of the thrifty model. */
const spend = (
  cents: number,
  { purpose = "offers", at = NOW, model = "claude-haiku-5-5" } = {} as {
    purpose?: "chat" | "offers" | "reports";
    at?: Date;
    model?: string;
  },
) =>
  recordUsage(
    ctx.db,
    purpose,
    { model, inputTokens: cents * 100_000, outputTokens: 0 },
    at,
  );

const switchOn = (monthlyLimit = 2) =>
  writeSetting(ctx.db, "assistant", {
    enabled: true,
    level: "thrifty",
    monthlyLimit,
  });

describe("what the assistant has cost", () => {
  it("adds up by what it was asked for", () => {
    spend(3);
    spend(2);
    spend(4, { purpose: "chat" });

    const { total, byPurpose, unpriced } = selectSpending(ctx.db, NOW);

    expect(total).toBeCloseTo(0.09, 6);
    expect(byPurpose.offers).toBeCloseTo(0.05, 6);
    expect(byPurpose.chat).toBeCloseTo(0.04, 6);
    expect(byPurpose.reports).toBe(0);
    expect(unpriced).toEqual([]);
  });

  it("starts anew with the month, as the provider counts it", () => {
    expect(startOfMonth(NOW)).toEqual(new Date("2027-01-01T00:00:00Z"));
    spend(50, { at: new Date("2026-12-31T23:59:59Z") });
    spend(1, { at: new Date("2027-01-01T00:00:00Z") });

    expect(selectSpending(ctx.db, NOW).total).toBeCloseTo(0.01, 6);
  });

  it("names a model whose price it does not know, instead of guessing", () => {
    spend(1);
    spend(9, { model: "claude-next" });
    spend(9, { model: "claude-next" });

    expect(selectSpending(ctx.db, NOW)).toMatchObject({
      unpriced: ["claude-next"],
    });
    expect(selectSpending(ctx.db, NOW).total).toBeCloseTo(0.01, 6);
  });
});

describe("whether it may be asked", () => {
  const state = (env: Record<string, string> = KEY) =>
    readAssistant(ctx.db, env, NOW).state;

  it("is not, until somebody has switched it on: it costs money", () => {
    expect(readAssistant(ctx.db, KEY, NOW)).toEqual({
      state: "off",
      setting: { enabled: false, level: "thrifty", monthlyLimit: 2 },
    });
  });

  it("needs a key", () => {
    switchOn();

    expect(state()).toBe("ready");
    expect(state({})).toBe("no-key");
    expect(state({ ANTHROPIC_API_KEY: "  " })).toBe("no-key");
  });

  it("stops at the limit, for everything it is used for", () => {
    switchOn(0.5);
    spend(30, { purpose: "chat" });
    expect(state()).toBe("ready");

    spend(20);
    expect(state()).toBe("limit");

    // Whoever raises it goes on at once, and so does everybody in February.
    switchOn(1);
    expect(state()).toBe("ready");
    switchOn(0.5);
    expect(
      readAssistant(ctx.db, KEY, new Date("2027-02-01T06:00:00Z")).state,
    ).toBe("ready");
  });
});
