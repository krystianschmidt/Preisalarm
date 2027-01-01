import { Card, Price, SectionTitle } from "@/components/ui/primitives";
import { ShowMore } from "@/components/ui/ShowMore";
import type { Elsewhere } from "@/lib/view/elsewhere";
import type { AdView } from "@/lib/view/market";

import { Notes } from "./Notes";
import { ExcludeOffer } from "./OfferActions";

const ADS_SHOWN = 6;

/** Advertisements, and the way to more of them. */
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
            {ads.map((ad) => (
              <li key={ad.id} className="px-4 py-3">
                <Ad productId={productId} ad={ad} />
              </li>
            ))}
          </ShowMore>
        )}
        <div
          className={`px-4 py-3 text-[12px] leading-relaxed text-ink-faint ${
            ads.length === 0 ? "" : "border-t border-line-soft"
          }`}
        >
          {ads.some(({ price }) => price === null)
            ? "Ohne Preis heißt: Ihn nennt erst die Anzeige selbst. "
            : null}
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

const SMALL = "text-[11.5px] text-ink-faint";

function Ad({
  productId,
  ad: {
    id,
    title,
    price,
    isFrom,
    negotiable,
    targetReached,
    origin,
    doubt,
    notes,
    url,
  },
}: {
  productId: number;
  ad: AdView;
}) {
  return (
    <div className="flex items-start gap-3">
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium wrap-anywhere text-ink-strong">
          {title}
        </p>
        <p className={`mt-0.5 ${SMALL}`}>{origin}</p>
        {doubt === null ? null : (
          <p className="mt-0.5 text-[11.5px] text-warn-deep">{doubt}</p>
        )}
        <Notes notes={notes} />
        <ExcludeOffer productId={productId} offerId={id} />
      </div>
      <div className="flex shrink-0 flex-col items-end">
        <span className="flex items-baseline gap-1">
          {isFrom ? <span className={SMALL}>ab</span> : null}
          <Price
            view={price}
            tone={targetReached ? "good" : "neutral"}
            fallback="ohne Preis"
          />
          {negotiable ? <span className={SMALL}>VB</span> : null}
        </span>
        {url === null ? null : (
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-10 items-center text-[12px] font-semibold whitespace-nowrap text-accent hover:underline md:min-h-7"
          >
            Ansehen ↗
          </a>
        )}
      </div>
    </div>
  );
}
