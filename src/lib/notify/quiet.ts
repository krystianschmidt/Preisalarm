/**
 * The hours in which the phone stays silent.
 *
 * A message from that time is sent at once and held back by the notification
 * server until they are over. Waiting here instead would lose it with every
 * restart.
 */
import { z } from "zod";

import { timeOfDaySchema } from "@/lib/schedule";

export const quietHoursSchema = z
  .object({ from: timeOfDaySchema, to: timeOfDaySchema })
  .refine(({ from, to }) => from !== to, {
    message: "Anfang und Ende sind gleich.",
  });

export type QuietHours = z.infer<typeof quietHoursSchema>;

/** „22:00 bis 07:00“ */
export const describeQuietHours = (quiet: QuietHours | null): string | null =>
  quiet === null ? null : `${quiet.from} bis ${quiet.to}`;

const MINUTE_MS = 60_000;
const DAY = 24 * 60;

/** ntfy refuses to hold anything back for less than ten seconds. */
const SHORTEST_MS = 30_000;

/** „07:30“ as minutes since midnight. */
function minutesOf(time: string): number {
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

function timeOfDay(moment: Date, timeZone: string): number {
  return minutesOf(
    new Intl.DateTimeFormat("de-DE", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(moment),
  );
}

/** When a message sent now may arrive, or null for at once. */
export function quietUntil(
  quiet: QuietHours | null,
  now: Date,
  timeZone: string,
): Date | null {
  if (quiet === null) return null;
  const from = minutesOf(quiet.from);
  const to = minutesOf(quiet.to);
  const at = timeOfDay(now, timeZone);

  const isQuiet = from < to ? at >= from && at < to : at >= from || at < to;
  if (!isQuiet) return null;

  const minute = Math.floor(now.getTime() / MINUTE_MS) * MINUTE_MS;
  const end = new Date(minute + ((to - at + DAY) % DAY) * MINUTE_MS);
  // In the two nights a year in which the clock is changed, that is an hour
  // too early or too late.
  const off = to - timeOfDay(end, timeZone);
  const shift = off > DAY / 2 ? off - DAY : off < -DAY / 2 ? off + DAY : off;
  return new Date(
    Math.max(end.getTime() + shift * MINUTE_MS, now.getTime() + SHORTEST_MS),
  );
}
