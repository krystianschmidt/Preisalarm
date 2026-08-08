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
import type { AppDatabase } from "@/db/index";
import { resolveDatabaseUrl } from "@/db/index";
import { selectRunTotals } from "@/db/runs";
import { isConfigured, resolveTimeZone, type ConfigEnv } from "@/lib/config";
import { DEFAULT_SCHEDULE } from "@/worker/runtime";

import { formatMoment } from "./product";

export interface CredentialStatus {
  label: string;
  /** The variable's name. Safe: it is the name, never the value. */
  variable: string;
  configured: boolean;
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

export interface ConsumptionView {
  /** Null when no run has ever been recorded — not a spend of zero. */
  searchesUsed: number | null;
  runsCounted: number;
  /** When the records begin. A total without this says nothing. */
  since: string | null;
}

export interface SettingsView {
  credentials: CredentialStatus[];
  values: SettingValue[];
  consumption: ConsumptionView;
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
      consequence:
        "Ohne Schlüssel scheitert jeder Lauf an jeder Anfrage — es werden keine Angebote gefunden.",
      maintainedIn: ENV_FILE,
    },
    {
      label: "Benachrichtigung (ntfy)",
      variable: "NTFY_TOPIC",
      configured: isConfigured(env, "NTFY_TOPIC"),
      consequence:
        "Ohne Topic wird ein erreichtes Preisziel zwar erkannt, aber nicht gemeldet.",
      maintainedIn: ENV_FILE,
    },
    {
      label: "Produktdefinition (Anthropic)",
      variable: "ANTHROPIC_API_KEY",
      configured: isConfigured(env, "ANTHROPIC_API_KEY"),
      consequence:
        "Ohne Schlüssel lässt sich kein neues Produkt anlegen — der Definitionschat antwortet nicht.",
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

/**
 * Reads configuration status and recorded consumption.
 *
 * `env` is injected so a test can plant real-looking values and assert that
 * none of them reaches the output.
 */
export function loadSettings(
  db: AppDatabase,
  env: ConfigEnv = process.env,
): SettingsView {
  const totals = selectRunTotals(db);

  return {
    credentials: buildCredentialStatuses(env),
    values: [
      {
        label: "Zeitplan",
        // Schedule and zone in one value on purpose: a cron expression states a
        // local hour, so the two are one fact. As separate rows they can drift
        // apart in any later layout change, and the expression alone reads like
        // a complete answer while being half of one.
        //
        // Not converted into the reader's local time: the browser's clock is no
        // evidence about the worker's process.
        value: `${env["WORKER_SCHEDULE"]?.trim() || DEFAULT_SCHEDULE} · ${describeTimeZone(env)}`,
        isDefault:
          !isConfigured(env, "WORKER_SCHEDULE") &&
          !isConfigured(env, "WORKER_TZ") &&
          !isConfigured(env, "TZ"),
        maintainedIn: `${ENV_FILE} (WORKER_SCHEDULE, WORKER_TZ)`,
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
    consumption: {
      // Null rather than 0: "nothing has been recorded" and "nothing was
      // spent" are different claims, and only the first one is true here.
      searchesUsed: totals.since === null ? null : totals.searchesUsed,
      runsCounted: totals.runsCounted,
      since: totals.since === null ? null : formatMoment(totals.since),
    },
  };
}
