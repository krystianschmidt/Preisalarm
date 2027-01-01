import { Card, Price, SectionTitle } from "@/components/ui/primitives";
import type { MarketView, Recommendation } from "@/lib/view/market";

import { Notes } from "./Notes";
import { ConditionBadge, OfferLink } from "./OfferLine";
import { PriorityToggle } from "./PriorityToggle";

/** The answer to „und was soll ich jetzt nehmen?“, with its reasons. */
export function Recommendations({
  productId,
  market,
}: {
  productId: number;
  market: MarketView;
}) {
  if (market.recommended.length === 0) return null;

  return (
    <section className="mb-5">
      <div className="flex flex-wrap items-start justify-between gap-x-4">
        <SectionTitle>Empfehlung</SectionTitle>
        <div className="mb-2.5">
          <PriorityToggle productId={productId} priority={market.priority} />
        </div>
      </div>
      <div
        className={`grid grid-cols-1 gap-3 md:grid-cols-2 ${
          market.recommended.length === 3 ? "xl:grid-cols-3" : ""
        }`}
      >
        {market.recommended.map((recommendation, index) => (
          <RecommendationCard
            key={recommendation.label}
            recommendation={recommendation}
            first={index === 0}
          />
        ))}
      </div>
      <p className="mt-2 text-[11.5px] leading-snug text-ink-faint">
        {market.priorityMeaning}
      </p>
    </section>
  );
}

function RecommendationCard({
  recommendation: { label, model, offer, reasons, surcharge },
  first,
}: {
  recommendation: Recommendation;
  first: boolean;
}) {
  return (
    <Card className={`px-4 py-3.5 ${first ? "border-accent-tint-border" : ""}`}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p
            className={`text-[11px] font-bold tracking-wide uppercase ${
              first ? "text-accent" : "text-ink-faint"
            }`}
          >
            {label}
          </p>
          <h3 className="mt-0.5 line-clamp-2 text-[14px] font-bold wrap-anywhere text-ink-strong">
            {model}
          </h3>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[12px] text-ink-soft">
            bei {offer.merchant}
            <ConditionBadge condition={offer.condition} />
          </p>
          <p className="text-[11.5px] text-ink-faint">{offer.shipping}</p>
          {surcharge === null ? null : (
            <p className="text-[11.5px] text-ink-faint">{surcharge}</p>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-end">
          <Price
            view={offer.price}
            size="lg"
            tone={offer.targetReached ? "good" : "neutral"}
          />
          <OfferLink url={offer.url} shopUrl={offer.shopUrl} />
        </div>
      </div>
      <Notes notes={reasons} />
    </Card>
  );
}
