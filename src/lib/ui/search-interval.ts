import type { Schedule, SearchInterval } from "@/lib/schedule";

/** How the rhythm of a product is called wherever it can be chosen or read. */
export const INTERVAL_LABELS: Record<SearchInterval, string> = {
  "every-run": "Bei jeder geplanten Suche",
  daily: "Einmal am Tag",
  "every-2-days": "Alle zwei Tage",
  weekly: "Einmal in der Woche",
  manual: "Nur auf Wunsch",
};

/**
 * The same in as few words as fit beside the state of a product. What „every
 * planned search“ comes to depends on the times that are set.
 */
export function shortRhythm(
  interval: SearchInterval,
  schedule: Schedule,
): string {
  switch (interval) {
    case "every-run":
      if (schedule.kind === "cron") return "bei jeder Suche";
      return schedule.times.length === 1
        ? "täglich"
        : `${schedule.times.length}× täglich`;
    case "daily":
      return "täglich";
    case "every-2-days":
      return "alle 2 Tage";
    case "weekly":
      return "wöchentlich";
    case "manual":
      return "nur auf Wunsch";
  }
}
