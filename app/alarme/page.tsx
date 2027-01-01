import type { Metadata } from "next";
import Link from "next/link";

import { PageBody, PageHeader } from "@/components/shell/PageHeader";
import {
  Card,
  EmptyState,
  InlineError,
  Price,
  PriceInline,
  SectionTitle,
} from "@/components/ui/primitives";
import { getDb } from "@/db/index";
import { loadAlertHistory, type AlertEntry } from "@/lib/view/alerts";
import { captureLoad } from "@/lib/view/load";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Alarme" };

export default async function AlarmePage() {
  const result = captureLoad(() => {
    // The moment comes from here, not from a component: grouping needs "now",
    // and a clock read during render is impure.
    return loadAlertHistory(getDb(), new Date());
  });
  if (result.kind === "error") {
    return (
      <>
        <PageHeader title="Alarme" subtitle="Daten nicht geladen" />
        <PageBody>
          <InlineError message={result.message} />
        </PageBody>
      </>
    );
  }

  const groups = result.data;
  const total = groups.reduce((sum, group) => sum + group.entries.length, 0);

  return (
    <>
      <PageHeader
        title="Alarme"
        subtitle={total === 1 ? "1 gemeldet" : `${total} gemeldet`}
      />
      <PageBody>
        {total === 0 ? (
          <EmptyState
            title="Noch nichts gemeldet"
            body="Hier steht, was dir gemeldet wurde. Wann das passiert, stellst du auf der Seite des Produkts unter „Alarm“ ein."
          />
        ) : (
          <div className="space-y-6">
            {groups.map((group) => (
              <section key={group.key}>
                <SectionTitle>{group.label}</SectionTitle>
                <Card className="overflow-hidden">
                  <ul className="divide-y divide-line-soft">
                    {group.entries.map((entry) => (
                      <AlertRow key={entry.id} entry={entry} />
                    ))}
                  </ul>
                </Card>
              </section>
            ))}
          </div>
        )}
      </PageBody>
    </>
  );
}

function AlertRow({ entry }: { entry: AlertEntry }) {
  const price = entry.triggeringPrice ?? entry.listedPrice;
  return (
    <li className="flex items-start justify-between gap-4 px-4 py-3">
      <div className="min-w-0">
        <Link
          href={`/produkte/${entry.productId}`}
          className="text-[13.5px] font-semibold text-ink-strong hover:underline"
        >
          {entry.productTitle}
        </Link>

        <div className="mt-0.5 text-[11.5px] text-ink-faint">
          <span className="font-semibold text-ink-soft">{entry.subject}</span>
          {entry.merchant === null || entry.named.length > 0
            ? ""
            : ` · ${entry.merchant}`}{" "}
          · {entry.sentAt} ·{" "}
          {/*
            The channel that accepted the message. Not a delivery claim: no
            notification from this project has ever been verified as received.
          */}
          über {entry.channel} gesendet
          {entry.heldUntil === null ? "" : `, ${entry.heldUntil}`}
        </div>

        {entry.named.length === 0 ? null : (
          <ul className="mt-1 space-y-0.5 text-[12px] text-ink-soft">
            {entry.named.map((line, index) => (
              <li key={index} className="wrap-anywhere">
                {line}
              </li>
            ))}
          </ul>
        )}

        {entry.reasonUnknown ? (
          <p className="mt-1 text-[11.5px] text-warn-deep">
            Preisziel von damals nicht aufgezeichnet — rechts steht, was der
            Händler verlangte, nicht wogegen verglichen wurde.
          </p>
        ) : null}

        {entry.withdrawn !== null ? (
          <p className="mt-1 text-[11.5px] text-ink-soft">
            Messung später verworfen: {entry.withdrawn.reason} ·{" "}
            {entry.withdrawn.at}
          </p>
        ) : null}
      </div>

      <div className="flex shrink-0 flex-col items-end">
        {/*
          The compared value when it was recorded, the merchant's own listing
          otherwise. Never both silently: the label says which one this is.
        */}
        {price === null ? null : (
          <Price
            view={price}
            size="lg"
            tone={
              entry.reasonUnknown || entry.withdrawn !== null
                ? "neutral"
                : "good"
            }
          />
        )}

        {entry.threshold !== null ? (
          <div className="mt-0.5 flex items-baseline gap-1 text-[11.5px] text-ink-faint">
            {/*
              This used to print the amount alone, arguing the unit was already
              stated on the value stacked above. In a column being scanned that
              asks the reader to carry a label across from the neighbouring
              line — the judgement is withdrawn, not merely overridden.
            */}
            <span>
              Ziel <PriceInline view={entry.threshold} />
            </span>
            {entry.delta !== null ? (
              <span
                className={`tabular font-semibold ${
                  entry.withdrawn === null ? "text-good-strong" : ""
                }`}
              >
                {entry.delta}
              </span>
            ) : null}
          </div>
        ) : null}

        {entry.offerUrl !== null ? (
          <a
            href={entry.offerUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-0.5 inline-block text-[11.5px] text-accent hover:underline"
          >
            Zum Angebot
          </a>
        ) : null}
      </div>
    </li>
  );
}
