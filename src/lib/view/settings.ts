/**
 * What the interface may say about its own configuration.
 *
 * The rule that shapes every field here: **no credential value, and nothing
 * derived from one.** No mask, no trailing characters, no length, no
 * fingerprint. That is stricter than the usual convention of showing a masked
 * tail, and the reason is specific to this project — the ntfy topic is the
 * *only* access control ntfy has. Anyone who learns it can read every price
 * alert, which discloses what the user is shopping for and when. A tail of a
 * self-chosen, memorable topic narrows a guess materially, and unlike a log
 * line a rendered page hands it to whoever is looking at the screen.
 *
 * What this screen reports is *presence*, never validity. Whether a key works
 * is answered by the next run, and the run record is where that shows.
 */
import { eq } from "drizzle-orm";

import {
  readAssistant,
  selectSpending,
  type AssistantSetting,
  type AssistantState,
  type UsagePurpose,
} from "@/db/assistant-usage";
import type { AppDatabase } from "@/db/index";
import { resolveDatabaseUrl } from "@/db/index";
import { readQuota } from "@/db/quota";
import { products } from "@/db/schema";
import { readSchedule, readSetting } from "@/db/settings";
import { isConfigured, resolveTimeZone, type ConfigEnv } from "@/lib/config";
import type { QuietHours } from "@/lib/notify/quiet";
import { opensPages, searchesFor } from "@/lib/pipeline/allowance";
import { formatAmount } from "@/lib/price/format";
import {
  describeSchedule,
  MAX_TIMES_PER_DAY,
  searchesPerMonth,
} from "@/lib/schedule";
import { describeVersion } from "@/lib/version";

import { loadRequest, type RequestView } from "./search";
import { formatDay, formatWhen } from "./when";

export interface CredentialStatus {
  label: string;
  /** The variable's name. Safe: it is the name, never the value. */
  variable: string;
  configured: boolean;
  /** Everything essential works without it. */
  optional: boolean;
  /** What stops working while it is missing, in the user's terms. */
  consequence: string;
  /** Where the value is maintained, since the screen does not change it. */
  maintainedIn: string;
}

export interface SettingValue {
  label: string;
  value: string;
  /** True when nothing is set and the code's fallback is what runs. */
  isDefault: boolean;
  maintainedIn: string;
}

export interface ScheduleView {
  /** Null while an expression from the environment applies. */
  times: string[] | null;
  /** What applies now, with the zone it is meant in. */
  description: string;
  /** Searches a month at one, two, three and four times a day. */
  monthly: number[];
}

/** In the provider's own numbers. */
export interface QuotaView {
  left: number;
  perMonth: number;
  /** For the bar: what is left, in percent of a full month. */
  percentLeft: number;
  /** „09.01.“, or null when the provider named no day. */
  renewsOn: string | null;
  checked: string;
}

export interface AssistantView {
  state: AssistantState;
  setting: AssistantSetting;
  /** „rund 0,04 $“ for this month so far, and for what. */
  spent: string;
  spentOn: { label: string; amount: string }[];
  /** Models whose price is not known, so that the sum leaves them out. */
  unpriced: string[];
}

export interface SettingsView {
  schedule: ScheduleView;
  /** Whether a run looks up on the page what a title leaves open. */
  opensPages: boolean;
  assistant: AssistantView;
  /** Null until the worker has asked for the first time. */
  quota: QuotaView | null;
  /** Null: messages arrive at any hour. */
  quietHours: QuietHours | null;
  /** Where the button below a message leads. Null: there is none. */
  appAddress: string | null;
  testMessage: RequestView;
  credentials: CredentialStatus[];
  values: SettingValue[];
}

const ENV_FILE = ".env";

/**
 * The only credential projection allowed to cross into a view.
 *
 * Deliberately takes the environment as input and returns no value-derived
 * data: Settings, onboarding and future readers should not each reinvent what
 * “configured” means, nor get a chance to leak a mask or fingerprint.
 */
export function buildCredentialStatuses(
  env: ConfigEnv = process.env,
): CredentialStatus[] {
  return [
    {
      label: "Suche (SerpApi)",
      variable: "SERPAPI_KEY",
      configured: isConfigured(env, "SERPAPI_KEY"),
      optional: false,
      consequence:
        "Ohne Schlüssel scheitert jede Suche, und es wird nichts gefunden.",
      maintainedIn: ENV_FILE,
    },
    {
      label: "Benachrichtigung (ntfy)",
      variable: "NTFY_TOPIC",
      configured: isConfigured(env, "NTFY_TOPIC"),
      optional: false,
      consequence:
        "Ohne Topic steht ein erreichtes Preisziel nur hier, und auf dem Handy kommt nichts an.",
      maintainedIn: ENV_FILE,
    },
    {
      label: "Gespräch und KI-Hilfe (Anthropic)",
      variable: "ANTHROPIC_API_KEY",
      configured: isConfigured(env, "ANTHROPIC_API_KEY"),
      optional: true,
      consequence:
        "Geht auch ohne: Produkte legst du dann im Formular an, und über Angebote entscheiden nur die Regeln.",
      maintainedIn: ENV_FILE,
    },
  ];
}

