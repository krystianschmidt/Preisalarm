/**
 * Moments the way one says them: „heute 06:00“, „morgen 18:00“, „07.01.“.
 *
 * In the time zone of the process, like every other moment on the screens.
 */
const time = new Intl.DateTimeFormat("de-DE", {
  hour: "2-digit",
  minute: "2-digit",
});
const day = new Intl.DateTimeFormat("de-DE", {
  day: "2-digit",
  month: "2-digit",
});
const relative = new Intl.RelativeTimeFormat("de-DE", { numeric: "auto" });

function daysBetween(from: Date, to: Date): number {
  const midnight = (date: Date) =>
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return (midnight(to) - midnight(from)) / 86_400_000;
}

/** „heute“, „gestern“, „morgen“, otherwise the date. */
export function formatDay(moment: Date, now = new Date()): string {
  const days = daysBetween(now, moment);
  return Math.abs(days) <= 1
    ? relative.format(days, "day")
    : day.format(moment);
}

export function formatWhen(moment: Date, now = new Date()): string {
  const days = daysBetween(now, moment);
  const date = formatDay(moment, now);
  return `${date}${Math.abs(days) <= 1 ? "" : ","} ${time.format(moment)}`;
}
