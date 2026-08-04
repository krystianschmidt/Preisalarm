import Link from "next/link";

import { AbsencePanel } from "@/components/detail/AbsencePanel";
import { AlertSettings } from "@/components/detail/AlertSettings";
import { SpecEditor } from "@/components/detail/SpecEditor";
import { DetailActions } from "@/components/detail/DetailActions";
import { PriceChart } from "@/components/detail/PriceChart";
import { PageBody, PageHeader } from "@/components/shell/PageHeader";
import {
  Card,
  EmptyState,
  InlineError,
  Price,
  PriceInline,
  SectionTitle,
  StatusBadge,
  TypeBadge,
} from "@/components/ui/primitives";
import { getDb } from "@/db/index";
import { loadProductDetail, type ProductDetailView } from "@/lib/view/detail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function ProduktDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const productId = Number.parseInt(id, 10);

  // The review queue's specification question links here to be answered, so it
  // arrives with the editor already open.
  const { bearbeiten } = await searchParams;
  const openEditor = bearbeiten === "1";

  let view: ProductDetailView | null = null;
  let error: string | null = null;

  if (Number.isFinite(productId)) {
    try {
      view = loadProductDetail(getDb(), productId);
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause);
    }
  }

  if (error !== null) {
    return (
      <>
        <PageHeader title="Produkt" />
        <PageBody>
          <InlineError message={error} />
        </PageBody>
      </>
    );
  }

  if (view === null) {
    return (
      <>
        <PageHeader title="Produkt nicht gefunden" />
        <PageBody>
          <EmptyState
            title="Dieses Produkt gibt es nicht"
            body="Möglicherweise wurde es gelöscht oder der Link ist veraltet."
            action={{ label: "Zur Produktliste", href: "/produkte" }}
          />
        </PageBody>
      </>
    );
  }

  const { summary, keyFigures, chart, offers, spec, specEdit, alert, absence } =
    view;

  return (
    <>
      <PageHeader title={summary.title} subtitle={summary.shortSpec} />
      <PageBody>
        <Link
          href="/produkte"
          className="mb-4 inline-block text-[12.5px] text-ink-faint hover:text-ink-soft"
        >
          ← Alle Produkte
        </Link>

        {summary.delta?.targetReached ? (
          <div className="mb-4 rounded-[var(--radius-card)] border border-good-border bg-good-tint px-4 py-3">
            <span className="text-[13.5px] font-semibold text-good-strong">
              {/*
                This one was never wrong — it reassembled amount and label by
                hand and produced the right text. It goes through the paired
                rendering anyway: hand-reassembly is the step that the pairing
                exists to remove, and a correct example of it is what makes the
                next one look reasonable.
              */}
              🎉 Preisziel erreicht – bestes Angebot{" "}
              <PriceInline view={summary.price} fallback="unbekannt" />
            </span>
          </div>
        ) : null}

        {summary.status === "paused" ? (
          <div className="mb-4 rounded-[var(--radius-card)] border border-line bg-row-hover px-4 py-3">
            <span className="text-[13.5px] font-semibold text-ink-muted">
              ⏸ Tracking pausiert
            </span>
          </div>
        ) : null}

        {summary.awaitingClarification ? (
          <div className="mb-4 rounded-[var(--radius-card)] border border-warn-border bg-warn-tint px-4 py-3">
            <span className="text-[13.5px] font-semibold text-warn-deep">
              Angebote gefunden, aber noch nicht eindeutig zuzuordnen – Prüfung
              nötig.
            </span>
          </div>
        ) : null}

        <Card className="mb-5 overflow-hidden">
          <div className="flex items-center gap-2.5 px-5 py-4">
            <h2 className="text-[16px] font-bold tracking-tight text-ink-strong">
              {summary.title}
            </h2>
            <TypeBadge type={summary.type} />
            <StatusBadge token={summary.statusToken} />
            <div className="ml-auto">
              <DetailActions
                productId={summary.id}
                title={summary.title}
                status={summary.status}
              />
            </div>
          </div>

          <div className="grid grid-cols-5 gap-px bg-line-soft">
            {keyFigures.map((figure) => (
              <div key={figure.label} className="bg-card px-5 py-3.5">
                <div className="text-[11px] font-bold uppercase tracking-wide text-ink-faint">
                  {figure.label}
                </div>
                <div
                  className={[
                    "mt-1 text-[17px] font-semibold",
                    figure.kind === "text" ? "tabular" : "",
                    figure.tone === "good"
                      ? "text-good-strong"
                      : figure.tone === "bad"
                        ? "text-price-up"
                        : "text-ink-strong",
                  ].join(" ")}
                >
                  {/*
                    A price carries its unit; a merchant count and a percentage
                    have none to carry. The discriminant makes that the type's
                    business rather than each call site's.
                  */}
                  {figure.kind === "price" ? (
                    <PriceInline
                      view={figure.view}
                      fallback={figure.emptyLabel}
                    />
                  ) : (
                    figure.value
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>

        {/*
          Directly under the key figures, because it explains the dashes in
          them. It renders nothing for a product no run has reached yet — that
          is ordinary waiting, not a finding.
        */}
        {absence === null ? null : (
          <AbsencePanel absence={absence} productId={summary.id} />
        )}

        <Card className="mb-5 px-5 py-4">
          <SectionTitle>Preisverlauf</SectionTitle>
          {chart.tooFewPoints ? (
            <p className="py-16 text-center text-[13px] text-ink-faint">
              Noch wenig Verlauf – es braucht mindestens zwei Messungen für eine
              Linie.
            </p>
          ) : (
            <PriceChart
              points={chart.points}
              targetValue={chart.targetValue}
              targetLabel={chart.targetLabel}
              now={chart.now}
            />
          )}
        </Card>

        <div className="grid grid-cols-[1.5fr_1fr] gap-5">
          <section>
            <SectionTitle>Aktuelle Angebote</SectionTitle>
            <Card>
              {offers.length === 0 ? (
                <p className="px-4 py-8 text-center text-[13px] text-ink-faint">
                  Aktuell keine passenden Angebote.
                </p>
              ) : (
                <ul className="divide-y divide-line-soft">
                  {offers.map((offer, index) => (
                    <li
                      key={`${offer.url ?? offer.publishedTitle}-${index}`}
                      className="flex items-start gap-3 px-4 py-3"
                    >
                      <span
                        className={[
                          "mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px]",
                          offer.matchState === "verified"
                            ? "bg-good-tint text-good-strong"
                            : "bg-warn-tint text-warn-deep",
                        ].join(" ")}
                        title={
                          offer.matchState === "verified"
                            ? "Verifiziert"
                            : "In Review"
                        }
                      >
                        {offer.matchState === "verified" ? "✓" : "⚠"}
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13px] font-medium text-ink-strong">
                          {offer.publishedTitle}
                        </div>
                        <div className="mt-0.5 text-[11.5px] text-ink-faint">
                          {offer.merchant} · zuletzt {offer.seen}
                          {offer.quantityMismatch
                            ? " · andere Stückzahl als gesucht"
                            : ""}
                        </div>
                        {offer.reviewReason ? (
                          <div className="mt-1 text-[11.5px] text-warn-deep">
                            {offer.reviewReason}
                          </div>
                        ) : null}
                      </div>

                      <div className="shrink-0 text-right">
                        <Price view={offer.price} />
                        {offer.url ? (
                          <a
                            href={offer.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-0.5 block text-[11.5px] text-accent hover:underline"
                          >
                            Zum Shop ↗
                          </a>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </section>

          <section className="space-y-5">
            <div>
              <SectionTitle>Spezifikation</SectionTitle>
              <Card className="px-4 py-3">
                <dl className="space-y-2">
                  {spec.map((entry) => (
                    <div
                      key={entry.label}
                      className="flex items-start justify-between gap-3"
                    >
                      <dt className="text-[12px] text-ink-faint">
                        {entry.label}
                      </dt>
                      <dd className="text-right text-[12.5px] font-medium text-ink-strong">
                        {entry.value}
                        {entry.note ? (
                          <span className="mt-0.5 block text-[10.5px] font-normal text-ink-faint">
                            {entry.note}
                          </span>
                        ) : null}
                      </dd>
                    </div>
                  ))}
                </dl>
                <SpecEditor
                  productId={summary.id}
                  initial={specEdit}
                  startOpen={openEditor}
                />
              </Card>
            </div>

            <div>
              <SectionTitle>Alarm</SectionTitle>
              <Card className="px-4 py-3">
                <AlertSettings productId={summary.id} config={alert} />
              </Card>
            </div>
          </section>
        </div>
      </PageBody>
    </>
  );
}
