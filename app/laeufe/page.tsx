import type { Metadata } from "next";
import Link from "next/link";

import { PageBody, PageHeader } from "@/components/shell/PageHeader";
import {
  Card,
  EmptyState,
  InlineError,
  SectionTitle,
} from "@/components/ui/primitives";
import { getDb } from "@/db/index";
import { captureLoad } from "@/lib/view/load";
import {
  loadRunHistory,
  type RecurringFailure,
  type RunEntry,
} from "@/lib/view/runs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Läufe" };

/**
 * What the worker did, and what keeps going wrong.
 *
 * Two panels answering two questions. The run list answers „what happened last
 * night". The recurrence panel answers „which product fails every night" —
 * which is the question `run_failures` was stored as rows for, and which a
 * reverse-chronological list cannot answer without the reader opening twelve
 * entries and remembering.
 *
 * Nothing here acts on a run. A run is a past fact: it cannot be re-run (a
 * second run is a different run), and deleting one removes the evidence that
 * it happened. Where a run reveals a product that keeps failing, the response
 * is to change that product.
 */
export default async function LaeufePage() {
  const result = captureLoad(() => loadRunHistory(getDb()));
  if (result.kind === "error") {
    return (
      <>
        <PageHeader title="Läufe" subtitle="Daten nicht geladen" />
        <PageBody>
          <InlineError message={result.message} />
        </PageBody>
      </>
    );
  }

  const view = result.data;
  return (
    <>
      <PageHeader
        title="Läufe"
        subtitle={
          view.basis.runsRecorded === 0
            ? "Nichts aufgezeichnet"
            : `${view.basis.runsRecorded} aufgezeichnet, seit ${view.basis.since}`
        }
      />
      <PageBody>
        {view.runs.length === 0 ? (
          <EmptyState
            title="Noch kein Lauf aufgezeichnet"
            body="Sobald der Worker gelaufen ist, steht hier, was er verbraucht und gefunden hat — und woran er gescheitert ist."
          />
        ) : (
          <div className="space-y-6">
            {view.recurring.length > 0 ? (
              <section>
                <SectionTitle>Fehler je Produkt</SectionTitle>
                <Card className="overflow-hidden">
                  <ul className="divide-y divide-line-soft">
                    {view.recurring.map((entry, index) => (
                      <RecurrenceRow
                        // Titles repeat, and a deleted product has no id left.
                        key={index}
                        entry={entry}
                        runsRecorded={view.basis.runsRecorded}
                      />
                    ))}
                  </ul>
                </Card>
                <p className="mt-2 text-[11.5px] leading-snug text-ink-fainter">
                  Gezählt über {view.basis.runsRecorded} aufgezeichnete{" "}
                  {view.basis.runsRecorded === 1 ? "Lauf" : "Läufe"} seit{" "}
                  {view.basis.since}. Was ein Produkt gerade tut, steht hier
                  nicht — das sagt erst der nächste Lauf.
                </p>
              </section>
            ) : null}

            <section>
              <SectionTitle>Läufe</SectionTitle>
              <div className="space-y-2.5">
                {view.runs.map((run) => (
                  <RunCard key={run.id} run={run} />
                ))}
              </div>
            </section>
          </div>
        )}
      </PageBody>
    </>
  );
}

function RecurrenceRow({
  entry,
  runsRecorded,
}: {
  entry: RecurringFailure;
  runsRecorded: number;
}) {
  return (
    <li className="flex items-start justify-between gap-4 px-4 py-3">
      <div className="min-w-0">
        {/*
          Named whether or not it still exists — the title is stored on the
          failure for that. A link only where there is something to link to.
        */}
        {entry.productId === null ? (
          <span className="text-[13.5px] font-semibold text-ink-strong">
            {entry.productTitle}{" "}
            <span className="font-normal text-ink-fainter">(gelöscht)</span>
          </span>
        ) : (
          <Link
            href={`/produkte/${entry.productId}`}
            className="text-[13.5px] font-semibold text-ink-strong hover:underline"
          >
            {entry.productTitle}
          </Link>
        )}

        {entry.queries.length > 0 ? (
          <div className="mt-0.5 truncate text-[11.5px] text-ink-fainter">
            {entry.queries.join(" · ")}
          </div>
        ) : null}
      </div>

      <div className="shrink-0 text-right">
        <div className="tabular text-[13px] font-semibold text-warn-deep">
          {entry.runsAffected} von {runsRecorded}{" "}
          {runsRecorded === 1 ? "Lauf" : "Läufen"}
        </div>
        <div className="text-[11px] text-ink-fainter">
          {entry.failures === 1
            ? "1 Fehler"
            : `${entry.failures} Fehler, zuletzt ${entry.lastFailedAt}`}
        </div>
      </div>
    </li>
  );
}

function RunCard({ run }: { run: RunEntry }) {
  const tone =
    run.outcome === "interrupted"
      ? "border-bad-border bg-bad-tint"
      : run.failures.length > 0
        ? "border-warn-border bg-warn-tint-faint"
        : "";

  return (
    <Card className={`px-4 py-3 ${tone}`}>
      <div className="flex items-baseline justify-between gap-4">
        <span className="text-[13px] font-semibold text-ink-strong">
          {run.startedAt}
          {run.finishedAt !== null && run.finishedAt !== run.startedAt ? (
            <span className="font-normal text-ink-fainter">
              {" "}
              bis {run.finishedAt}
            </span>
          ) : null}
          {run.onRequest ? (
            <span className="font-normal text-ink-fainter"> · auf Wunsch</span>
          ) : null}
        </span>
        <span className="text-[11.5px] font-semibold text-ink-faint">
          {run.outcome === "completed"
            ? "abgeschlossen"
            : run.outcome === "interrupted"
              ? "abgebrochen"
              : "läuft noch"}
        </span>
      </div>

      {/*
        Absent counts render as their reason, never as zeros. An interrupted
        run spent work nobody counted, and „0 Suchen" would say it spent none.
      */}
      {run.counts === null ? (
        <p className="mt-1 text-[12px] text-ink-faint">
          {run.countsAbsentBecause}
        </p>
      ) : (
        <dl className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-ink-faint">
          <Figure label="Suchen" value={run.counts.searchesUsed} />
          <Figure label="Angebote" value={run.counts.offersSeen} />
          <Figure label="Preispunkte" value={run.counts.pricePointsCreated} />
          <Figure label="Fragen" value={run.counts.reviewItemsCreated} />
          <Figure label="Alarme" value={run.counts.alertsSent} />
          {run.counts.budgetExhausted ? (
            <span className="font-semibold text-warn-deep">
              Suchbudget erschöpft
            </span>
          ) : null}
        </dl>
      )}

      {run.failures.length > 0 ? (
        <ul className="mt-2 space-y-1 border-t border-line-soft pt-2">
          {run.failures.map((failure, index) => (
            <li
              key={index}
              className="text-[11.5px] leading-snug wrap-anywhere"
            >
              <span className="font-semibold text-ink-soft">
                {failure.productTitle}
              </span>
              {failure.query !== null ? (
                <span className="text-ink-fainter"> · {failure.query}</span>
              ) : null}
              <div className="text-ink-fainter">{failure.message}</div>
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}

function Figure({ label, value }: { label: string; value: number }) {
  return (
    <span>
      <dt className="inline text-ink-fainter">{label} </dt>
      <dd className="tabular inline font-semibold text-ink-strong">{value}</dd>
    </span>
  );
}
