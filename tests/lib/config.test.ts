import { describe, expect, it } from "vitest";

import { isConfigured, resolveTimeZone } from "../../src/lib/config";
import { checkSchedule, describeStartup } from "../../src/worker/runtime";

const validSchedule = checkSchedule(
  { kind: "times", times: ["06:00"] },
  () => true,
);

/** What the worker prints, for the cases below. */
function startupLines(env: Record<string, string | undefined>): string {
  return describeStartup(
    env,
    true,
    validSchedule,
    resolveTimeZone(env),
  ).lines.join("\n");
}

describe("what counts as configured", () => {
  it("accepts a real value", () => {
    expect(isConfigured({ SERPAPI_KEY: "abc123" }, "SERPAPI_KEY")).toBe(true);
  });

  it("rejects an absent variable", () => {
    expect(isConfigured({}, "SERPAPI_KEY")).toBe(false);
  });

  it("rejects an empty string", () => {
    expect(isConfigured({ SERPAPI_KEY: "" }, "SERPAPI_KEY")).toBe(false);
  });

  it("rejects whitespace only", () => {
    // The edge where two implementations would first disagree: a key of three
    // spaces reads as configured on a naive check and fails every request —
    // exactly the "looks healthy while failing nightly" shape.
    expect(isConfigured({ SERPAPI_KEY: "   " }, "SERPAPI_KEY")).toBe(false);
    expect(isConfigured({ SERPAPI_KEY: "\t\n" }, "SERPAPI_KEY")).toBe(false);
  });
});

describe("which time zone the schedule runs in", () => {
  it("prefers the explicit setting over the process clock", () => {
    // TZ may be set by the platform for unrelated reasons; an explicit
    // instruction has to win over an inherited one.
    expect(
      resolveTimeZone({ WORKER_TZ: "America/New_York", TZ: "Europe/Berlin" }),
    ).toEqual({
      valid: true,
      zone: "America/New_York",
      source: "WORKER_TZ",
    });
  });

  it("falls back to the process clock, then to a stated default", () => {
    expect(resolveTimeZone({ TZ: "Asia/Tokyo" })).toEqual({
      valid: true,
      zone: "Asia/Tokyo",
      source: "TZ",
    });
    expect(resolveTimeZone({})).toEqual({
      valid: true,
      zone: "Europe/Berlin",
      source: "default",
    });
  });

  it.each(["", "   ", "\t"])("treats %j as unset, not as a zone", (value) => {
    expect(resolveTimeZone({ WORKER_TZ: value, TZ: "Asia/Tokyo" })).toEqual({
      valid: true,
      zone: "Asia/Tokyo",
      source: "TZ",
    });
  });

  it("reports an unknown zone instead of silently substituting one", () => {
    // Substituting the default would run the job at an hour nobody chose while
    // reporting success — the exact shape of failure this project rejects.
    expect(resolveTimeZone({ WORKER_TZ: "Europe/Berln" })).toEqual({
      valid: false,
      requested: "Europe/Berln",
      source: "WORKER_TZ",
    });
  });

  it("makes an unknown zone fatal at startup and says why", () => {
    const lines = startupLines({
      SERPAPI_KEY: "k",
      NTFY_TOPIC: "t",
      WORKER_TZ: "Mars/Olympus",
    });

    expect(lines).toContain("Mars/Olympus");
    expect(lines).not.toContain("Europe/Berlin");
  });

  it("names the zone next to the schedule, never on its own", () => {
    const lines = startupLines({
      SERPAPI_KEY: "k",
      NTFY_TOPIC: "t",
      WORKER_TZ: "Asia/Tokyo",
    });

    // A time of day alone is an incomplete statement that reads complete.
    expect(lines).toContain("06:00");
    expect(lines).toContain("Asia/Tokyo");
  });
});

describe("the worker judges the same way", () => {
  it("calls a whitespace-only key missing", () => {
    expect(startupLines({ SERPAPI_KEY: "  ", NTFY_TOPIC: "t" })).toContain(
      "SERPAPI_KEY fehlt",
    );
  });

  it("calls a whitespace-only topic missing", () => {
    expect(startupLines({ SERPAPI_KEY: "k", NTFY_TOPIC: " " })).toContain(
      "NTFY_TOPIC fehlt",
    );
  });

  it("agrees with the shared predicate on every edge value", () => {
    // One decision, asserted from both sides rather than assumed.
    for (const value of [undefined, "", " ", "\t", "wert"]) {
      const env = { SERPAPI_KEY: value, NTFY_TOPIC: "t" };
      const workerSaysMissing = startupLines(env).includes("SERPAPI_KEY fehlt");

      expect(workerSaysMissing, `for ${JSON.stringify(value)}`).toBe(
        !isConfigured(env, "SERPAPI_KEY"),
      );
    }
  });

  it("prints no value either way", () => {
    const lines = startupLines({
      SERPAPI_KEY: "geheim-123",
      NTFY_TOPIC: "topic-xyz",
    });

    expect(lines).not.toContain("geheim-123");
    expect(lines).not.toContain("topic-xyz");
  });
});
