import type { Metadata } from "next";
import Link from "next/link";

import { AnsweredList } from "@/components/review/AnsweredList";
import { LookUp } from "@/components/review/LookUp";
import { RejectAll } from "@/components/review/RejectAll";
import { ReviewCard } from "@/components/review/ReviewCard";
import { PageBody, PageHeader } from "@/components/shell/PageHeader";
import { buttonClass, QUIET_BUTTON } from "@/components/ui/button";
import { Card, EmptyState, InlineError } from "@/components/ui/primitives";
import { getDb } from "@/db/index";
import { countOf } from "@/lib/ui/text";
import { captureLoad } from "@/lib/view/load";
import {
  loadReviewQueue,
  type ProductQuestions,
  type SpecQuestion,
} from "@/lib/view/review";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Fragen" };

export default async function ReviewPage() {
  const result = captureLoad(() => loadReviewQueue(getDb()));
  if (result.kind === "error") {
    return (
      <>
        <PageHeader title="Fragen" subtitle="Daten nicht geladen" />
        <PageBody>
          <InlineError message={result.message} />
        </PageBody>
      </>
    );
  }

  const queue = result.data;

  return (
    <>
      <PageHeader
        title="Fragen"
        subtitle={
          queue.openCount === 1 ? "1 offen" : `${queue.openCount} offen`
        }
      />
      <PageBody>
        {queue.cleared.map(({ productId, productTitle, message }) => (
          <p
            key={productId}
            role="status"
            className="mb-4 rounded-[var(--radius-chip)] bg-good-tint px-3 py-2 text-[12.5px] leading-snug wrap-anywhere text-good-strong"
          >
            <Link
              href={`/produkte/${productId}`}
              className="font-semibold hover:underline"
            >
              {productTitle}
            </Link>
            : {message}
          </p>
        ))}
        {queue.products.length === 0 ? (
          <EmptyState
            title="Alles geprüft"
            body="Keine offenen Fragen. Wenn die Suche etwas findet, das sie nicht sicher zuordnen kann, fragt sie hier nach."
          />
        ) : (
          <div className="space-y-8">
            {queue.products.map((questions) => (
              <Questions key={questions.productId} questions={questions} />
            ))}
          </div>
        )}

        <AnsweredList items={queue.answered} />
      </PageBody>
    </>
  );
}

function Questions({
  questions: { productId, productTitle, lookup, specQuestion, offerQuestions },
}: {
  questions: ProductQuestions;
}) {
  return (
    // The product's own page links to its questions.
    <section id={`produkt-${productId}`} className="scroll-mt-20">
      <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 className="text-[14px] font-bold tracking-tight wrap-anywhere text-ink-strong">
          <Link href={`/produkte/${productId}`} className="hover:underline">
            {productTitle}
          </Link>
        </h2>
        <div className="flex flex-wrap items-center gap-x-4">
          <Link
            href={`/produkte/${productId}/bearbeiten`}
            className={QUIET_BUTTON}
          >
            Regeln ändern
          </Link>
          {offerQuestions.length < 2 ? null : (
            <RejectAll ids={offerQuestions.map(({ id }) => id)} />
          )}
        </div>
      </div>

      <div className="space-y-3">
        <LookUp productId={productId} lookup={lookup} />
        {specQuestion.length === 0 ? null : (
          <SpecQuestionCard productId={productId} offers={specQuestion} />
        )}
        {offerQuestions.map((question) => (
          <ReviewCard key={question.id} question={question} />
        ))}
      </div>
    </section>
  );
}

const OFFERS_SHOWN = 5;

/**
 * One entry for a product that says too little, however many offers wait.
 *
 * No confirm/reject here, deliberately. The offer is not what is unclear — the
 * product is, so deciding this offer would leave the next one equally
 * undecidable. Offering the buttons anyway would invite an answer that cannot
 * do what the user expects of it.
 */
function SpecQuestionCard({
  productId,
  offers,
}: {
  productId: number;
  offers: SpecQuestion;
}) {
  const more = offers.length - OFFERS_SHOWN;
  return (
    <Card className="p-4">
      <p className="text-[13px] leading-relaxed text-ink-soft">
        <span className="font-semibold text-ink-strong">
          {countOf(offers.length, "Angebot wartet", "Angebote warten")}, weil
          die Beschreibung zu offen ist.
        </span>{" "}
        Die Regeln können damit Passendes und Unpassendes nicht unterscheiden.
        Es hilft ein Wort, das im Titel stehen muss, ein Maß oder eine Marke.
        Oder die KI-Hilfe, sie liest die Titel.
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Link
          href={`/produkte/${productId}/bearbeiten`}
          className={buttonClass("primary")}
        >
          Produkt genauer beschreiben
        </Link>
        <Link href="/einstellungen" className={buttonClass("secondary")}>
          KI-Hilfe
        </Link>
      </div>

      <ul className="mt-3 divide-y divide-line-soft border-t border-line-soft text-[12px]">
        {offers.slice(0, OFFERS_SHOWN).map(({ id, title, merchant, price }) => (
          <li key={id} className="flex items-baseline gap-3 py-1.5">
            <span className="min-w-0 flex-1 truncate text-ink-soft">
              {title}
            </span>
            <span className="max-w-32 shrink-0 truncate text-ink-faint">
              {merchant}
            </span>
            <span className="tabular shrink-0 text-ink-soft">
              {price ?? "—"}
            </span>
          </li>
        ))}
      </ul>
      {more <= 0 ? null : (
        <p className="text-[12px] text-ink-faint">und {more} weitere</p>
      )}
    </Card>
  );
}
