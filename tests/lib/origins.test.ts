import { describe, expect, it } from "vitest";

import {
  describeOriginMismatch,
  isAllowedOrigin,
  parseAllowedOrigins,
} from "../../src/lib/origins";

describe("parsing the configured hosts", () => {
  it("splits a comma-separated list", () => {
    expect(
      parseAllowedOrigins("preisalarm.lan,preisalarm.example.com"),
    ).toEqual(["preisalarm.lan", "preisalarm.example.com"]);
  });

  it("survives the shapes people actually type", () => {
    // Nobody writes a bare host from memory; they paste what is in the address
    // bar. None of these are mistakes worth refusing.
    expect(
      parseAllowedOrigins(
        " https://preisalarm.lan/ , http://192.168.1.10:3000 , PREISALARM.LAN ",
      ),
    ).toEqual(["preisalarm.lan", "192.168.1.10:3000"]);
  });

  it("keeps the port, because it is part of the host", () => {
    expect(parseAllowedOrigins("localhost:3000")).toEqual(["localhost:3000"]);
  });

  it.each([undefined, "", "   ", ",", " , , "])(
    "treats %j as not configured",
    (value) => {
      expect(parseAllowedOrigins(value)).toEqual([]);
    },
  );
});

describe("matching a received host", () => {
  const allowed = parseAllowedOrigins("preisalarm.lan,localhost:3000");

  it("accepts a configured host regardless of case", () => {
    expect(isAllowedOrigin("Preisalarm.LAN", allowed)).toBe(true);
  });

  it("rejects a host that is not configured", () => {
    expect(isAllowedOrigin("preisalarm.example.com", allowed)).toBe(false);
  });

  it("distinguishes ports", () => {
    expect(isAllowedOrigin("localhost:3001", allowed)).toBe(false);
  });

  it("accepts everything when nothing is configured", () => {
    // Otherwise every local developer gets a warning about a setting they were
    // never asked to make.
    expect(isAllowedOrigin("anything", [])).toBe(true);
    expect(isAllowedOrigin(null, [])).toBe(true);
  });

  it("rejects a missing host once a list exists", () => {
    expect(isAllowedOrigin(null, allowed)).toBe(false);
    expect(isAllowedOrigin(undefined, allowed)).toBe(false);
  });
});

describe("the line an operator has to act on", () => {
  const allowed = parseAllowedOrigins("preisalarm.lan");

  it("names the received host and the variable to change", () => {
    const message = describeOriginMismatch("preisalarm.example.com", allowed);

    expect(message).toContain("preisalarm.example.com");
    expect(message).toContain("APP_ORIGINS");
    expect(message).toContain("preisalarm.lan");
  });

  it("says what the symptom will look like", () => {
    // The reader's starting point is "saving does nothing", not "a header is
    // wrong". The message has to connect those two.
    const message = describeOriginMismatch("other.host", allowed);

    expect(message).toContain("speichern");
  });

  it("does not pretend a host was received when none was", () => {
    expect(describeOriginMismatch(null, allowed)).toContain("kein Host-Header");
  });
});
