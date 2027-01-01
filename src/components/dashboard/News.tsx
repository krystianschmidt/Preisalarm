import Link from "next/link";
import { Fragment, type ReactNode } from "react";

import {
  Card,
  Price,
  PriceInline,
  SectionTitle,
} from "@/components/ui/primitives";
import { countOf } from "@/lib/ui/text";
import type { NewsEntry } from "@/lib/view/news";

/** What the last searches have changed, one line per product. */
export function News({ news }: { news: NewsEntry[] }) {
  return (
    <section className="mb-6">
      <SectionTitle>Neuigkeiten</SectionTitle>
      <Card>
        {news.length === 0 ? (
          <p className="px-4 py-6 text-center text-[13px] text-ink-faint">
            Nichts Neues. Hier steht, wenn sich ein Preis bewegt oder ein
            Angebot dazukommt.
          </p>
        ) : (
          <ul className="divide-y divide-line-soft">
            {news.map((entry) => (
              <li key={entry.productId}>
                <Link
                  href={`/produkte/${entry.productId}`}
                  className="flex items-start justify-between gap-3 px-4 py-3 hover:bg-row-hover"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[13.5px] font-semibold text-ink-strong">
                      {entry.title}
                    </span>
                    <span className="mt-0.5 block text-[12px] leading-snug text-ink-soft">
                      {changesOf(entry).map((change, index) => (
                        <Fragment key={index}>
                          {index === 0 ? null : " · "}
                          {change}
                        </Fragment>
                      ))}
                    </span>
                    <span className="mt-0.5 block text-[11.5px] text-ink-faint">
                      Gesucht {entry.found}
                    </span>
                  </span>
                  {entry.price === null ? null : (
                    <Price
                      view={entry.price}
                      tone={entry.moved?.fell === true ? "good" : "neutral"}
                    />
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </section>
  );
}

function changesOf({
  moved,
  newOffers,
  newAds,
  adsFrom,
  hasTarget,
}: NewsEntry): ReactNode[] {
  return [
    ...(moved === null
      ? []
      : [
          <span key="moved">
            <span
              className={`font-semibold ${moved.fell ? "text-good-strong" : "text-price-up"}`}
            >
              {!moved.fell
                ? "Teurer"
                : moved.isLowest
                  ? "So günstig wie noch nie"
                  : "Günstiger"}
            </span>
            , vorher <PriceInline view={moved.before} />
          </span>,
        ]),
    ...(newOffers === 0
      ? []
      : [
          `${countOf(newOffers, "neues Angebot", "neue Angebote")}${hasTarget ? " im Preisziel" : ""}`,
        ]),
    ...(newAds === 0
      ? []
      : [
          <span key="ads">
            {countOf(newAds, "neue Kleinanzeige", "neue Kleinanzeigen")}
            {adsFrom === null ? null : (
              <>
                {newAds === 1 ? " für " : " ab "}
                <PriceInline view={adsFrom} />
              </>
            )}
          </span>,
        ]),
  ];
}
