import { describe, expect, it } from "vitest";

import {
  describeQuietHours,
  quietHoursSchema,
  quietUntil,
} from "../../src/lib/notify/quiet";

const BERLIN = "Europe/Berlin";
const overnight = { from: "22:00", to: "07:00" };
const siesta = { from: "13:00", to: "15:00" };

/** With its offset, so that nothing here depends on the machine's own zone. */
const at = (moment: string) => new Date(moment);

describe("quiet hours", () => {
  it.each([
    ["in the evening", "2027-01-05T22:00:00+01:00", "2027-01-06T07:00+01:00"],
    ["after midnight", "2027-01-06T03:41:12+01:00", "2027-01-06T07:00+01:00"],
  ])("hold a message back until they are over, %s", (_, now, until) => {
    expect(quietUntil(overnight, at(now), BERLIN)).toEqual(at(until));
  });

  it.each(["2027-01-05T21:59:59+01:00", "2027-01-06T07:00:00+01:00"])(
    "let it through at %s",
    (now) => {
      expect(quietUntil(overnight, at(now), BERLIN)).toBeNull();
    },
  );

  it("may lie within one day", () => {
    const during = at("2027-01-05T14:20:00+01:00");

    expect(quietUntil(siesta, during, BERLIN)).toEqual(
      at("2027-01-05T15:00+01:00"),
    );
    expect(
      quietUntil(siesta, at("2027-01-05T02:00:00+01:00"), BERLIN),
    ).toBeNull();
  });

  it("are meant in the worker's time zone, not in the container's", () => {
    // 21:30 in UTC, which is what a container's clock shows.
    const now = at("2027-01-05T21:30:00Z");

    expect(quietUntil(overnight, now, "UTC")).toBeNull();
    expect(quietUntil(overnight, now, BERLIN)).toEqual(
      at("2027-01-06T07:00+01:00"),
    );
  });

  it.each([
    ["spring", "2027-03-27T23:00:00+01:00", "2027-03-28T07:00+02:00"],
    ["autumn", "2027-10-30T23:00:00+02:00", "2027-10-31T07:00+01:00"],
  ])("end on time when the clock is changed in %s", (_, now, until) => {
    expect(quietUntil(overnight, at(now), BERLIN)).toEqual(at(until));
  });

  it("never ask for less than the server can hold", () => {
    // ntfy refuses a delay below ten seconds, and with it the message.
    const now = at("2027-01-06T06:59:58+01:00");

    expect(quietUntil(overnight, now, BERLIN)!.getTime()).toBe(
      now.getTime() + 30_000,
    );
  });

  it("do not apply where none are set", () => {
    expect(
      quietUntil(null, at("2027-01-06T03:00:00+01:00"), BERLIN),
    ).toBeNull();
    expect(describeQuietHours(null)).toBeNull();
    expect(describeQuietHours(overnight)).toBe("22:00 bis 07:00");
  });

  it("refuse an empty span and what is no time of day", () => {
    // From 22:00 to 22:00 is nothing or the whole day, and nobody can tell.
    expect(
      quietHoursSchema.safeParse({ from: "22:00", to: "22:00" }).success,
    ).toBe(false);
    expect(
      quietHoursSchema.safeParse({ from: "24:00", to: "07:00" }).success,
    ).toBe(false);
  });
});
