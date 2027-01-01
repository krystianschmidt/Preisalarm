import Link from "next/link";

import type { MeasurementAbsence } from "@/lib/view/absence";
import { Card } from "@/components/ui/primitives";

/**
 * Why this product has no price.
 *
 * **States what happened; never what is wrong.** A specification that matches
 * nothing and a product nobody is selling this month produce identical
 * records, so naming a cause would be a guess dressed as a finding. The panel
 * reports the counts, offers the editor, and leaves the judgement where it
 * belongs.
 *
 * Every number carries how many runs it was drawn from and since when — the
 * records begin at an arbitrary date and say nothing at all about the runs
 * before it. And nothing here claims anything about *now*: a run record is a
 * past fact, and the worker is a separate process whose liveness this screen
 * does not observe.
 */
export function AbsencePanel({
  absence,
  productId,
}: {
  absence: MeasurementAbsence;
  productId: number;
}) {
  // A product no run has reached yet is simply waiting. Saying so in a panel
  // would give a normal state the weight of a finding.
  if (absence.kind === "never-searched") return null;

  // Three states carry no basis: their evidence is the product's own records —
  // the open questions, the withdrawn measurements, the advertisements — not a
  // count over runs.
  const basis = "basis" in absence ? formatBasis(absence.basis) : null;

  return (
    <Card className="mb-5 px-5 py-4">
      <h3 className="text-[13px] font-bold tracking-tight text-ink-strong">
        {headline(absence)}
      </h3>

      <p className="mt-1.5 text-[13px] leading-relaxed text-ink-muted">
        {body(absence)}
      </p>

      {absence.kind === "all-rejected" ? (
        <ul className="mt-3 space-y-1">
          {absence.rejections.map((rejection) => (
            <li
              key={rejection.label}
              className="flex items-baseline justify-between gap-4 text-[13px]"
            >
              <span className="text-ink-muted">{rejection.label}</span>
              <span className="tabular font-semibold text-ink-strong">
                {rejection.count}×
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      {basis === null ? null : (
        <p className="mt-3 text-[12px] text-ink-faint">{basis}</p>
      )}

      {absence.kind === "all-rejected" ? (
        <p className="mt-3 flex flex-wrap gap-x-5 text-[13px] font-semibold">
          {/* No <Link>: only the browser itself opens what is folded away. */}
          <a href="#aussortiert" className="text-accent hover:underline">
            Aussortierte ansehen
          </a>
          <Link
            href={`/produkte/${productId}/bearbeiten`}
            className="text-accent hover:underline"
          >
            Regeln ändern
          </Link>
        </p>
      ) : null}
    </Card>
  );
}

function headline(absence: MeasurementAbsence): string {
  switch (absence.kind) {
    case "never-searched":
      return "";
    case "no-offers":
      return "Die Suche kam ohne Angebote zurück";
    case "all-rejected":
      return "Angebote kamen zurück, keines passte zu den Regeln";
    case "awaiting-review":
      return "Angebote warten auf eine Entscheidung";
    case "only-ads":
      return "Bisher passen nur Anzeigen ohne Preis";
    case "all-disregarded":
      return absence.withdrawn === 1
        ? "Die einzige Messung wurde verworfen"
        : "Alle Messungen wurden verworfen";
  }
}

function body(absence: MeasurementAbsence): string {
  switch (absence.kind) {
    case "never-searched":
      return "";

    case "no-offers":
      // The query failures are named because a run whose searches errored also
      // saw no offers. Without this the panel would quietly assert an empty
      // market when the truth was an empty response.
      return absence.queryFailures > 0
        ? `In diesen Läufen sind außerdem ${absence.queryFailures} Suchanfragen fehlgeschlagen. Ob es keine Angebote gab oder die Anfragen nicht durchkamen, lässt sich daraus nicht entscheiden.`
        : "Die Suchanfragen liefen durch und lieferten keine Treffer. Das kann an den Suchbegriffen liegen oder daran, dass gerade niemand das Produkt anbietet.";

    case "all-rejected":
      return `${absence.offersSeen} Angebote wurden geprüft und alle abgelehnt. Wie oft welche Regel das entschieden hat:`;

    case "awaiting-review":
      return `${absence.openQuestions} ${absence.openQuestions === 1 ? "Angebot ist" : "Angebote sind"} noch nicht eindeutig zuzuordnen. Bis das beantwortet ist, wird dafür kein Preis gespeichert.`;

    // The one state on this panel the user produced themselves. Named as
    // such and pointed at the action that undoes it — describing it like the
    // others would read as a failure of the system.
    case "all-disregarded":
      return absence.withdrawn === 1
        ? "Sie steht weiter bei den Messungen. „Wieder zählen“ holt sie zurück."
        : "Sie stehen weiter bei den Messungen. „Wieder zählen“ holt sie zurück.";

    case "only-ads":
      return "Was eine Anzeige kostet, sagt die Suche nicht. Deshalb gibt es dazu weder Verlauf noch Meldung. Unten stehen sie mit Link.";
  }
}

/**
 * Never "x of all runs": the denominator is runs holding a record for *this*
 * product. A run that never reached it says nothing about it.
 */
function formatBasis(basis: {
  runsCovered: number;
  since: Date | null;
}): string {
  const runs =
    basis.runsCovered === 1
      ? "1 aufgezeichnetem Lauf"
      : `${basis.runsCovered} aufgezeichneten Läufen`;

  if (basis.since === null) return `Aus ${runs}.`;

  const since = new Intl.DateTimeFormat("de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(basis.since);

  return `Aus ${runs} seit ${since}. Über frühere Läufe liegt nichts vor, und über den aktuellen Zustand sagt das nichts.`;
}
