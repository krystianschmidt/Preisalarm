import { Card, SectionTitle } from "@/components/ui/primitives";
import { ShowMore } from "@/components/ui/ShowMore";
import type { Elsewhere } from "@/lib/view/elsewhere";
import type { AdView } from "@/lib/view/market";

import { ExcludeOffer } from "./OfferActions";

const ADS_SHOWN = 6;

/**
 * Advertisements, and the way to more of them.
 *
 * Without a price, because the search names none that could be trusted: the
 * amounts beside an advertisement belong to others on the same page.
 */
export function Ads({
  productId,
  ads,
  elsewhere,
}: {
  productId: number;
  ads: readonly AdView[];
  elsewhere: readonly Elsewhere[];
}) {
  return (
    <section>
      <SectionTitle>
        {ads.length === 0 ? "Selbst weitersuchen" : "Anzeigen"}
      </SectionTitle>
      <Card>
        {ads.length === 0 ? null : (
          <ShowMore first={ADS_SHOWN} what="Anzeigen">
            {ads.map(({ id, title, origin, url }) => (
              <li
                key={id}
                className="flex items-start justify-between gap-3 px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="text-[13px] font-medium wrap-anywhere text-ink-strong">
                    {title}
                  </p>
                  <p className="mt-0.5 text-[11.5px] text-ink-faint">
                    {origin}
                  </p>
                  <ExcludeOffer productId={productId} offerId={id} />
                </div>
                {url === null ? null : (
                  <a
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-10 shrink-0 items-center text-[12px] font-semibold text-accent hover:underline md:min-h-7"
                  >
                    Ansehen ↗
                  </a>
                )}
              </li>
            ))}
          </ShowMore>
        )}
        <div
          className={`px-4 py-3 text-[12px] leading-relaxed text-ink-faint ${
            ads.length === 0 ? "" : "border-t border-line-soft"
          }`}
        >
          {ads.length === 0
            ? null
            : "Was eine Anzeige kostet, steht erst auf ihrer Seite. "}
          Öffnet die Suche dort, schon ausgefüllt:{" "}
          {elsewhere.map(({ label, url }, index) => (
            <span key={label}>
              {index === 0 ? "" : " · "}
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-accent hover:underline"
              >
                {label} ↗
              </a>
            </span>
          ))}
        </div>
      </Card>
    </section>
  );
}
