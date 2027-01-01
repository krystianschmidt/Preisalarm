import { Card } from "@/components/ui/primitives";
import { ShowMore } from "@/components/ui/ShowMore";
import type { MarketView, SortedOutGroup } from "@/lib/view/market";

import { AcceptOffer, ExcludeModel, ResetOffer } from "./OfferActions";

const OFFERS_SHOWN = 10;

/**
 * What was found and does not count, by reason, with the way back beside it.
 *
 * It is where a rule that catches too much shows itself.
 */
export function SortedOut({
  productId,
  market: { sortedOut, excludedModels },
}: {
  productId: number;
  market: MarketView;
}) {
  const count = sortedOut.reduce((sum, { offers }) => sum + offers.length, 0);
  if (count === 0 && excludedModels.length === 0) return null;

  return (
    <details>
      <summary className="cursor-pointer text-[13px] font-semibold text-ink-soft hover:text-ink-strong">
        Aussortiert ({count})
      </summary>
      {/* Inside, so that a link to it opens it. */}
      <Card className="mt-2.5 scroll-mt-20">
        <div id="aussortiert" className="divide-y divide-line-soft">
          {excludedModels.map(({ key, name }) => (
            <div
              key={key}
              className="flex items-center justify-between gap-3 px-4 py-2"
            >
              <span className="min-w-0 text-[12.5px] wrap-anywhere text-ink-strong">
                {name}
                <span className="block text-[11.5px] text-ink-faint">
                  Modell von dir ausgeschlossen
                </span>
              </span>
              <ExcludeModel productId={productId} modelKey={key} excluded />
            </div>
          ))}
          {sortedOut.map((group) => (
            <Group key={group.reason} productId={productId} group={group} />
          ))}
        </div>
      </Card>
    </details>
  );
}

function Group({
  productId,
  group: { reason, remedy, offers },
}: {
  productId: number;
  group: SortedOutGroup;
}) {
  return (
    <details>
      <summary className="cursor-pointer px-4 py-3 text-[12.5px] font-medium wrap-anywhere text-ink-strong hover:bg-row-hover">
        {reason}{" "}
        <span className="tabular text-ink-faint">({offers.length})</span>
      </summary>
      <div className="border-t border-line-soft bg-line-softer">
        <ShowMore first={OFFERS_SHOWN} what="Angebote">
          {offers.map((offer) => (
            <li
              key={offer.id}
              className="flex items-start justify-between gap-3 px-4 py-2.5"
            >
              <div className="min-w-0">
                <p className="text-[12.5px] wrap-anywhere text-ink-strong">
                  {offer.url === null ? (
                    offer.title
                  ) : (
                    <a
                      href={offer.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:underline"
                    >
                      {offer.title} ↗
                    </a>
                  )}
                </p>
                <p className="mt-0.5 text-[11.5px] text-ink-faint">
                  {offer.merchant}
                  {offer.reason === null ? "" : ` · ${offer.reason}`}
                </p>
                {remedy === "reset" ? (
                  <ResetOffer productId={productId} offerId={offer.id} />
                ) : remedy === "accept" ? (
                  <AcceptOffer
                    productId={productId}
                    offerId={offer.id}
                    needsBundleCount={offer.needsBundleCount}
                  />
                ) : null}
              </div>
              <span className="tabular shrink-0 text-[12.5px] text-ink-soft">
                {offer.price}
              </span>
            </li>
          ))}
        </ShowMore>
      </div>
    </details>
  );
}
