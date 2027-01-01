import type { ReactNode } from "react";

import { PriceInline } from "@/components/ui/primitives";
import type { FoundDetails, ModelDetailsView } from "@/lib/view/model-details";

import { Notes } from "./Notes";
import { RequestDetails } from "./RequestDetails";

/**
 * What tests and buyers say about a model, and which shops have it.
 *
 * Folded away: it is asked for once, before buying, and not on every visit.
 */
export function ModelDetails({
  productId,
  modelKey,
  details: { found, request },
}: {
  productId: number;
  modelKey: string;
  details: ModelDetailsView;
}) {
  return (
    <details>
      <summary className="cursor-pointer py-2 text-[12.5px] font-semibold text-accent hover:underline">
        Tests und Bewertungen
        {found?.digest?.verdict == null ? null : (
          <span className="font-normal text-ink-soft">
            {" "}
            · {found.digest.verdict.text}
          </span>
        )}
      </summary>
      <div className="space-y-4 rounded-[var(--radius-control)] bg-line-softer px-3.5 py-3">
        {found === null ? (
          <p className="text-[12.5px] leading-snug text-ink-soft">
            Holt Sterne, Meinungen von Käufern, Testberichte und alle Händler
            mit Versandkosten.
          </p>
        ) : (
          <Found found={found} />
        )}
        <RequestDetails
          productId={productId}
          modelKey={modelKey}
          request={request}
          again={found !== null}
        />
      </div>
    </details>
  );
}

function Found({ found }: { found: FoundDetails }) {
  const { digest, stars, spread, reports, videos, opinions, stores } = found;
  const nothing =
    digest === null &&
    stars === null &&
    [reports, videos, opinions, stores].every(({ length }) => length === 0);

  return (
    <>
      {digest === null ? null : (
        <Part title="Kurz gesagt">
          <p className="text-[13px] leading-relaxed text-ink-strong">
            {digest.summary}
          </p>
          <Notes
            notes={[
              ...digest.pros.map((text) => ({ text, tone: "good" as const })),
              ...digest.cons.map((text) => ({ text, tone: "bad" as const })),
            ]}
          />
          <p className="mt-1.5 text-[11px] text-ink-faint">
            Von der KI-Hilfe aus den Funden darunter zusammengefasst.
          </p>
        </Part>
      )}

      {stars === null ? null : (
        <Part title="Bewertungen">
          <p className="text-[12.5px] text-ink-strong">{stars}</p>
          {spread.length === 0 ? null : (
            <dl className="mt-1.5 grid max-w-64 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 text-[11.5px] text-ink-soft">
              {spread.map(({ stars: count, share }) => (
                <Bar key={count} stars={count} share={share} />
              ))}
            </dl>
          )}
        </Part>
      )}

      {reports.length === 0 ? null : (
        <Part title="Testberichte">
          <ul className="space-y-2">
            {reports.map(({ title, url, source, excerpt }) => (
              <li key={url} className="text-[12.5px]">
                <Outside href={url}>{title}</Outside>
                <span className="text-ink-faint"> {source}</span>
                {excerpt === "" ? null : (
                  <p className="mt-0.5 line-clamp-2 text-[12px] leading-snug text-ink-soft">
                    {excerpt}
                  </p>
                )}
              </li>
            ))}
            {videos.map(({ title, url, by }) => (
              <li key={url} className="text-[12.5px]">
                <Outside href={url}>{title}</Outside>
                <span className="text-ink-faint"> Video{by && ` · ${by}`}</span>
              </li>
            ))}
          </ul>
        </Part>
      )}

      {opinions.length === 0 ? null : (
        <Part title="Käufer schreiben">
          <ul className="space-y-2.5">
            {opinions.map(({ title, text, by }, index) => (
              <li key={index} className="text-[12.5px] leading-snug">
                {title === null ? null : (
                  <span className="font-semibold text-ink-strong">
                    {title}.{" "}
                  </span>
                )}
                <span className="wrap-anywhere text-ink-soft">{text}</span>
                <span className="block text-[11.5px] text-ink-faint">{by}</span>
              </li>
            ))}
          </ul>
        </Part>
      )}

      {stores.length === 0 ? null : (
        <Part title="Händler mit Versand">
          <ul className="divide-y divide-line-soft">
            {stores.map(({ merchant, price, shipping, url }, index) => (
              <li
                key={index}
                className="flex items-baseline justify-between gap-3 py-1.5 text-[12.5px]"
              >
                <span className="min-w-0 wrap-anywhere">
                  {url === null ? (
                    merchant
                  ) : (
                    <Outside href={url}>{merchant}</Outside>
                  )}
                  <span className="block text-[11.5px] text-ink-faint">
                    {shipping}
                  </span>
                </span>
                <PriceInline view={price} fallback="siehe Shop" />
              </li>
            ))}
          </ul>
        </Part>
      )}

      {nothing ? (
        <p className="text-[12.5px] text-ink-soft">
          Zu diesem Modell war nichts zu finden.
        </p>
      ) : null}

      <p className="text-[11.5px] text-ink-faint">Stand {found.asOf}</p>
    </>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h4 className="mb-1 text-[11px] font-bold tracking-wide text-ink-faint uppercase">
        {title}
      </h4>
      {children}
    </section>
  );
}

function Bar({ stars, share }: { stars: number; share: number }) {
  return (
    <>
      <dt>{stars} ★</dt>
      <dd className="h-1.5 rounded-full bg-line-strong">
        <span
          className="block h-full rounded-full bg-accent"
          style={{ width: `${share}%` }}
        />
      </dd>
      <dd className="tabular text-right">{share} %</dd>
    </>
  );
}

function Outside({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="font-medium wrap-anywhere text-accent hover:underline"
    >
      {children} ↗
    </a>
  );
}
