/**
 * Why the planned searches bring nothing at the moment, in words.
 *
 * The worker notices it at night and sends it, the app shows it. Left unsaid,
 * its only symptom is silence, and that is also what a price above the target
 * sounds like.
 */
import { formatDay } from "@/lib/view/when";

/**
 * - `quota`      no searches left at the provider
 * - `key`        the provider's key is missing, or refused
 * - `no-answer`  not one search of a run was answered
 */
export const PROBLEM_KINDS = ["quota", "key", "no-answer"] as const;
export type ProblemKind = (typeof PROBLEM_KINDS)[number];

const DAY_MS = 86_400_000;

/**
 * When the allowance starts anew, as the sentence about it.
 *
 * Empty where the provider named no day, or one that is over: the number of
 * searches left is then older than the new month.
 */
function describeRenewal(renewsOn: string | null, now: Date): string {
  if (renewsOn === null) return "";
  // At noon, so that no time zone turns it into the day before.
  const noon = new Date(`${renewsOn}T12:00`);
  if (noon.getTime() < now.getTime() - DAY_MS / 2) return "";
  const day = formatDay(noon, now);
  // „am 09.01.“ brings the full stop of the sentence with it.
  return /^\d/.test(day)
    ? ` Weiter geht es am ${day}`
    : ` Weiter geht es ${day}.`;
}

/** `renewsOn` is a calendar day, `2027-01-09`. */
export function describeEmptyQuota(
  renewsOn: string | null,
  now = new Date(),
): string {
  return `Die Suchen für diesen Monat sind aufgebraucht.${describeRenewal(renewsOn, now)}`;
}

export interface ProblemText {
  title: string;
  text: string;
}

export function describeProblem(
  kind: ProblemKind,
  renewsOn: string | null,
  now = new Date(),
): ProblemText {
  switch (kind) {
    case "quota":
      return {
        title: "Keine Suchen mehr übrig",
        text: `${describeEmptyQuota(renewsOn, now)} So lange wird nichts gefunden und nichts gemeldet.`,
      };
    case "key":
      return {
        title: "Es wird nicht gesucht",
        text: "Der Schlüssel für SerpApi fehlt oder wird abgelehnt. Bis SERPAPI_KEY stimmt, wird nichts gefunden und nichts gemeldet.",
      };
    case "no-answer":
      return {
        title: "Die Suche antwortet nicht",
        text: "Zuletzt blieb jede Suche ohne Antwort. Beim nächsten Mal wird es wieder versucht.",
      };
  }
}
