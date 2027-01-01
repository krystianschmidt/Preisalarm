import { Price, PriceInline } from "@/components/ui/primitives";
import type { OfferView } from "@/lib/view/market";

import { Notes } from "./Notes";
import { ExcludeOffer } from "./OfferActions";

const CONDITIONS = {
  new: { label: "Neu", className: "bg-line-softer text-ink-soft" },
  used: { label: "Gebraucht", className: "bg-accent-tint text-accent-deep" },
};

export function ConditionBadge({
  condition,
}: {
  condition: OfferView["condition"];
}) {
  if (condition === null) return null;
  const { label, className } = CONDITIONS[condition];
  return (
    <span
      className={`rounded-[var(--radius-pill)] px-1.5 py-0.5 text-[10.5px] font-semibold ${className}`}
    >
      {label}
    </span>
  );
}

/** Where to go for it. The shop itself comes first, if it is known. */
export function OfferLink({
  url,
  shopUrl,
}: Pick<OfferView, "url" | "shopUrl">) {
  const target = shopUrl ?? url;
  if (target === null) return null;
  return (
    <a
      href={target}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-10 items-center text-[12px] font-semibold whitespace-nowrap text-accent hover:underline md:min-h-7"
    >
      {shopUrl === null ? "Zum Angebot ↗" : "Zum Shop ↗"}
    </a>
  );
}

/** One offer: who sells it, at what price, and what there is to say about it. */
export function OfferLine({
  productId,
  offer,
  showTitle,
}: {
  productId: number;
  offer: OfferView;
  /** Off where the title already stands above. */
  showTitle: boolean;
}) {
  return (
    <div className="flex items-start gap-3">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px]">
          <span className="font-medium wrap-anywhere text-ink-strong">
            {offer.merchant}
          </span>
          <ConditionBadge condition={offer.condition} />
          {offer.variant === null ? null : (
            <span className="text-[12px] text-ink-soft">{offer.variant}</span>
          )}
        </div>
        {showTitle ? (
          <p
            title={offer.title}
            className="mt-0.5 truncate text-[12px] text-ink-soft"
          >
            {offer.title}
          </p>
        ) : null}
        <p className="mt-0.5 text-[11.5px] text-ink-faint">
          {offer.shipping}
          {offer.staleSince === null
            ? ""
            : ` · zuletzt gesehen ${offer.staleSince}`}
        </p>
        <Notes notes={offer.notes} />
        <ExcludeOffer productId={productId} offerId={offer.id} />
      </div>
      <div className="flex shrink-0 flex-col items-end">
        <Price
          view={offer.price}
          tone={offer.targetReached ? "good" : "neutral"}
        />
        {offer.comparable === null ? null : (
          <span className="text-[11.5px] text-ink-faint">
            macht <PriceInline view={offer.comparable} />
          </span>
        )}
        <OfferLink url={offer.url} shopUrl={offer.shopUrl} />
      </div>
    </div>
  );
}
