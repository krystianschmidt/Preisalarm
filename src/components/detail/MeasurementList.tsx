import { Card, Price } from "@/components/ui/primitives";
import { DISREGARD_REASONS } from "@/db/schema";
import { DISREGARD_WORDING } from "@/lib/view/disregard";
import type {
  MeasurementLists,
  MeasurementView,
} from "@/lib/view/measurements";

import {
  CorrectOffer,
  CountAgain,
  type DisregardOption,
} from "./MeasurementActions";

const STATES: Record<
  MeasurementView["state"],
  { mark: string; label: string; className: string }
> = {
  counts: {
    mark: "✓",
    label: "Zählt",
    className: "bg-good-tint text-good-strong",
  },
  unreadable: {
    mark: "⚠",
    label: "Nicht vergleichbar",
    className: "bg-warn-tint text-warn-deep",
  },
  withdrawn: {
    mark: "–",
    label: "Zählt nicht",
    className: "bg-neutral-tint text-neutral-ink",
  },
};

const OPTIONS: readonly DisregardOption[] = DISREGARD_REASONS.map((value) => ({
  value,
  label: DISREGARD_WORDING[value],
}));

/**
 * What the chart and the figures were computed from, and where one of them is
 * corrected when it was misread. Folded away: it is needed when a figure looks
 * wrong, and not before.
 */
export function MeasurementList({
  productId,
  measurements: { latest, earlier },
}: {
  productId: number;
  measurements: MeasurementLists;
}) {
  const count = latest.length + earlier.length;
  if (count === 0) return null;

  return (
    <details>
      <summary className="cursor-pointer text-[13px] font-semibold text-ink-soft hover:text-ink-strong">
        Messungen hinter den Zahlen ({count})
      </summary>
      {latest.length === 0 ? null : (
        <Card className="mt-2.5">
          <Rows productId={productId} measurements={latest} />
        </Card>
      )}
      {earlier.length === 0 ? null : (
        <>
          <h3 className="mt-4 text-[12px] font-semibold text-ink-faint">
            Früher gemessen
          </h3>
          <Card className="mt-2">
            <Rows productId={productId} measurements={earlier} />
          </Card>
        </>
      )}
    </details>
  );
}

function Rows({
  productId,
  measurements,
}: {
  productId: number;
  measurements: readonly MeasurementView[];
}) {
  return (
    <ul className="divide-y divide-line-soft">
      {measurements.map((measurement) => (
        <Row
          key={measurement.pricePointId}
          productId={productId}
          offer={measurement}
        />
      ))}
    </ul>
  );
}

function Row({
  productId,
  offer,
}: {
  productId: number;
  offer: MeasurementView;
}) {
  const state = STATES[offer.state];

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

        {offer.unreadable === null ? null : (
          <div className="mt-1 text-[11.5px] text-warn-deep">
            {offer.unreadable}
          </div>
        )}

        {offer.disregarded ? (
          <div className="mt-1 flex flex-wrap items-baseline gap-x-2 text-[11.5px] text-ink-soft">
            <span>
              {offer.disregarded.reason} · {offer.disregarded.at}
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
