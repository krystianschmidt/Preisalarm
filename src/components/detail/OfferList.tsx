import { Card, Price, SectionTitle } from "@/components/ui/primitives";
import { DISREGARD_REASONS } from "@/db/schema";
import { DISREGARD_WORDING } from "@/lib/view/disregard";
import type { OfferLists, OfferView } from "@/lib/view/offers";

import {
  CorrectOffer,
  CountAgain,
  type DisregardOption,
} from "./MeasurementActions";

const MATCH_STATES: Record<
  OfferView["matchState"],
  { mark: string; label: string; className: string }
> = {
  verified: {
    mark: "✓",
    label: "Angenommen",
    className: "bg-good-tint text-good-strong",
  },
  "needs-review": {
    mark: "⚠",
    label: "Nicht vergleichbar",
    className: "bg-warn-tint text-warn-deep",
  },
  rejected: {
    mark: "✕",
    label: "Von dir abgelehnt",
    className: "bg-neutral-tint text-neutral-ink",
  },
  disregarded: {
    mark: "–",
    label: "Verworfen",
    className: "bg-neutral-tint text-neutral-ink",
  },
};

const OPTIONS: readonly DisregardOption[] = DISREGARD_REASONS.map((value) => ({
  value,
  label: DISREGARD_WORDING[value],
}));

/**
 * What the figures above were computed from, and where one of them is
 * corrected when it was misread.
 */
export function OfferList({
  productId,
  offers,
}: {
  productId: number;
  offers: OfferLists;
}) {
  return (
    <section>
      <SectionTitle>Aktuelle Angebote</SectionTitle>
      <Card>
        {offers.current.length === 0 ? (
          <p className="px-4 py-8 text-center text-[13px] text-ink-faint">
            Aktuell keine passenden Angebote.
          </p>
        ) : (
          <Rows productId={productId} offers={offers.current} />
        )}
      </Card>
      {offers.current.length === 0 ? null : (
        <p className="mt-2 text-[11.5px] text-ink-faint">
          Preise ohne Versand: Was er kostet, nennt die Suche nicht.
        </p>
      )}

      {offers.earlier.length === 0 ? null : (
        <details className="mt-4">
          <summary className="cursor-pointer text-[13px] font-semibold text-ink-soft hover:text-ink-strong">
            Früher gemessen ({offers.earlier.length})
          </summary>
          <Card className="mt-2.5">
            <Rows productId={productId} offers={offers.earlier} />
          </Card>
        </details>
      )}
    </section>
  );
}

function Rows({
  productId,
  offers,
}: {
  productId: number;
  offers: OfferView[];
}) {
  return (
    <ul className="divide-y divide-line-soft">
      {offers.map((offer) => (
        <OfferRow
          key={offer.pricePointId}
          productId={productId}
          offer={offer}
        />
      ))}
    </ul>
  );
}

function OfferRow({
  productId,
  offer,
}: {
  productId: number;
  offer: OfferView;
}) {
  const state = MATCH_STATES[offer.matchState];

  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <span
        role="img"
        aria-label={state.label}
        title={state.label}
        className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] ${state.className}`}
      >
        {state.mark}
      </span>

      <div className="min-w-0 flex-1">
        <div
          title={offer.publishedTitle}
          className="truncate text-[13px] font-medium text-ink-strong"
        >
          {offer.publishedTitle}
        </div>
        <div className="mt-0.5 text-[11.5px] wrap-anywhere text-ink-faint">
          {offer.merchant} · gemessen {offer.seen}
          {offer.quantityMismatch ? " · andere Stückzahl als gesucht" : ""}
          {offer.matchState === "rejected" ? " · von dir abgelehnt" : ""}
        </div>

        {offer.figures.length === 0 ? null : (
          <div className="mt-1 flex flex-wrap gap-1.5">
            {offer.figures.map((figure) => (
              <span
                key={figure}
                className="rounded-[var(--radius-pill)] bg-accent-tint px-1.5 py-0.5 text-[10.5px] font-semibold text-accent-deep"
              >
                {figure}
              </span>
            ))}
          </div>
        )}

        {offer.reviewReason ? (
          <div className="mt-1 text-[11.5px] text-warn-deep">
            {offer.reviewReason}
          </div>
        ) : null}

        {offer.disregarded ? (
          <div className="mt-1 flex flex-wrap items-baseline gap-x-2 text-[11.5px] text-ink-soft">
            <span>
              Verworfen: {offer.disregarded.reason} · {offer.disregarded.at}
            </span>
            <CountAgain
              productId={productId}
              pricePointId={offer.pricePointId}
              excluded={offer.disregarded.excluded}
            />
          </div>
        ) : null}

        {offer.consequence === null ? null : (
          <CorrectOffer
            productId={productId}
            pricePointId={offer.pricePointId}
            consequence={offer.consequence}
            exclusion={offer.exclusion}
            options={OPTIONS}
          />
        )}
      </div>

      <div className="shrink-0 text-right">
        {/* „Noch kein Preis“ would be untrue here: there was one. */}
        {offer.price === null ? null : <Price view={offer.price} />}
        {offer.url ? (
          <a
            href={offer.url}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-0.5 block text-[11.5px] text-accent hover:underline"
          >
            Zum Angebot ↗
          </a>
        ) : null}
      </div>
    </li>
  );
}
