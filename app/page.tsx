import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { News } from "@/components/dashboard/News";
import { PageBody, PageHeader } from "@/components/shell/PageHeader";
import {
  Card,
  Delta,
  EmptyState,
  InlineError,
  OnRequest,
  Price,
  PriceInline,
  SectionTitle,
  Sparkline,
  StatusBadge,
} from "@/components/ui/primitives";
import { getDb } from "@/db/index";
import { hasCompletedOnboarding } from "@/lib/onboarding-state";
import { loadDashboard, type DashboardView } from "@/lib/view/dashboard";
import { shouldShowOnboarding } from "@/lib/view/onboarding";

// better-sqlite3 is a native module: this must not run on the Edge runtime.
export const runtime = "nodejs";
// Read at request time — never prerendered with build-time data baked in.
export const dynamic = "force-dynamic";

/** Whole, because the layout's template skips the page beside it. */
export const metadata: Metadata = { title: "Übersicht · Preiswächter" };

export default async function DashboardPage() {
  let view: DashboardView | null = null;
  let error: string | null = null;

  try {
    view = loadDashboard(getDb());
  } catch (cause) {
    error = cause instanceof Error ? cause.message : String(cause);
  }

  if (
    view !== null &&
    view.isEmpty &&
    shouldShowOnboarding({
      productState: "empty",
      completed: await hasCompletedOnboarding(),
    })
  ) {
    redirect("/willkommen");
  }

  return (
    <>
      <PageHeader
        title="Übersicht"
        subtitle="Was sich bei deinen Produkten getan hat"
      />
      <PageBody>
        {error !== null ? <InlineError message={error} /> : null}

        {view === null ? null : view.isEmpty ? (
          <EmptyState
            title="Noch keine Produkte"
            body="Beschreibe, was du suchst. Die App sucht jeden Tag und meldet sich, wenn der Preis stimmt."
            action={{ label: "+ Neues Produkt", href: "/produkte/neu" }}
          />
        ) : (
          <>
            {view.problem === null ? null : (
              <div className="mb-4 rounded-[var(--radius-card)] border border-bad-border bg-bad-tint px-4 py-3 text-[13px] leading-snug text-bad-strong">
                <p className="font-semibold">{view.problem.title}</p>
                <p className="mt-0.5">{view.problem.text}</p>
              </div>
            )}

            <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
              {view.kpis.map((kpi) => (
                <Link key={kpi.label} href={kpi.href}>
                  <Card
                    className={[
                      "px-[18px] py-[17px] transition-shadow hover:shadow-md",
                      kpi.tone === "good"
                        ? "border-good-border bg-good-tint-faint"
                        : kpi.tone === "warn"
                          ? "border-warn-border bg-warn-tint-faint"
                          : "",
                    ].join(" ")}
                  >
                    <div className="text-[11.5px] font-bold uppercase tracking-wide text-ink-faint">
                      {kpi.label}
                    </div>
                    <div
                      className={[
                        "mt-1.5 text-[30px] font-bold tracking-tight tabular",
                        kpi.tone === "good"
                          ? "text-good-strong"
                          : kpi.tone === "warn"
                            ? "text-warn-deep"
                            : "text-ink-strong",
                      ].join(" ")}
                    >
                      {kpi.value}
                    </div>
                    <div className="mt-0.5 text-[11.5px] text-ink-faint">
                      {kpi.caption}
                    </div>
                  </Card>
                </Link>
              ))}
            </div>

            {view.attention.length === 0 ? null : (
              <section className="mb-6">
                <SectionTitle>Hier wirst du gebraucht</SectionTitle>
                <Card>
                  <ul className="divide-y divide-line-soft">
                    {view.attention.map((entry) => (
                      <li key={`${entry.productId} ${entry.reason}`}>
                        <Link
                          href={entry.href}
                          className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-row-hover"
                        >
                          <span className="min-w-0 truncate text-[13.5px] font-semibold text-ink-strong">
                            {entry.title}
                          </span>
                          <span className="text-right text-[12px] text-warn-deep">
                            {entry.reason}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </Card>
              </section>
            )}

            <News news={view.news} />

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {/*
                Deliberately not linked to /alarme. Reaching a target and having
                been notified are different facts: a paused product, alerting
                switched off, and the dedup rule all break the correspondence.
                A link here would read as "these were announced". The rows lead
                to the product; the alert log is reached from the sidebar.
              */}
              <section>
                <SectionTitle>Zuletzt erreichte Ziele</SectionTitle>
                {view.reachedTargets.length === 0 ? (
                  <Card>
                    <p className="px-4 py-6 text-center text-[13px] text-ink-faint">
                      Noch kein Preisziel erreicht.
                    </p>
                  </Card>
                ) : (
                  <div className="space-y-3">
                    {view.reachedTargets.map(({ product, since }) => (
                      <Card key={product.id} className="px-4 py-3.5">
                        <Link href={`/produkte/${product.id}`}>
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="truncate text-[13.5px] font-semibold text-ink-strong">
                                {product.title}
                              </div>
                              <div className="mt-0.5 text-[11.5px] text-ink-faint">
                                {/*
                                  The label travels with the amount. This line
                                  used to print the target alone beside a
                                  labelled current price — the same reading
                                  error the paired value exists to prevent.
                                */}
                                Ziel <PriceInline view={product.target} /> ·
                                erreicht seit {since}
                              </div>
                            </div>
                            <Price view={product.price} tone="good" size="lg" />
                          </div>
                        </Link>
                      </Card>
                    ))}
                  </div>
                )}
              </section>

              <section>
                <div className="flex items-baseline justify-between gap-3">
                  <SectionTitle>Beobachtet</SectionTitle>
                  {view.unlisted === 0 ? null : (
                    <Link
                      href="/produkte"
                      className="text-[12px] font-semibold text-accent hover:underline"
                    >
                      {view.unlisted} weitere
                    </Link>
                  )}
                </div>
                <Card>
                  {view.watchlist.length > 0 ? null : (
                    <p className="px-4 py-6 text-center text-[13px] text-ink-faint">
                      Gerade wird nichts beobachtet.
                    </p>
                  )}
                  <ul className="divide-y divide-line-soft">
                    {view.watchlist.map((product) => (
                      <li key={product.id}>
                        <Link
                          href={`/produkte/${product.id}`}
                          className="flex items-center gap-3 px-4 py-3 hover:bg-row-hover"
                        >
                          <div className="min-w-0 flex-1">
                            {/* Side by side, a phone would show half a title. */}
                            <div className="flex flex-col items-start gap-1 md:flex-row md:items-center md:gap-2">
                              <span className="max-w-full truncate text-[13.5px] font-semibold text-ink-strong">
                                {product.title}
                              </span>
                              <div className="flex items-center gap-2">
                                <StatusBadge token={product.statusToken} />
                                {product.onRequestOnly ? (
                                  <OnRequest className="md:hidden" />
                                ) : null}
                              </div>
                            </div>
                            <div className="mt-0.5 hidden truncate text-[11.5px] text-ink-faint md:block">
                              {product.onRequestOnly ? (
                                <>
                                  <OnRequest /> ·{" "}
                                </>
                              ) : null}
                              {product.shortSpec}
                            </div>
                          </div>
                          <Sparkline
                            path={product.sparkline}
                            trend={product.sparklineTrend}
                            className="hidden h-5 w-[62px] md:block"
                          />
                          <Price view={product.price} />
                          <Delta view={product.delta} />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </Card>
              </section>
            </div>
          </>
        )}
      </PageBody>
    </>
  );
}
