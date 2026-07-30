import Link from "next/link";

import { PageBody, PageHeader } from "@/components/shell/PageHeader";
import {
  Card,
  EmptyState,
  InlineError,
  Price,
  SectionTitle,
} from "@/components/ui/primitives";
import { getDb } from "@/db/index";
import { loadAlertHistory, type AlertEntry } from "@/lib/view/alerts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function AlarmePage() {
  let groups: Awaited<ReturnType<typeof loadAlertHistory>> = [];
  let error: string | null = null;

  try {
    // The moment comes from here, not from a component: grouping needs "now",
    // and a clock read during render is impure.
    groups = loadAlertHistory(getDb(), new Date());
  } catch (cause) {
    error = cause instanceof Error ? cause.message : String(cause);
  }

  const total = groups.reduce((sum, group) => sum + group.entries.length, 0);

  return (
    <>
      <PageHeader
        title="Alarme"
        subtitle={total === 1 ? "1 gemeldet" : `${total} gemeldet`}
      />
      <PageBody>
        {error !== null ? <InlineError message={error} /> : null}

        {total === 0 ? (
          <EmptyState
            title="Noch keine Alarme ausgelöst"
            body="Sobald ein Preis sein Ziel unterschreitet, wird hier festgehalten, was gemeldet wurde."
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
          {entry.merchant ?? "Händler unbekannt"} · {entry.sentAt} ·{" "}
          {/*
            The channel that accepted the message. Not a delivery claim: no
            notification from this project has ever been verified as received.
          */}
          über {entry.channel} gesendet
        </div>

        {entry.reasonUnknown ? (
          <p className="mt-1 text-[11.5px] text-warn-strong">
            Preisziel von damals nicht aufgezeichnet — rechts steht, was der
            Händler verlangte, nicht wogegen verglichen wurde.
          </p>
        ) : null}
      </div>

      <div className="flex shrink-0 flex-col items-end">
        {/*
          The compared value when it was recorded, the merchant's own listing
          otherwise. Never both silently: the label says which one this is.
        */}
        <Price
          view={entry.triggeringPrice ?? entry.listedPrice}
          size="lg"
          tone={entry.reasonUnknown ? "neutral" : "good"}
        />

        {entry.threshold !== null ? (
          // The target shares the basis of the value above it by construction,
          // so its unit is stated once rather than repeated on both lines.
          <div className="mt-0.5 flex items-baseline gap-1 text-[11.5px] text-ink-faint">
            <span className="tabular">Ziel {entry.threshold.formatted}</span>
            {entry.delta !== null ? (
              <span className="tabular font-semibold text-good-strong">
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
