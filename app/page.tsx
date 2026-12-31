import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { PageBody, PageHeader } from "@/components/shell/PageHeader";
import {
  Card,
  Delta,
  EmptyState,
  InlineError,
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
        subtitle="Überblick über alle überwachten Produkte"
      />
      <PageBody>
        {error !== null ? <InlineError message={error} /> : null}

        {view === null ? null : view.isEmpty ? (
          <EmptyState
            title="Noch keine Produkte"
            body="Lege dein erstes Produkt an – definieren, tracken, benachrichtigen lassen."
            action={{ label: "+ Neues Produkt", href: "/produkte/neu" }}
          />
        ) : (
          <>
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

            <section className="mb-6">
              <SectionTitle>Aufmerksamkeit nötig</SectionTitle>
              <Card>
                {view.attention.length === 0 ? (
                  <p className="px-4 py-6 text-center text-[13px] text-ink-faint">
                    Nichts zu tun – alle Treffer sind geprüft und kein Preis ist
                    gestiegen.
                  </p>
                ) : (
                  <ul className="divide-y divide-line-soft">
                    {view.attention.map((entry, index) => (
                      <li key={`${entry.productId}-${index}`}>
                        <Link
                          href={`/produkte/${entry.productId}`}
                          className="flex items-center justify-between px-4 py-3 hover:bg-row-hover"
                        >
                          <span className="text-[13.5px] font-semibold text-ink-strong">
                            {entry.title}
                          </span>
                          <span
                            className={`text-[12px] ${
                              entry.tone === "up"
                                ? "text-price-up"
                                : "text-warn-deep"
                            }`}
                          >
                            {entry.reason}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </section>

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
                <SectionTitle>Beobachtet</SectionTitle>
                <Card>
                  <ul className="divide-y divide-line-soft">
                    {view.watchlist.map((product) => (
                      <li key={product.id}>
                        <Link
                          href={`/produkte/${product.id}`}
                          className="flex items-center gap-3 px-4 py-3 hover:bg-row-hover"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="truncate text-[13.5px] font-semibold text-ink-strong">
                                {product.title}
                              </span>
                              <StatusBadge token={product.statusToken} />
                            </div>
                            <div className="mt-0.5 truncate text-[11.5px] text-ink-faint">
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
