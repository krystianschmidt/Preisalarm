import Link from "next/link";
import type { ReactNode } from "react";

import { Card, PriceInline, SectionTitle } from "@/components/ui/primitives";
import { ShowMore } from "@/components/ui/ShowMore";
import {
  offersHref,
  type ConditionFilter,
  type OfferFilter,
} from "@/lib/ui/offer-filter";
import { countOf } from "@/lib/ui/text";
import type { MarketView, ModelView } from "@/lib/view/market";
import type { ModelDetailsView } from "@/lib/view/model-details";

import { ModelDetails } from "./ModelDetails";
import { Notes } from "./Notes";
import { ExcludeModel } from "./OfferActions";
import { OfferLine } from "./OfferLine";

const MODELS_SHOWN = 10;
const OFFERS_SHOWN = 8;

interface Shared {
  productId: number;
  details: ReadonlyMap<string, ModelDetailsView>;
}

/**
 * Everything that fits, one entry for every model with whoever sells it. The
 * best one first, whatever „best“ is set to mean.
 */
export function Models({
  productId,
  market,
  details,
}: Shared & { market: MarketView }) {
  const [only] = market.models;
  /** One model is all there is, so its offers are the list. */
  const single = market.models.length === 1 && only?.key === "";

  return (
    <section>
      <div className="flex flex-wrap items-start justify-between gap-x-4">
        <SectionTitle>Angebote</SectionTitle>
        <ConditionChips productId={productId} market={market} />
      </div>
      <VariantChips productId={productId} market={market} />
      <Card>
        {only === undefined ? (
          <p className="px-4 py-8 text-center text-[13px] text-ink-faint">
            {!market.searched
              ? "Die Liste füllt sich mit der nächsten Suche."
              : market.filter.variant !== null
                ? "Davon gibt es zurzeit kein Angebot. Oben steht, was es gibt."
                : market.ads.length > 0
                  ? "Zurzeit passen nur Anzeigen. Sie stehen darunter."
                  : "Zurzeit passt kein Angebot."}
          </p>
        ) : single ? (
          <SingleModel productId={productId} model={only} details={details} />
        ) : (
          <ShowMore first={MODELS_SHOWN} what="Modelle">
            {market.models.map((model) => (
              <li
                key={model.key ?? model.offers[0]?.id}
                className="px-4 py-3.5"
              >
                <Model productId={productId} model={model} details={details} />
              </li>
            ))}
          </ShowMore>
        )}
      </Card>
    </section>
  );
}

/** A choice among the offers. It is a link, so it can be sent and gone back to. */
function Chip({
  productId,
  choice,
  isChosen,
  children,
}: {
  productId: number;
  choice: OfferFilter;
  isChosen: boolean;
  children: ReactNode;
}) {
  return (
    <Link
      href={offersHref(productId, choice)}
      scroll={false}
      aria-current={isChosen ? "true" : undefined}
      className={`inline-flex min-h-9 max-w-full items-center gap-1 rounded-[var(--radius-pill)] border px-2.5 text-[12px] font-semibold md:min-h-7 ${
        isChosen
          ? "border-accent-tint-border bg-accent-tint text-accent"
          : "border-line bg-card text-ink-soft hover:bg-line-softer"
      }`}
    >
      {children}
    </Link>
  );
}

const CONDITIONS: { value: ConditionFilter; label: string }[] = [
  { value: "all", label: "Alle" },
  { value: "new", label: "Neu" },
  { value: "used", label: "Gebraucht" },
];

/** Only where there is something to choose between. */
function ConditionChips({
  productId,
  market: { counts, filter },
}: {
  productId: number;
  market: MarketView;
}) {
  if ((counts.new === 0 || counts.used === 0) && filter.condition === "all") {
    return null;
  }
  return (
    <nav aria-label="Zustand" className="mb-2.5 flex gap-1.5">
      {CONDITIONS.map(({ value, label }) => (
        <Chip
          key={value}
          productId={productId}
          choice={{ ...filter, condition: value }}
          isChosen={value === filter.condition}
        >
          {label} {counts[value]}
        </Chip>
      ))}
    </nav>
  );
}

/** What each of several costs at least. A second tap shows all of them again. */
function VariantChips({
  productId,
  market: { variants, filter },
}: {
  productId: number;
  market: MarketView;
}) {
  if (variants.length === 0) return null;
  return (
    <nav aria-label="Variante" className="mb-2.5 flex flex-wrap gap-1.5">
      {variants.map(({ name, from }) => {
        const isChosen = name === filter.variant;
        return (
          <Chip
            key={name}
            productId={productId}
            choice={{ ...filter, variant: isChosen ? null : name }}
            isChosen={isChosen}
          >
            <span className="truncate">{name}</span>
            {from === null ? null : (
              <span className="font-normal whitespace-nowrap">
                ab <PriceInline view={from} />
              </span>
            )}
            {isChosen ? <span aria-hidden>×</span> : null}
          </Chip>
        );
      })}
    </nav>
  );
}

function SingleModel({
  productId,
  model,
  details,
}: Shared & { model: ModelView }) {
  const known = details.get("");
  return (
    <>
      <div className="border-b border-line-soft px-4 pt-1.5 pb-3">
        <Notes notes={model.quality} />
        {known === undefined ? null : (
          <ModelDetails productId={productId} modelKey="" details={known} />
        )}
      </div>
      <ShowMore first={OFFERS_SHOWN} what="Angebote">
        {model.offers.map((offer) => (
          <li key={offer.id} className="px-4 py-3">
            <OfferLine productId={productId} offer={offer} showTitle />
          </li>
        ))}
      </ShowMore>
    </>
  );
}

function Model({ productId, model, details }: Shared & { model: ModelView }) {
  const [best, ...others] = model.offers;
  if (best === undefined) return null;
  const known = model.key === null ? undefined : details.get(model.key);

  return (
    <>
      <h3 className="text-[14px] font-bold wrap-anywhere text-ink-strong">
        {model.name}
      </h3>
      <Notes notes={model.quality} />
      <div className="mt-2">
        <OfferLine
          productId={productId}
          offer={best}
          showTitle={best.title !== model.name}
        />
      </div>

      {others.length === 0 ? null : (
        <details>
          <summary className="cursor-pointer py-2 text-[12.5px] font-semibold text-accent hover:underline">
            {countOf(others.length, "weiteres Angebot", "weitere Angebote")}
            <Cheapest model={model} />
          </summary>
          <ul className="divide-y divide-line-soft border-l-2 border-line-soft pl-3">
            {others.map((offer) => (
              <li key={offer.id} className="py-2.5">
                <OfferLine productId={productId} offer={offer} showTitle />
              </li>
            ))}
          </ul>
        </details>
      )}

      {model.key === null ? null : (
        <>
          {known === undefined ? null : (
            <ModelDetails
              productId={productId}
              modelKey={model.key}
              details={known}
            />
          )}
          <ExcludeModel
            productId={productId}
            modelKey={model.key}
            excluded={false}
          />
        </>
      )}
    </>
  );
}

/** Used ones are why somebody would open a list whose best offer is new. */
function Cheapest({
  model: { cheapestNew, cheapestUsed },
}: {
  model: ModelView;
}) {
  if (cheapestNew === null || cheapestUsed === null) return null;
  return (
    <span className="font-normal text-ink-soft">
      {" "}
      · neu ab <PriceInline view={cheapestNew} />, gebraucht ab{" "}
      <PriceInline view={cheapestUsed} />
    </span>
  );
}
