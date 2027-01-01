import type { Metadata } from "next";

import { AssistantSettings } from "@/components/settings/AssistantSettings";
import {
  LinkInMessages,
  QuietHoursSettings,
} from "@/components/settings/MessageSettings";
import { OpensPages } from "@/components/settings/OpensPages";
import { SearchTimes } from "@/components/settings/SearchTimes";
import { TestMessage } from "@/components/settings/TestMessage";
import { PageBody, PageHeader } from "@/components/shell/PageHeader";
import { Card, InlineError, SectionTitle } from "@/components/ui/primitives";
import { getDb } from "@/db/index";
import { captureLoad } from "@/lib/view/load";
import {
  loadSettings,
  type QuotaView,
  type ScheduleView,
  type SettingsView,
} from "@/lib/view/settings";

// better-sqlite3 is a native module: this must not run on the Edge runtime.
export const runtime = "nodejs";
// Read at request time — configuration must never be baked into the build.
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Einstellungen" };

/**
 * When to search and what is left to search with, whether the assistant helps
 * and what it may cost, and when and how messages arrive.
 *
 * Keys and topic are not edited here. That would mean accepting credentials
 * over a request nobody signs in for and storing them in the database, and so
 * in every copy of it.
 */
export default async function EinstellungenPage() {
  const result = captureLoad(() => loadSettings(getDb()));

  return (
    <>
      <PageHeader title="Einstellungen" />
      <PageBody>
        {result.kind === "error" ? (
          <InlineError message={result.message} />
        ) : (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <ScheduleSection
                schedule={result.data.schedule}
                quota={result.data.quota}
                opensPages={result.data.opensPages}
              />
              <QuotaSection quota={result.data.quota} />
              <section>
                <SectionTitle>KI-Hilfe</SectionTitle>
                <Card className="px-4 py-4">
                  <AssistantSettings
                    key={JSON.stringify(result.data.assistant.setting)}
                    assistant={result.data.assistant}
                  />
                </Card>
              </section>
              <section>
                <SectionTitle>Benachrichtigung</SectionTitle>
                <Card className="divide-y divide-line-soft px-4 *:py-4">
                  <QuietHoursSettings
                    key={JSON.stringify(result.data.quietHours)}
                    stored={result.data.quietHours}
                  />
                  <LinkInMessages stored={result.data.appAddress} />
                  <TestMessage request={result.data.testMessage} />
                </Card>
              </section>
            </div>
            <Credentials credentials={result.data.credentials} />
            <Values values={result.data.values} />
          </div>
        )}
      </PageBody>
    </>
  );
}

function ScheduleSection({
  schedule,
  quota,
  opensPages,
}: {
  schedule: ScheduleView;
  quota: QuotaView | null;
  opensPages: boolean;
}) {
  return (
    <section>
      <SectionTitle>Suchplan</SectionTitle>
      <Card className="divide-y divide-line-soft px-4 *:py-4">
        <div>
          <p className="mb-4 text-[13px] text-ink-strong">
            Gesucht wird {schedule.description}.
          </p>
          <SearchTimes
            key={schedule.times?.join() ?? "cron"}
            stored={schedule.times}
            monthly={schedule.monthly}
            allowance={quota?.perMonth ?? null}
          />
          <p className="mt-4 text-[11.5px] leading-snug text-ink-fainter">
            Wie oft ein einzelnes Produkt an die Reihe kommt, stellst du auf
            seiner Seite ein.
          </p>
        </div>
        <OpensPages stored={opensPages} />
      </Card>
    </section>
  );
}

function QuotaSection({ quota }: { quota: QuotaView | null }) {
  return (
    <section>
      <SectionTitle>Übrige Suchen</SectionTitle>
      <Card className="px-4 py-4">
        {quota === null ? (
          <p className="text-[13px] text-ink-faint">
            Noch nicht abgefragt. Das macht der Suchdienst beim Start.
          </p>
        ) : (
          <>
            <div className="flex items-baseline gap-2">
              <span className="tabular text-[26px] font-bold tracking-tight text-ink-strong">
                {quota.left}
              </span>
              <span className="text-[12.5px] text-ink-faint">
                von {quota.perMonth} im Monat
              </span>
            </div>
            <div
              aria-hidden
              className="mt-2 h-2 overflow-hidden rounded-full bg-line-soft"
            >
              <div
                className={`h-full rounded-full ${quota.percentLeft < 15 ? "bg-warn" : "bg-good"}`}
                style={{ width: `${quota.percentLeft}%` }}
              />
            </div>
            <p className="mt-2 text-[11.5px] leading-snug text-ink-fainter">
              Auskunft von SerpApi, {quota.checked}.
              {quota.renewsOn === null
                ? ""
                : ` Wieder aufgefüllt wird am ${quota.renewsOn}`}
            </p>
          </>
        )}
      </Card>
    </section>
  );
}

