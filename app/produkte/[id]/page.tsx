import type { Metadata } from "next";
import Link from "next/link";
import { cache } from "react";

import { AbsencePanel } from "@/components/detail/AbsencePanel";
import { AlertSettings } from "@/components/detail/AlertSettings";
import { DetailActions } from "@/components/detail/DetailActions";
import { MeasurementList } from "@/components/detail/MeasurementList";
import { PriceChart } from "@/components/detail/PriceChart";
import { Ads } from "@/components/market/Ads";
import { Models } from "@/components/market/Models";
import { Recommendations } from "@/components/market/Recommendations";
import { SortedOut } from "@/components/market/SortedOut";
import { RequestAnswer } from "@/components/search/RequestButton";
import { SearchNow } from "@/components/search/SearchNow";
import { SearchRhythm } from "@/components/search/SearchRhythm";
import { PageBody, PageHeader } from "@/components/shell/PageHeader";
import { buttonClass, QUIET_BUTTON } from "@/components/ui/button";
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
import { readOfferFilter, type OfferFilter } from "@/lib/ui/offer-filter";
import { countOf } from "@/lib/ui/text";
import { loadProductDetail, type ProductDetailView } from "@/lib/view/detail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Read once per request, for the tab's title and the page alike. */
const loadView = cache(
  (
    productId: number,
    condition: OfferFilter["condition"],
    variant: OfferFilter["variant"],
  ) =>
    loadProductDetail(getDb(), productId, { filter: { condition, variant } }),
);

/** By its parts: `cache` tells two calls apart by what they are given. */
async function viewFor(
  productId: number,
  { searchParams }: PageProps,
): Promise<ProductDetailView | null> {
  const { condition, variant } = readOfferFilter(await searchParams);
  return loadView(productId, condition, variant);
}

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  const productId = coerceId((await props.params).id);
  try {
    const view = productId === null ? null : await viewFor(productId, props);
    return { title: view?.summary.title ?? "Produkt nicht gefunden" };
  } catch {
    // The page reports it; a title that throws would replace the page.
    return { title: "Produkt" };
  }
}

export default async function ProduktDetailPage(props: PageProps) {
  const productId = coerceId((await props.params).id);

  let view: ProductDetailView | null = null;
  let error: string | null = null;

  if (productId !== null) {
    try {
      view = await viewFor(productId, props);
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
    market,
    details,
    elsewhere,
    measurements,
    openQuestions,
    contradiction,
    suggestAssistant,
    spec,
    alert,
    purchase,
    absence,
  } = view;
  const isBought = summary.status === "done";
  const editor = `/produkte/${summary.id}/bearbeiten`;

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

        {summary.delta?.targetReached && !isBought ? (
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
              ⏸ Pausiert. Es wird nicht gesucht und nichts gemeldet.
            </span>
          </div>
        ) : null}

        {summary.purchase === null ? null : (
          <div className="mb-4 rounded-[var(--radius-card)] border border-line bg-row-hover px-4 py-3 text-[13.5px] text-ink-muted">
            <span className="font-semibold text-ink-strong">
              ✓ Gekauft am {summary.purchase.on}
              {summary.purchase.from === null
                ? ""
                : ` bei ${summary.purchase.from}`}
              .
            </span>{" "}
            Es wird nicht mehr gesucht.
          </div>
        )}

        {contradiction === null || isBought ? null : (
          <Notice
            text={contradiction}
            action={{ label: "Regeln ändern", href: editor }}
          />
        )}

        {openQuestions === 0 || isBought ? null : (
          <Notice
            text={`${countOf(openQuestions, "Angebot braucht", "Angebote brauchen")} deine Entscheidung.`}
            action={{
              label: "Ansehen",
              href: `/review#produkt-${summary.id}`,
            }}
          />
        )}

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
                quantity={summary.quantity}
                currencySymbol={alert.currencySymbol}
                purchase={purchase}
              />
            </div>
          </div>

          {summary.status !== "active" ? null : (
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
              <RequestAnswer request={search} />
            </div>
          )}

          <div className="grid grid-cols-2 gap-px border-t border-line-soft bg-line-soft md:grid-cols-5">
            {keyFigures.map((figure) => (
              <div
                key={figure.label}
                className="bg-card px-4 py-3.5 max-md:last:odd:col-span-2 md:px-5"
              >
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
        {absence === null || isBought ? null : (
          <AbsencePanel absence={absence} productId={summary.id} />
        )}

        {isBought ? null : (
          <Recommendations productId={summary.id} market={market} />
        )}

        <div className="grid grid-cols-1 gap-5 md:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
          <div className="space-y-5">
            <Models productId={summary.id} market={market} details={details} />

            {suggestAssistant && !isBought ? (
              <p className="text-[12px] leading-snug text-ink-faint">
                Die KI-Hilfe ist aus. Sie erkennt am Titel Zubehör, falsche und
                gleiche Modelle, für wenige Cent im Monat.{" "}
                <Link
                  href="/einstellungen"
                  className="font-semibold text-accent hover:underline"
                >
                  Einschalten
                </Link>
              </p>
            ) : null}

            <Ads
              productId={summary.id}
              ads={market.ads}
              elsewhere={elsewhere}
            />

            <Card className="px-3 py-4 md:px-5">
              <div className="flex items-baseline justify-between gap-3">
                <SectionTitle>Preisverlauf</SectionTitle>
                {chart.points.length === 0 ? null : (
                  <a
                    href={`/produkte/${summary.id}/verlauf.csv`}
                    download
                    className={QUIET_BUTTON}
                  >
                    Als Tabelle laden
                  </a>
                )}
              </div>
              {chart.tooFewPoints ? (
                <p className="py-10 text-center text-[13px] text-ink-faint">
                  Noch wenig Verlauf – es braucht mindestens zwei Messungen für
                  eine Linie.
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

            <SortedOut productId={summary.id} market={market} />
            <MeasurementList
              productId={summary.id}
              measurements={measurements}
            />
          </div>

          <aside className="space-y-5">
            {isBought ? null : (
              <section>
                <SectionTitle>Alarm</SectionTitle>
                <Card className="px-4 py-3">
                  <AlertSettings productId={summary.id} config={alert} />
                </Card>
              </section>
            )}

            <section>
              <SectionTitle>Wonach gesucht wird</SectionTitle>
              <Card className="px-4 py-3">
                <dl className="space-y-2">
                  {spec.map((entry, index) => (
                    <div
                      // Not the label: a specification that contradicts itself
                      // states its condition twice.
                      key={index}
                      className="flex items-start justify-between gap-3"
                    >
                      <dt className="max-w-[55%] shrink-0 text-[12px] text-ink-faint">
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
                {isBought ? null : (
                  <Link
                    href={editor}
                    className={`mt-3 w-full ${buttonClass("secondary")}`}
                  >
                    Bearbeiten
                  </Link>
                )}
              </Card>
            </section>
          </aside>
        </div>
      </PageBody>
    </>
  );
}

/** Something the user should do, and the way there. */
function Notice({
  text,
  action,
}: {
  text: string;
  action: { label: string; href: string };
}) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-[var(--radius-card)] border border-warn-border bg-warn-tint px-4 py-3 text-[13.5px] font-semibold text-warn-deep">
      <span className="min-w-0">{text}</span>
      <Link href={action.href} className="underline underline-offset-2">
        {action.label}
      </Link>
    </div>
  );
}
