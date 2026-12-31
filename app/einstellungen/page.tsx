import type { Metadata } from "next";

import { PageBody, PageHeader } from "@/components/shell/PageHeader";
import { Card, InlineError, SectionTitle } from "@/components/ui/primitives";
import { getDb } from "@/db/index";
import { loadSettings, type SettingsView } from "@/lib/view/settings";

// better-sqlite3 is a native module: this must not run on the Edge runtime.
export const runtime = "nodejs";
// Read at request time — configuration must never be baked into the build.
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Einstellungen" };

/**
 * Configuration status, and what the recorded runs have spent.
 *
 * Read-only on purpose. An edit form would mean accepting credentials over a
 * request and writing them to disk from a request handler, for a single local
 * user whose editor is already open at that file — and a running worker would
 * keep the old value anyway, because it read the file once at startup.
 *
 * Nothing here makes a metered request. A „Verbindung testen“ button would
 * spend a search from the very allowance this screen reports on, to answer a
 * question the next run answers for free.
 */
export default async function EinstellungenPage() {
  let view: SettingsView | null = null;
  let error: string | null = null;

  try {
    view = loadSettings(getDb());
  } catch (cause) {
    error = cause instanceof Error ? cause.message : String(cause);
  }

  const missing = view?.credentials.filter((c) => !c.configured) ?? [];

  return (
    <>
      <PageHeader
        title="Einstellungen"
        subtitle="Konfiguration und Verbrauch — nur lesend"
      />
      <PageBody>
        {error !== null ? <InlineError message={error} /> : null}

        {view === null ? null : (
          <div className="space-y-6">
            <section>
              <SectionTitle>Zugangsdaten</SectionTitle>

              {missing.length > 0 ? (
                <p className="mb-2.5 rounded-[var(--radius-chip)] bg-warn-tint px-3 py-2 text-[12.5px] leading-snug text-warn-deep">
                  {missing.length === 1
                    ? "Ein Zugang fehlt. Bis er hinterlegt ist, bleibt der zugehörige Teil wirkungslos — auf den anderen Screens sieht das aus wie „nichts passiert“."
                    : `${missing.length} Zugänge fehlen. Bis sie hinterlegt sind, bleiben die zugehörigen Teile wirkungslos — auf den anderen Screens sieht das aus wie „nichts passiert“.`}
                </p>
              ) : null}

              <Card className="overflow-hidden">
                <ul className="divide-y divide-line-soft">
                  {view.credentials.map((credential) => (
                    <li key={credential.variable} className="px-4 py-3">
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <div className="text-[13.5px] font-semibold text-ink-strong">
                            {credential.label}
                          </div>
                          {/*
                            The variable's NAME, never its value — not masked,
                            not a tail, not a length. The ntfy topic is the only
                            access control ntfy has.
                          */}
                          <div className="tabular mt-0.5 text-[11px] text-ink-fainter">
                            {credential.variable} · {credential.maintainedIn}
                          </div>
                        </div>
                        <span
                          className={[
                            "shrink-0 rounded-[var(--radius-pill)] px-2 py-0.5 text-[11px] font-semibold",
                            credential.configured
                              ? "bg-good-tint text-good-strong"
                              : "bg-warn-tint text-warn-deep",
                          ].join(" ")}
                        >
                          {credential.configured ? "hinterlegt" : "fehlt"}
                        </span>
                      </div>

                      {!credential.configured ? (
                        <p className="mt-1.5 text-[12px] leading-snug text-ink-faint">
                          {credential.consequence}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </Card>

              <p className="mt-2 text-[11.5px] leading-snug text-ink-fainter">
                „Hinterlegt“ heißt: ein Wert ist gesetzt. Ob er funktioniert,
                zeigt erst der nächste Lauf — die Seitenleiste sagt, wie der
                letzte ausgegangen ist.
              </p>
            </section>

            <section>
              <SectionTitle>Betrieb</SectionTitle>
              <Card className="overflow-hidden">
                <ul className="divide-y divide-line-soft">
                  {view.values.map((setting) => (
                    <li
                      key={setting.label}
                      className="flex items-start justify-between gap-4 px-4 py-3"
                    >
                      <div className="min-w-0">
                        <div className="text-[13px] text-ink-strong">
                          {setting.label}
                        </div>
                        <div className="mt-0.5 text-[11px] text-ink-fainter">
                          {setting.maintainedIn}
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="tabular text-[12.5px] font-medium text-ink-strong">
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

            <section>
              <SectionTitle>Suchverbrauch</SectionTitle>
              <Card className="px-4 py-3.5">
                {view.consumption.searchesUsed === null ? (
                  <p className="text-[13px] text-ink-faint">
                    Noch kein Lauf aufgezeichnet — es gibt nichts zu zählen.
                  </p>
                ) : (
                  <>
                    <div className="flex items-baseline gap-2">
                      <span className="tabular text-[26px] font-bold tracking-tight text-ink-strong">
                        {view.consumption.searchesUsed}
                      </span>
                      <span className="text-[12.5px] text-ink-faint">
                        Suchen in {view.consumption.runsCounted}{" "}
                        {view.consumption.runsCounted === 1
                          ? "gezähltem Lauf"
                          : "gezählten Läufen"}
                        , seit {view.consumption.since}
                      </span>
                    </div>

                    {/*
                      A floor, and it says so. Presented as a balance it would
                      fold three unknowns into one confident number: an
                      allowance nobody here verified, an unknown reset date, and
                      a count that misses everything spent outside a run.
                    */}
                    <p className="mt-2 text-[11.5px] leading-snug text-ink-fainter">
                      Das ist eine Untergrenze. Nicht enthalten sind Suchen aus{" "}
                      <code className="text-ink-faint">pnpm capture:serp</code>{" "}
                      und aus Läufen, die abgebrochen wurden oder vor der
                      Aufzeichnung lagen. Wie viel Kontingent übrig ist, steht
                      hier bewusst nicht — das weiß nur der Anbieter.
                    </p>
                  </>
                )}
              </Card>
            </section>

            <p className="text-[11.5px] leading-snug text-ink-fainter">
              Dieser Screen ändert nichts. Die Werte stehen in{" "}
              <code className="text-ink-faint">.env</code>, im Container in den
              Umgebungsvariablen des Stacks. App und Worker lesen sie beim Start
              – nach einer Änderung also beide neu starten.
            </p>
          </div>
        )}
      </PageBody>
    </>
  );
}
