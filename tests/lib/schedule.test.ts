import cron from "node-cron";
import { describe, expect, it } from "vitest";

import {
  cronExpressions,
  describeSchedule,
  isDue,
  nextSearch,
  resolveSchedule,
  SEARCH_INTERVALS,
  searchesPerMonth,
  searchTimesSchema,
  timesFromCron,
} from "../../src/lib/schedule";

const ZONE = "Europe/Berlin";
/** Winter time, one hour ahead of UTC. */
const berlin = (day: number, time: string) =>
  new Date(`2027-01-${String(day).padStart(2, "0")}T${time}:00+01:00`);

describe("times of a day", () => {
  it("are kept in order", () => {
    expect(searchTimesSchema.parse(["18:00", "06:30"])).toEqual([
      "06:30",
      "18:00",
    ]);
  });

  it.each([
    ["none at all", []],
    ["an hour that does not exist", ["24:00"]],
    ["a minute that does not exist", ["06:60"]],
    ["something else", ["morgens"]],
    ["an empty field", [""]],
    ["the same one twice", ["06:00", "06:00"]],
    ["too many", ["06:00", "09:00", "12:00", "15:00", "18:00"]],
    ["text instead of a list", "06:00"],
  ])("refuse %s", (_name, times) => {
    expect(searchTimesSchema.safeParse(times).success).toBe(false);
  });
});

describe("the environment's expression", () => {
  it.each([
    ["0 6 * * *", ["06:00"]],
    ["30 7,19 * * *", ["07:30", "19:30"]],
    ["  0  18,6  *  * * ", ["06:00", "18:00"]],
  ])("„%s“ is a list of times", (expression, times) => {
    expect(timesFromCron(expression)).toEqual(times);
  });

  it.each([
    "0 6 * * 1",
    "*/30 * * * *",
    "0 */6 * * *",
    "0 0 29 2 *",
    "0 25 * * *",
    "0 1,2,3,4,5 * * *",
    "",
  ])("„%s“ is not", (expression) => {
    expect(timesFromCron(expression)).toBeNull();
  });
});

describe("which schedule applies", () => {
  it("is the one from the app, then the environment's, then six o'clock", () => {
    const env = { WORKER_SCHEDULE: "0 9 * * *" };

    expect(resolveSchedule(["07:00"], env)).toEqual({
      kind: "times",
      times: ["07:00"],
    });
    expect(resolveSchedule(null, env)).toEqual({
      kind: "times",
      times: ["09:00"],
    });
    expect(resolveSchedule(null, { WORKER_SCHEDULE: "  " })).toEqual({
      kind: "times",
      times: ["06:00"],
    });
  });

  it("keeps an expression it cannot take apart", () => {
    const schedule = resolveSchedule(null, { WORKER_SCHEDULE: "0 0 29 2 *" });

    expect(cronExpressions(schedule)).toEqual(["0 0 29 2 *"]);
    expect(describeSchedule(schedule)).toContain("0 0 29 2 *");
  });

  it("gives the scheduler one readable expression for each time", () => {
    const expressions = cronExpressions({
      kind: "times",
      times: ["06:05", "18:30"],
    });

    expect(expressions).toEqual(["5 6 * * *", "30 18 * * *"]);
    expect(expressions.every((one) => cron.validate(one))).toBe(true);
  });
});

describe("whether a product is due", () => {
  it("always searches one that was never searched, unless it waits for a click", () => {
    for (const interval of SEARCH_INTERVALS) {
      expect(isDue(interval, null, berlin(5, "06:00"), ZONE), interval).toBe(
        interval !== "manual",
      );
    }
  });

  it("counts days, not hours", () => {
    // Yesterday's run started late, today's is on time: less than 24 hours.
    expect(isDue("daily", berlin(4, "06:09"), berlin(5, "06:00"), ZONE)).toBe(
      true,
    );
    // The evening of the same day is still the same day.
    expect(isDue("daily", berlin(5, "06:00"), berlin(5, "18:00"), ZONE)).toBe(
      false,
    );
  });

  it("counts them where the schedule is meant", () => {
    // In UTC, half past midnight in Berlin is still the day before.
    const lateEvening = berlin(4, "22:00");
    const afterMidnight = berlin(5, "00:30");

    expect(isDue("daily", lateEvening, afterMidnight, ZONE)).toBe(true);
    expect(isDue("daily", lateEvening, afterMidnight, "UTC")).toBe(false);
  });

  it.each([
    ["every-2-days", 6, 7],
    ["weekly", 11, 12],
  ] as const)("waits out the distance of %s", (interval, tooSoon, due) => {
    const last = berlin(5, "06:00");

    expect(isDue(interval, last, berlin(tooSoon, "18:00"), ZONE)).toBe(false);
    expect(isDue(interval, last, berlin(due, "06:00"), ZONE)).toBe(true);
  });

  it("leaves out what was searched within the hour", () => {
    // The provider would answer from memory: the same offers, a new date.
    expect(
      isDue("every-run", berlin(5, "05:30"), berlin(5, "06:00"), ZONE),
    ).toBe(false);
    expect(
      isDue("every-run", berlin(5, "05:00"), berlin(5, "06:00"), ZONE),
    ).toBe(true);
  });
});

describe("when a product's turn comes", () => {
  const nextRun = berlin(5, "18:00");

  it("is the next run for a product that takes part in every one", () => {
    expect(nextSearch("every-run", berlin(5, "06:00"), nextRun, ZONE)).toEqual({
      at: nextRun,
      exact: true,
    });
  });

  it("is a later day for one that was searched today", () => {
    const next = nextSearch("weekly", berlin(5, "06:00"), nextRun, ZONE);

    expect(next).toEqual({ at: berlin(12, "18:00"), exact: false });
  });

  it("is the next run once the distance is over", () => {
    expect(nextSearch("daily", berlin(4, "06:00"), nextRun, ZONE)).toEqual({
      at: nextRun,
      exact: true,
    });
  });

  it("never comes by itself for one that waits for a click", () => {
    expect(nextSearch("manual", null, nextRun, ZONE)).toBeNull();
  });
});

describe("what a month costs", () => {
  const month = (interval: (typeof SEARCH_INTERVALS)[number], perDay: number) =>
    Math.round(searchesPerMonth({ interval, searchesPerRun: 3 }, perDay));

  it("grows with the times a day only where every run counts", () => {
    expect(month("every-run", 1)).toBe(91);
    expect(month("every-run", 2)).toBe(183);
    expect(month("daily", 2)).toBe(91);
    expect(month("every-2-days", 2)).toBe(46);
    expect(month("weekly", 2)).toBe(13);
    expect(month("manual", 2)).toBe(0);
  });
});
