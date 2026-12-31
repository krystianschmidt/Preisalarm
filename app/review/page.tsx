import type { Metadata } from "next";
import Link from "next/link";

import { AnsweredList } from "@/components/review/AnsweredList";
import { ReviewCard } from "@/components/review/ReviewCard";
import { PageBody, PageHeader } from "@/components/shell/PageHeader";
import {
  Card,
  EmptyState,
  InlineError,
  SectionTitle,
} from "@/components/ui/primitives";
import { getDb } from "@/db/index";
import { captureLoad } from "@/lib/view/load";
import { loadReviewQueue, type ReviewQueue } from "@/lib/view/review";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Review" };

export default async function ReviewPage() {
  const result = captureLoad(() => loadReviewQueue(getDb()));
  if (result.kind === "error") {
    return (
      <>
        <PageHeader title="Review" subtitle="Daten nicht geladen" />
        <PageBody>
          <InlineError message={result.message} />
        </PageBody>
      </>
    );
  }

  const queue = result.data;
  const nothingOpen =
    queue.offerQuestions.length === 0 && queue.specQuestions.length === 0;

  return (
    <>
      <PageHeader
        title="Review"
        subtitle={
          queue.openCount === 1 ? "1 offen" : `${queue.openCount} offen`
        }
      />
      <PageBody>
        {nothingOpen ? (
          <EmptyState
            title="Alles geprüft"
            body="Es gibt keine offenen Fragen. Unsichere Treffer landen hier, sobald der Worker welche findet."
          />
        ) : (
          <div className="space-y-6">
            {queue.specQuestions.length > 0 ? (
              <section>
                <SectionTitle>Produkt zu unscharf definiert</SectionTitle>
                <div className="space-y-3">
                  {queue.specQuestions.map((question) => (
                    <SpecQuestionCard
                      key={question.productId}
                      question={question}
                    />
                  ))}
                </div>
              </section>
            ) : null}

            {queue.offerQuestions.length > 0 ? (
              <section>
                <SectionTitle>Einzelne Angebote</SectionTitle>
                <div className="space-y-3">
                  {queue.offerQuestions.map((question) => (
                    <ReviewCard key={question.id} question={question} />
                  ))}
                </div>
              </section>
            ) : null}
          </div>
        )}

        <AnsweredList items={queue.answered} />
      </PageBody>
    </>
  );
}

/**
 * One entry per under-specified product, however many offers it covers.
 *
 * No confirm/reject here, deliberately. The offer is not what is unclear — the
 * specification is, so deciding this offer would leave the next one equally
 * undecidable. Offering the buttons anyway would invite an answer that cannot
 * do what the user expects of it.
 */
function SpecQuestionCard({
  question,
}: {
  question: ReviewQueue["specQuestions"][number];
}) {
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <Link
            href={`/produkte/${question.productId}`}
            className="text-[14px] font-bold text-ink-strong hover:underline"
          >
            {question.productTitle}
          </Link>
          <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-ink-faint">
            Die Spezifikation nennt weder Pflichtmerkmale noch Pflichtbegriffe
            noch erlaubte Marken. Damit lässt sich kein Angebot beurteilen —{" "}
            {question.reviewItemIds.length === 1
              ? "ein Angebot wartet"
              : `${question.reviewItemIds.length} Angebote warten`}{" "}
            darauf. Das ist keine Frage zu diesen Angeboten, sondern zum
            Produkt: einzeln beantwortet käme sie beim nächsten Angebot
            unverändert wieder.
          </p>
        </div>

        {/*
          Straight into the editor, not just onto the product screen. This
          action used to land on a page where the price target was the only
          thing that could change, so the question could never be settled and
          the entry stayed open through every run.
        */}
        <Link
          href={`/produkte/${question.productId}?bearbeiten=1`}
          className="shrink-0 rounded-[var(--radius-button)] bg-accent px-3.5 py-1.5 text-[12.5px] font-semibold text-white hover:bg-accent-hover"
        >
          Produkt bearbeiten
        </Link>
      </div>

      <ul className="mt-3 divide-y divide-line-soft border-t border-line-soft text-[12px]">
        {question.offers.map((offer, index) => (
          <li
            key={`${offer.title}-${index}`}
            className="flex items-center justify-between gap-4 py-1.5"
          >
            <span className="min-w-0 truncate text-ink-soft">
              {offer.title}
            </span>
            <span className="shrink-0 text-ink-fainter">{offer.merchant}</span>
            <span className="tabular shrink-0 text-ink-soft">
              {offer.price ?? "—"}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
