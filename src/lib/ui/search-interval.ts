import type { SearchInterval } from "@/lib/schedule";

/** How the rhythm of a product is called wherever it can be chosen or read. */
export const INTERVAL_LABELS: Record<SearchInterval, string> = {
  "every-run": "Bei jeder geplanten Suche",
  daily: "Einmal am Tag",
  "every-2-days": "Alle zwei Tage",
  weekly: "Einmal in der Woche",
  manual: "Nur auf Wunsch",
};
