/** What the language model has used, and whether the assistant may go on. */
import { gte } from "drizzle-orm";

import { costOf, type Usage } from "@/lib/assistant/levels";
import { isConfigured, type ConfigEnv } from "@/lib/config";

import type { DbExecutor } from "./index";
import { assistantUsage } from "./schema";
import { readSetting, type SettingValue } from "./settings";

export type UsagePurpose = (typeof assistantUsage.$inferSelect)["purpose"];

export function recordUsage(
  db: DbExecutor,
  purpose: UsagePurpose,
  usage: Usage,
  at = new Date(),
): void {
  db.insert(assistantUsage)
    .values({ ...usage, purpose, at })
    .run();
}

/** The month as the provider bills it. */
export function startOfMonth(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

export interface Spending {
  /** US dollars, as far as the prices are known. */
  total: number;
  byPurpose: Record<UsagePurpose, number>;
  /** Models used whose price is not known here. */
  unpriced: string[];
}

/** What this month has cost so far, by the price list. Not a bill. */
export function selectSpending(db: DbExecutor, now = new Date()): Spending {
  const spending: Spending = {
    total: 0,
    byPurpose: { chat: 0, offers: 0, reports: 0 },
    unpriced: [],
  };
  const rows = db
    .select()
    .from(assistantUsage)
    .where(gte(assistantUsage.at, startOfMonth(now)))
    .all();

  for (const row of rows) {
    const cost = costOf(row);
    if (cost === null) {
      if (!spending.unpriced.includes(row.model)) {
        spending.unpriced.push(row.model);
      }
      continue;
    }
    spending.total += cost;
    spending.byPurpose[row.purpose] += cost;
  }
  return spending;
}

/**
 * - `off`      nobody has switched it on
 * - `no-key`   switched on, and there is no key to ask with
 * - `limit`    this month's limit is used up
 */
export type AssistantState = "ready" | "off" | "no-key" | "limit";

export type AssistantSetting = SettingValue<"assistant">;

export const ASSISTANT_DEFAULTS: AssistantSetting = {
  enabled: false,
  level: "thrifty",
  monthlyLimit: 2,
};

/** Whether the assistant is asked, and how. The same answer for app and worker. */
export function readAssistant(
  db: DbExecutor,
  env: ConfigEnv,
  now = new Date(),
): { state: AssistantState; setting: AssistantSetting } {
  const setting = readSetting(db, "assistant") ?? ASSISTANT_DEFAULTS;
  const state = !setting.enabled
    ? "off"
    : !isConfigured(env, "ANTHROPIC_API_KEY")
      ? "no-key"
      : selectSpending(db, now).total >= setting.monthlyLimit
        ? "limit"
        : "ready";
  return { state, setting };
}
