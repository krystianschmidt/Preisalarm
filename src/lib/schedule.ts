/**
 * When a search happens: at which times of the day, and which of them a
 * product takes part in.
 *
 * Shared by the worker, which acts on it, and the app, which shows it and adds
 * up what it costs. Two readings would promise a search at an hour at which
 * none happens.
 */
import { z } from "zod";

/** What applies while nothing is set anywhere. */
export const DEFAULT_SCHEDULE = "0 6 * * *";

export const SEARCH_INTERVALS = [
  "every-run",
  "daily",
  "every-2-days",
  "weekly",
  "manual",
] as const;

export type SearchInterval = (typeof SEARCH_INTERVALS)[number];

/** Days from one search to the next, for the intervals that count in days. */
const DAYS_BETWEEN = { daily: 1, "every-2-days": 2, weekly: 7 } as const;

/** Each one costs the full number of searches again. */
export const MAX_TIMES_PER_DAY = 4;

export const timeOfDaySchema = z
  .string()
  .regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, "Keine Uhrzeit wie 06:00.");

/** Times of a day, in order and each once. */
export const searchTimesSchema = z
  .array(timeOfDaySchema)
  .min(1, "Mindestens eine Uhrzeit.")
  .max(MAX_TIMES_PER_DAY, `Höchstens ${MAX_TIMES_PER_DAY} Uhrzeiten.`)
  .refine((times) => new Set(times).size === times.length, {
    message: "Jede Uhrzeit nur einmal.",
  })
  .transform((times) => [...times].sort());

export type Schedule =
  | { kind: "times"; times: string[] }
  /** Set in the environment and more than a few times a day. Shown as it is. */
  | { kind: "cron"; expression: string };

/** `0 6,18 * * *` as times of a day, or null for anything less simple. */
export function timesFromCron(expression: string): string[] | null {
  const match = /^(\d{1,2}) +(\d{1,2}(?:,\d{1,2})*) +\* +\* +\*$/.exec(
    expression.trim(),
  );
  if (match === null) return null;

  const [, minute = "", hours = ""] = match;
  const times = hours
    .split(",")
    .map((hour) => `${hour.padStart(2, "0")}:${minute.padStart(2, "0")}`);
  return searchTimesSchema.safeParse(times).data ?? null;
}

/**
 * What applies: the times set in the app, otherwise the environment's
 * expression, otherwise the default.
 */
export function resolveSchedule(
  times: string[] | null,
  env: Record<string, string | undefined>,
): Schedule {
  if (times !== null) return { kind: "times", times };

  const expression = env["WORKER_SCHEDULE"]?.trim() || DEFAULT_SCHEDULE;
  const daily = timesFromCron(expression);
  return daily === null
    ? { kind: "cron", expression }
    : { kind: "times", times: daily };
}

/** What the scheduler is given: one expression for each time of the day. */
export function cronExpressions(schedule: Schedule): string[] {
  if (schedule.kind === "cron") return [schedule.expression];
  return schedule.times.map((time) => {
    const [hour, minute] = time.split(":").map(Number);
    return `${minute} ${hour} * * *`;
  });
}

export function describeSchedule(schedule: Schedule): string {
  if (schedule.kind === "cron") return `Cron „${schedule.expression}“`;
  const list = new Intl.ListFormat("de-DE").format(schedule.times);
  return `täglich um ${list} Uhr`;
}

// ---------------------------------------------------------------------------
// Which products a planned run searches
// ---------------------------------------------------------------------------

/**
 * How long the provider answers the same search from its memory. Asking again
 * within it brings the same offers under a new date.
 */
export const SAME_ANSWER_MS = 60 * 60 * 1000;

/** The calendar day a moment falls on, as a number that can be subtracted. */
function calendarDay(moment: Date, timeZone: string): number {
  // Written year first and with dashes, which `Date.parse` reads as UTC.
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(moment);
  return Date.parse(day) / 86_400_000;
}

/**
 * Whether a planned run searches this product.
 *
 * Counted in calendar days. In hours, a daily product searched at 06:00:40
 * would not be due at 06:00:10 the next morning.
 */
export function isDue(
  interval: SearchInterval,
  lastSearched: Date | null,
  now: Date,
  timeZone: string,
): boolean {
  if (interval === "manual") return false;
  if (lastSearched === null) return true;
  if (now.getTime() - lastSearched.getTime() < SAME_ANSWER_MS) return false;
  if (interval === "every-run") return true;
  return (
    calendarDay(now, timeZone) - calendarDay(lastSearched, timeZone) >=
    DAYS_BETWEEN[interval]
  );
}

/**
 * When a product's turn comes, or null when no planned run takes it along.
 *
 * `nextRun` is the time the worker itself has named. A day further off is a day
 * and no time: which of its runs comes first is not decided yet.
 */
export function nextSearch(
  interval: SearchInterval,
  lastSearched: Date | null,
  nextRun: Date,
  timeZone: string,
): { at: Date; exact: boolean } | null {
  if (interval === "manual") return null;
  if (interval === "every-run" || lastSearched === null) {
    return { at: nextRun, exact: true };
  }

  const daysLeft =
    calendarDay(lastSearched, timeZone) +
    DAYS_BETWEEN[interval] -
    calendarDay(nextRun, timeZone);
  return daysLeft <= 0
    ? { at: nextRun, exact: true }
    : {
        at: new Date(nextRun.getTime() + daysLeft * 86_400_000),
        exact: false,
      };
}

// ---------------------------------------------------------------------------
// What it costs
// ---------------------------------------------------------------------------

const DAYS_PER_MONTH = 365 / 12;

interface Searched {
  interval: SearchInterval;
  searchesPerRun: number;
}

/** Searches a product takes on an average day. */
export function searchesPerDay(
  { interval, searchesPerRun }: Searched,
  runsPerDay: number,
): number {
  const runs =
    interval === "manual"
      ? 0
      : interval === "every-run"
        ? runsPerDay
        : 1 / DAYS_BETWEEN[interval];
  return runs * searchesPerRun;
}

/** And in an average month. */
export const searchesPerMonth = (
  product: Searched,
  runsPerDay: number,
): number => DAYS_PER_MONTH * searchesPerDay(product, runsPerDay);
