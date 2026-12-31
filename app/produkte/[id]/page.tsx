import type { Metadata } from "next";
import Link from "next/link";
import { cache } from "react";

import { AbsencePanel } from "@/components/detail/AbsencePanel";
import { AlertSettings } from "@/components/detail/AlertSettings";
import { SpecEditor } from "@/components/detail/SpecEditor";
import { DetailActions } from "@/components/detail/DetailActions";
import { OfferList } from "@/components/detail/OfferList";
import { PriceChart } from "@/components/detail/PriceChart";
import { SearchAnswer, SearchNow } from "@/components/search/SearchNow";
import { SearchRhythm } from "@/components/search/SearchRhythm";
import { PageBody, PageHeader } from "@/components/shell/PageHeader";
import {
  Card,
  EmptyState,
  InlineError,
  PriceInline,
  SectionTitle,
  StatusBadge,
  TypeBadge,
} from "@/components/ui/primitives";
import { getDb } from "@/db/index";
import { coerceId } from "@/lib/actions";
import { loadProductDetail, type ProductDetailView } from "@/lib/view/detail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Read once per request, for the tab's title and the page alike. */
const loadView = cache((productId: number) =>
  loadProductDetail(getDb(), productId),
);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const productId = coerceId((await params).id);
  try {
    const view = productId === null ? null : loadView(productId);
    return { title: view?.summary.title ?? "Produkt nicht gefunden" };
  } catch {
    // The page reports it; a title that throws would replace the page.
    return { title: "Produkt" };
  }
}

export default async function ProduktDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const productId = coerceId((await params).id);

  // The review queue's specification question links here to be answered, so it
  // arrives with the editor already open.
  const { bearbeiten } = await searchParams;
  const openEditor = bearbeiten === "1";

  let view: ProductDetailView | null = null;
  let error: string | null = null;

  if (productId !== null) {
    try {
      view = loadView(productId);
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

  const {
    summary,
    search,
    searchInterval,
    keyFigures,
    chart,
    offers,
    spec,
    specEdit,
    alert,
    absence,
  } = view;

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
          <div className="flex flex-wrap items-center gap-2.5 px-4 py-4 md:px-5">
            <h2 className="text-[16px] font-bold tracking-tight wrap-anywhere text-ink-strong">
              {summary.title}
            </h2>
            <TypeBadge type={summary.type} />
            <StatusBadge token={summary.statusToken} />
            <div className="md:ml-auto">
              <DetailActions
                productId={summary.id}
                title={summary.title}
                status={summary.status}
              />
            </div>
          </div>

          {summary.status === "paused" ? null : (
            <div className="space-y-2 border-t border-line-soft px-4 py-3 md:px-5">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                <SearchNow productId={summary.id} search={search} />
                <div className="md:ml-auto">
                  <SearchRhythm
                    productId={summary.id}
                    interval={searchInterval}
                  />
                </div>
              </div>
              <p className="text-[12px] text-ink-faint">{search.line}</p>
              <SearchAnswer search={search} />
            </div>
          )}

          <div className="grid grid-cols-2 gap-px border-t border-line-soft bg-line-soft md:grid-cols-5">
            {keyFigures.map((figure) => (
              <div key={figure.label} className="bg-card px-4 py-3.5 md:px-5">
                <div className="text-[11px] font-bold uppercase tracking-wide text-ink-faint">
                  {figure.label}
                </div>
                <div
                  className={[
                    "mt-1 text-[17px] font-semibold",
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
                  ) : figure.value === null ? (
                    <span className="text-ink-fainter">
                      {figure.emptyLabel}
                    </span>
                  ) : (
                    <span className="tabular">{figure.value}</span>
                  )}
                </div>
                {figure.kind === "price" && figure.note !== undefined ? (
                  <div className="mt-0.5 text-[11px] text-ink-faint">
                    {figure.note}
                  </div>
                ) : null}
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

        <Card className="mb-5 px-3 py-4 md:px-5">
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
              currencySymbol={chart.currencySymbol}
              now={chart.now}
            />
          )}
        </Card>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <OfferList productId={summary.id} offers={offers} />

          <section className="space-y-5">
            <div>
              <SectionTitle>Spezifikation</SectionTitle>
              <Card className="px-4 py-3">
                <dl className="space-y-2">
                  {spec.map((entry, index) => (
                    <div
                      // Not the label: a specification that contradicts itself
                      // states its condition twice.
                      key={index}
                      className="flex items-start justify-between gap-3"
                    >
                      <dt className="text-[12px] text-ink-faint">
                        {entry.label}
                      </dt>
                      <dd className="text-right text-[12.5px] font-medium wrap-anywhere text-ink-strong">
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
                <AlertSettings
                  key={`${alert.amountValue} ${alert.scope}`}
                  productId={summary.id}
                  config={alert}
                />
              </Card>
            </div>
          </section>
        </div>
      </PageBody>
    </>
  );
}