function Credentials({
  credentials,
}: {
  credentials: SettingsView["credentials"];
}) {
  const missing = credentials.filter(
    (credential) => !credential.configured && !credential.optional,
  );

  return (
    <section>
      <SectionTitle>Zugangsdaten</SectionTitle>
      {missing.length > 0 ? (
        <p className="mb-2.5 rounded-[var(--radius-chip)] bg-warn-tint px-3 py-2 text-[12.5px] leading-snug text-warn-deep">
          {missing.length === 1
            ? "Ein Zugang fehlt. Bis er hinterlegt ist, bleibt der zugehörige Teil wirkungslos."
            : `${missing.length} Zugänge fehlen. Bis sie hinterlegt sind, bleiben die zugehörigen Teile wirkungslos.`}
        </p>
      ) : null}

      <Card className="overflow-hidden">
        <ul className="divide-y divide-line-soft">
          {credentials.map((credential) => (
            <li key={credential.variable} className="px-4 py-3">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-[13.5px] font-semibold text-ink-strong">
                    {credential.label}
                  </div>
                  {/*
                    The variable's NAME, never its value — not masked, not a
                    tail, not a length. The ntfy topic is the only access
                    control ntfy has.
                  */}
                  <div className="tabular mt-0.5 text-[11px] text-ink-fainter">
                    {credential.variable} · {credential.maintainedIn}
                  </div>
                </div>
                <CredentialBadge credential={credential} />
              </div>

              {credential.configured ? null : (
                <p className="mt-1.5 text-[12px] leading-snug text-ink-faint">
                  {credential.consequence}
                </p>
              )}
            </li>
          ))}
        </ul>
      </Card>

      <p className="mt-2 text-[11.5px] leading-snug text-ink-fainter">
        „Hinterlegt“ heißt: Ein Wert ist gesetzt. Ob er funktioniert, zeigt die
        nächste Suche oder die Testnachricht. Geändert werden die Werte in{" "}
        <code className="text-ink-faint">.env</code>, im Container in den
        Umgebungsvariablen des Stacks. Danach müssen die App und der Suchdienst
        (<span className="text-ink-faint">preisalarm-worker</span>) neu starten.
      </p>
    </section>
  );
}

function CredentialBadge({
  credential,
}: {
  credential: SettingsView["credentials"][number];
}) {
  const [tone, label] = credential.configured
    ? ["bg-good-tint text-good-strong", "hinterlegt"]
    : credential.optional
      ? ["bg-neutral-tint text-neutral-ink", "freiwillig"]
      : ["bg-warn-tint text-warn-deep", "fehlt"];

  return (
    <span
      className={`shrink-0 rounded-[var(--radius-pill)] px-2 py-0.5 text-[11px] font-semibold ${tone}`}
    >
      {label}
    </span>
  );
}

function Values({ values }: { values: SettingsView["values"] }) {
  return (
    <section>
      <SectionTitle>Betrieb</SectionTitle>
      <Card className="overflow-hidden">
        <ul className="divide-y divide-line-soft">
          {values.map((setting) => (
            <li
              key={setting.label}
              className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 px-4 py-3"
            >
              <div className="min-w-0">
                <div className="text-[13px] text-ink-strong">
                  {setting.label}
                </div>
                <div className="mt-0.5 text-[11px] wrap-anywhere text-ink-fainter">
                  {setting.maintainedIn}
                </div>
              </div>
              <div className="min-w-0 md:text-right">
                <div className="tabular text-[12.5px] font-medium wrap-anywhere text-ink-strong">
                  {setting.value}
                </div>
                {setting.isDefault ? (
                  <div className="text-[11px] text-ink-fainter">
                    Vorgabe, nicht gesetzt
                  </div>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </section>
  );
}
