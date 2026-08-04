import Link from "next/link";
import { Suspense } from "react";

import { FilterBar } from "@/components/produkte/FilterBar";
import { RowActions } from "@/components/produkte/RowActions";
import { PageBody, PageHeader } from "@/components/shell/PageHeader";
import {
  Card,
  Delta,
  EmptyState,
  InlineError,
  Price,
  PriceInline,
  Skeleton,
  Sparkline,
  StatusBadge,
  TypeBadge,
} from "@/components/ui/primitives";
import { getDb } from "@/db/index";
import { captureLoad } from "@/lib/view/load";
import { loadProductSummaries, type ProductSummary } from "@/lib/view/product";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GRID =
  "grid grid-cols-[2.4fr_1fr_1fr_.95fr_.75fr_1fr_.85fr_40px] gap-3.5 items-center";

interface SearchParams {
  status?: string;
  type?: string;
  q?: string;
  sort?: string;
}

function applyFilters(
  summaries: ProductSummary[],
  params: SearchParams,
): ProductSummary[] {
  let result = summaries;

  const status = params.status;
  if (status && status !== "alle") {
    result = result.filter((product) => {
      if (status === "aktiv") return product.status === "active";
      if (status === "pausiert") return product.status === "paused";
      if (status === "ziel") return product.delta?.targetReached === true;
      if (status === "review") return product.hasOpenReview;
      return true;
    });
  }

  if (params.type && params.type !== "alle") {
    result = result.filter((product) => product.type === params.type);
  }

  const query = params.q?.trim().toLowerCase();
  if (query) {
    result = result.filter((product) =>
      product.title.toLowerCase().includes(query),
    );
  }

  const sorted = [...result];
  if (params.sort === "delta") {
    sorted.sort(
      (a, b) =>
        Math.abs(b.delta?.fraction ?? 0) - Math.abs(a.delta?.fraction ?? 0),
    );
  } else if (params.sort === "aktiv") {
    sorted.sort((a, b) =>
      (b.lastMeasured ?? "").localeCompare(a.lastMeasured ?? ""),
    );
  } else {
    sorted.sort((a, b) => a.title.localeCompare(b.title, "de"));
  }

  return sorted;
}

export default async function ProduktePage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;

  const result = captureLoad(() => loadProductSummaries(getDb()));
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

  const all = result.data;
  const visible = applyFilters(all, params);
  const isFiltered =
    Boolean(params.q) ||
    (Boolean(params.status) && params.status !== "alle") ||
    (Boolean(params.type) && params.type !== "alle");

  return (
    <>
      <PageHeader title="Produkte" subtitle={`${all.length} überwacht`} />
      <PageBody>
        <Suspense fallback={<Skeleton className="mb-4 h-9 w-full" />}>
          <FilterBar />
        </Suspense>

        {all.length === 0 ? (
          <EmptyState
            title="Noch keine Produkte"
            body="Es wird noch nichts überwacht. Beschreibe dein erstes Produkt im Dialog — oder lade mit pnpm db:seed Beispieldaten."
            action={{ label: "+ Neues Produkt", href: "/produkte/neu" }}
          />
        ) : visible.length === 0 && isFiltered ? (
          <EmptyState
            title="Keine Produkte für diesen Filter"
            body="Für die gewählte Kombination gibt es keine Treffer."
            action={{ label: "Filter zurücksetzen", href: "/produkte" }}
          />
        ) : (
          <Card className="overflow-hidden">
            <div
              className={`${GRID} border-b border-line bg-header-row px-4 py-2.5 text-[11.5px] font-bold uppercase tracking-wide text-ink-faint`}
            >
              <span>Produkt</span>
              <span>Status</span>
              <span className="text-right">Aktuell</span>
              <span className="text-right">Ziel</span>
              <span className="text-right">Delta</span>
              <span>Verlauf</span>
              <span>Geprüft</span>
              <span className="sr-only">Aktionen</span>
            </div>

            <ul className="divide-y divide-line-soft">
              {visible.map((product) => (
                <li
                  key={product.id}
                  className={[
                    "group relative hover:bg-row-hover",
                    product.delta?.targetReached
                      ? "bg-good-tint-faint"
                      : product.status === "paused"
                        ? "bg-row-hover opacity-60"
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
                  <div className={`${GRID} pointer-events-none px-4 py-3`}>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-[13.5px] font-semibold text-ink-strong">
                          {product.title}
                        </span>
                        <TypeBadge type={product.type} />
                      </div>
                      <div className="mt-0.5 truncate text-[11.5px] text-ink-faint">
                        {product.shortSpec}
                      </div>
                    </div>

                    <div>
                      <StatusBadge token={product.statusToken} />
                    </div>

                    <div className="text-right">
                      <Price view={product.price} />
                    </div>

                    {/*
                      Rendered through the paired value, not unwrapped from it.
                      This cell used to print the amount alone, directly beside
                      a current price carrying „pro Stück" — so the target read
                      as a pack price for the bulbs and was off by four for the
                      tyres.
                    */}
                    <div className="text-right text-[13px] text-ink-faint">
                      {/*
                        Null here means the product has no target — the only
                        way `target` is absent. Saying so beats a dash, which
                        reads as „unknown" for a state that is a decision.
                      */}
                      <PriceInline view={product.target} fallback="kein Ziel" />
                    </div>

                    <div className="text-right">
                      <Delta view={product.delta} />
                    </div>

                    <div>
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
                    <div className="text-[11.5px] text-ink-faint">
                      {product.lastCheckedLabel}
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
              ))}
            </ul>
          </Card>
        )}
      </PageBody>
    </>
  );
}