/**
 * The zone as the reader needs to see it, including when it is unusable.
 *
 * A name the runtime does not know is shown as what was configured, marked
 * unknown. Displaying the default instead would report a schedule that is not
 * the one running — and this screen exists so that the configuration can be
 * checked without a terminal.
 */
function describeTimeZone(env: ConfigEnv): string {
  const resolved = resolveTimeZone(env);
  return resolved.valid
    ? resolved.zone
    : `${resolved.requested} (unbekannte Zeitzone)`;
}

function buildSchedule(db: AppDatabase, env: ConfigEnv): ScheduleView {
  const schedule = readSchedule(db, env);
  const active = db
    .select()
    .from(products)
    .where(eq(products.status, "active"))
    .all()
    .map((product) => ({
      interval: product.searchInterval,
      searchesPerRun: searchesFor(product),
    }));

  return {
    times: schedule.kind === "times" ? schedule.times : null,
    description: `${describeSchedule(schedule)}, Zeitzone ${describeTimeZone(env)}`,
    monthly: Array.from({ length: MAX_TIMES_PER_DAY }, (_, index) =>
      Math.round(
        active.reduce(
          (sum, product) => sum + searchesPerMonth(product, index + 1),
          0,
        ),
      ),
    ),
  };
}

function buildQuota(db: AppDatabase, now: Date): QuotaView | null {
  const quota = readQuota(db);
  if (quota === null) return null;

  const { searchesLeft, searchesPerMonth: perMonth, renewsOn } = quota;
  return {
    left: searchesLeft,
    perMonth,
    // More than full is possible: bought searches come on top.
    percentLeft:
      perMonth === 0 ? 0 : Math.min(100, (100 * searchesLeft) / perMonth),
    // At noon, so that no time zone turns it into the day before.
    renewsOn:
      renewsOn === null ? null : formatDay(new Date(`${renewsOn}T12:00`), now),
    checked: formatWhen(quota.checkedAt, now),
  };
}

const PURPOSES: Record<UsagePurpose, string> = {
  chat: "Produkte beschreiben",
  offers: "Angebote lesen",
  reports: "Tests zusammenfassen",
};

/** By the price list and in dollars, which is what the provider bills in. */
function describeCost(dollars: number): string {
  if (dollars === 0) return "0 $";
  return dollars < 0.01
    ? "unter 0,01 $"
    : `rund ${formatAmount(dollars, "USD")}`;
}

function buildAssistant(
  db: AppDatabase,
  env: ConfigEnv,
  now: Date,
): AssistantView {
  const { total, byPurpose, unpriced } = selectSpending(db, now);
  return {
    ...readAssistant(db, env, now),
    spent: describeCost(total),
    spentOn: (Object.keys(PURPOSES) as UsagePurpose[])
      .filter((purpose) => byPurpose[purpose] > 0)
      .map((purpose) => ({
        label: PURPOSES[purpose],
        amount: describeCost(byPurpose[purpose]),
      })),
    unpriced,
  };
}

/**
 * `env` is injected so a test can plant real-looking values and assert that
 * none of them reaches the output.
 */
export function loadSettings(
  db: AppDatabase,
  env: ConfigEnv = process.env,
  now = new Date(),
): SettingsView {
  return {
    schedule: buildSchedule(db, env),
    opensPages: opensPages(db),
    assistant: buildAssistant(db, env, now),
    quota: buildQuota(db, now),
    quietHours: readSetting(db, "quietHours"),
    appAddress: readSetting(db, "appAddress"),
    testMessage: loadRequest(
      db,
      { kind: "test-message", productId: null },
      now,
    ),
    credentials: buildCredentialStatuses(env),
    values: [
      {
        label: "Version",
        value: describeVersion(env),
        isDefault: false,
        maintainedIn: "beim Bauen festgelegt",
      },
      {
        label: "Suchregion",
        value: [
          env["SEARCH_GL"]?.trim() || "de",
          env["SEARCH_HL"]?.trim() || "de",
          env["SEARCH_GOOGLE_DOMAIN"]?.trim() || "google.de",
        ].join(" · "),
        isDefault:
          !isConfigured(env, "SEARCH_GL") &&
          !isConfigured(env, "SEARCH_HL") &&
          !isConfigured(env, "SEARCH_GOOGLE_DOMAIN"),
        maintainedIn: `${ENV_FILE} (SEARCH_GL, SEARCH_HL, SEARCH_GOOGLE_DOMAIN)`,
      },
      {
        label: "Datenbank",
        // A path, not a credential. It is already in `.env.example`.
        value: resolveDatabaseUrl(env),
        isDefault: !isConfigured(env, "DATABASE_URL"),
        maintainedIn: `${ENV_FILE} (DATABASE_URL)`,
      },
    ],
  };
}
