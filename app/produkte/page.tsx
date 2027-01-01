import type { Metadata } from "next";
import Link from "next/link";

import { FilterBar } from "@/components/produkte/FilterBar";
import { RowActions } from "@/components/produkte/RowActions";
import { RequestAnswer } from "@/components/search/RequestButton";
import { SearchNow } from "@/components/search/SearchNow";
import { PageBody, PageHeader } from "@/components/shell/PageHeader";
import {
  Card,
  Delta,
  EmptyState,
  InlineError,
  Price,
  PriceInline,
  Rhythm,
  Sparkline,
  StatusBadge,
  TypeBadge,
} from "@/components/ui/primitives";
import { getDb } from "@/db/index";
import type { ProductStatus } from "@/db/schema";
import {
  applyFilters,
  isNarrowed,
  readFilters,
} from "@/lib/ui/product-filters";
import { captureLoad } from "@/lib/view/load";
import { loadProductSummaries } from "@/lib/view/product";
import { loadSearchOfAll } from "@/lib/view/search";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Produkte" };

// Every row is a grid of its own. Without the zero minimum a wide price moves
// the columns of its row out of line with the others. A phone shows the product,
// its price and the menu; the rest is one tap away.
const GRID =
  "grid grid-cols-[minmax(0,1fr)_auto_32px] gap-3 items-center md:grid-cols-[minmax(0,2.3fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,.75fr)_minmax(0,.9fr)_minmax(0,.9fr)_40px] md:gap-3.5";

export default async function ProduktePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const filters = readFilters(await searchParams);

  const result = captureLoad(() => {
    const db = getDb();
    return { all: loadProductSummaries(db), search: loadSearchOfAll(db) };
  });
  if (result.kind === "error") {
    return (
      <>
        <PageHeader title="Produkte" subtitle="Daten nicht geladen" />
        <PageBody>
          <InlineError message={result.message} />
        </PageBody>
      </>
    );
  }

  const { all, search } = result.data;
  const visible = applyFilters(all, filters);
  const count = (status: ProductStatus) =>
    all.filter((product) => product.status === status).length;
  const [active, paused, bought] = [
    count("active"),
    count("paused"),
    count("done"),
  ];

  return (
    <>
      <PageHeader
        title="Produkte"
        subtitle={[
          `${active} beobachtet`,
          ...(paused > 0 ? [`${paused} pausiert`] : []),
          ...(bought > 0 ? [`${bought} gekauft`] : []),
        ].join(" · ")}
      />
      <PageBody>
        <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          {active === 0 ? null : <SearchNow productId={null} search={search} />}
          <RequestAnswer request={search} />
        </div>
        <FilterBar filters={filters} />

        {all.length === 0 ? (
          <EmptyState
            title="Noch keine Produkte"
            body="Beschreibe, was du suchst. Den Rest macht die App."
            action={{ label: "+ Neues Produkt", href: "/produkte/neu" }}
          />
        ) : visible.length === 0 && isNarrowed(filters) ? (
          <EmptyState
            title="Keine Produkte für diesen Filter"
            body="Für die gewählte Kombination gibt es keine Treffer."
            action={{ label: "Filter zurücksetzen", href: "/produkte" }}
          />
        ) : (
          // Rounded row by row instead of cut off as a whole, because the menu
          // of the last rows reaches beyond the card. Isolated, so that no row
          // comes to lie above the page header while scrolling.
          <Card className="isolate">
            <div
              className={`${GRID} hidden rounded-t-[var(--radius-card)] border-b border-line bg-header-row px-4 py-2.5 text-[11.5px] font-bold uppercase tracking-wide text-ink-faint md:grid`}
            >
              <span>Produkt</span>
              <span>Status</span>
              <span className="text-right">Aktuell</span>
              <span className="text-right">Ziel</span>
              <span className="text-right">Abstand</span>
              <span>Verlauf</span>
              <span>Gemessen</span>
              <span className="sr-only">Aktionen</span>
            </div>

            <ul className="divide-y divide-line-soft">
              {visible.map((product) => {
                // What was paid, once it is bought.
                const { price, delta } = product.purchase ?? product;
                return (
                  <li
                    key={product.id}
                    className={[
                      // An open menu has to lie above the rows that follow.
                      "relative last:rounded-b-[var(--radius-card)] hover:bg-row-hover has-[[aria-expanded=true]]:z-20",
                      product.status !== "active"
                        ? "bg-row-hover"
                        : product.delta?.targetReached
                          ? "bg-good-tint-faint"
                          : "",
                    ].join(" ")}
                  >
                    {/*
                    Navigation as an overlay rather than a wrapper: the actions
                    menu is a button, and a button inside an anchor is invalid
                    HTML. The content layer ignores pointer events so clicks
                    fall through to this link; the actions cell re-enables them.
                  */}
                    <Link
                      href={`/produkte/${product.id}`}
                      aria-label={product.title}
                      className="absolute inset-0 z-0"
                    />
                    {/*
                    Muted cell by cell. On the whole row it would make the
                    actions menu translucent too.
                  */}
                    <div
                      className={[
                        GRID,
                        "pointer-events-none px-4 py-3",
                        product.status !== "active"
                          ? "*:not-last:opacity-60"
                          : "",
                      ].join(" ")}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-[13.5px] font-semibold text-ink-strong">
                            {product.title}
                          </span>
                          <span className="hidden md:block">
                            <TypeBadge type={product.type} />
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-[11.5px] text-ink-faint">
                          {product.shortSpec}
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-ink-faint md:hidden">
                          <StatusBadge token={product.statusToken} />
                          <Rhythm label={product.rhythm} />
                          <span className="basis-full truncate">
                            {product.measuredLabel}
                          </span>
                        </div>
                      </div>

                      {/* Always below: beside it, only the short ones would fit. */}
                      <div className="hidden flex-col items-start gap-0.5 md:flex">
                        <StatusBadge token={product.statusToken} />
                        <Rhythm label={product.rhythm} />
                      </div>

                      <div className="text-right">
                        <Price
                          view={price}
                          fallback={
                            product.purchase === null
                              ? "Noch kein Preis"
                              : "nicht notiert"
                          }
                        />
                        <div className="mt-1 md:hidden">
                          <Delta view={delta} />
                        </div>
                      </div>

                      {/*
                      Rendered through the paired value, not unwrapped from it.
                      This cell used to print the amount alone, directly beside
                      a current price carrying „pro Stück" — so the target read
                      as a pack price for the bulbs and was off by four for the
                      tyres.
                    */}
                      <div className="hidden text-right text-[13px] text-ink-faint md:block">
                        {/*
                        Null here means the product has no target — the only
                        way `target` is absent. Saying so beats a dash, which
                        reads as „unknown" for a state that is a decision.
                      */}
                        <PriceInline
                          view={product.target}
                          fallback="kein Ziel"
                        />
                      </div>

                      <div className="hidden text-right md:block">
                        <Delta view={delta} />
                      </div>

                      <div className="hidden md:block">
                        <Sparkline
                          path={product.sparkline}
                          trend={product.sparklineTrend}
                        />
                      </div>

                      {/*
                      Prepared server-side: a moment, or why there is none. The
                      dash this replaced meant both "created five minutes ago"
                      and "searched six times, matched nothing".
                    */}
                      <div className="hidden text-[11.5px] text-ink-faint md:block">
                        {product.measuredLabel}
                      </div>

                      <div className="pointer-events-auto relative z-10 flex justify-end">
                        <RowActions
                          productId={product.id}
                          title={product.title}
                          status={product.status}
                        />
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>
        )}
      </PageBody>
    </>
  );
}
