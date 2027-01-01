import Link from "next/link";

import { Card, PriceInline, SectionTitle } from "@/components/ui/primitives";
import { ShowMore } from "@/components/ui/ShowMore";
import { countOf } from "@/lib/ui/text";
import type { ConditionFilter, MarketView, ModelView } from "@/lib/view/market";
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
      <Card>
        {only === undefined ? (
          <p className="px-4 py-8 text-center text-[13px] text-ink-faint">
            {market.searched
              ? "Zurzeit passt kein Angebot mit Preis."
              : "Die Liste füllt sich mit der nächsten Suche."}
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

const CHIPS: { value: ConditionFilter; label: string; query: string }[] = [
  { value: "all", label: "Alle", query: "" },
  { value: "new", label: "Neu", query: "?zustand=neu" },
  { value: "used", label: "Gebraucht", query: "?zustand=gebraucht" },
];

/** Only where there is something to choose between. */
function ConditionChips({
  productId,
  market: { counts, filter },
}: {
  productId: number;
  market: MarketView;
}) {
  if ((counts.new === 0 || counts.used === 0) && filter === "all") return null;
  return (
    <nav aria-label="Zustand" className="mb-2.5 flex gap-1.5">
      {CHIPS.map(({ value, label, query }) => (
        <Link
          key={value}
          href={`/produkte/${productId}${query}`}
          scroll={false}
          aria-current={value === filter ? "true" : undefined}
          className={`inline-flex min-h-9 items-center rounded-[var(--radius-pill)] border px-2.5 text-[12px] font-semibold md:min-h-7 ${
            value === filter
              ? "border-accent-tint-border bg-accent-tint text-accent"
              : "border-line bg-card text-ink-soft hover:bg-line-softer"
          }`}
        >
          {label} {counts[value]}
        </Link>
      ))}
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
