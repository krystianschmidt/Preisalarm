import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { proxy } from "../../proxy";
import {
  judgeAddress,
  parseAllowedOrigins,
  REFUSED,
  type RequestAddress,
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

/** A page load from the address bar. */
function read(host: string | null, forwardedHost: string | null = null) {
  return { method: "GET", host, forwardedHost, origin: null };
}

/** What a browser sends when a page saves something. */
function write(
  origin: string | null,
  host: string,
  forwardedHost: string | null = null,
): RequestAddress {
  return { method: "POST", host, forwardedHost, origin };
}

const LISTED = parseAllowedOrigins("https://preisalarm.example.com");

describe("the addresses this installation answers under", () => {
  it.each([
    "localhost:3000",
    "127.0.0.1:3000",
    "192.168.1.10:3000",
    "[::1]:3000",
    "[fd00::10]:3000",
    // Asked of the local network only: the box's name, a container's, mDNS.
    "nas:3000",
    "app:3000",
    "raspberrypi.local:3000",
  ])("answers under %s without any configuration", (host) => {
    expect(judgeAddress(read(host), [])).toEqual({ kind: "answer" });
    expect(judgeAddress(write(`http://${host}`, host), [])).toEqual({
      kind: "answer",
    });
  });

  it("does not answer under a name anybody could have pointed here", () => {
    // DNS rebinding: to the browser that page and this application are the
    // same site, so its requests carry a matching origin and may be read.
    for (const request of [
      read("boese.example:3000"),
      write("http://boese.example:3000", "boese.example:3000"),
    ]) {
      expect(judgeAddress(request, [])).toMatchObject({ kind: "refuse" });
      expect(judgeAddress(request, LISTED)).toMatchObject({ kind: "refuse" });
    }
  });

  it("answers under a configured name, on whatever port it is published", () => {
    for (const host of [
      "preisalarm.example.com",
      "preisalarm.example.com:8443",
      "PREISALARM.example.com",
    ]) {
      expect(judgeAddress(read(host), LISTED)).toEqual({ kind: "answer" });
    }
  });

  it("does not take a name for configured because it resembles one", () => {
    for (const host of [
      "example.com",
      "preisalarm.example.com.boese.example",
      "nicht-preisalarm.example.com",
      "192.168.1.10.boese.example",
      "boese.example.",
    ]) {
      expect(judgeAddress(read(host), LISTED)).toMatchObject({
        kind: "refuse",
      });
    }
  });

  it("does not let a forwarded name speak for the host", () => {
    // Set by a reverse proxy — or by a rebound page's own script, which may
    // add any such header to a request to its own name. A configured one used
    // to be believed, and that page could then read every screen.
    for (const claimed of [
      "preisalarm.example.com",
      "localhost:3000",
      "preisalarm.example.com, localhost",
    ]) {
      const disguised = judgeAddress(
        read("boese.example:3000", claimed),
        LISTED,
      );
      expect(disguised).toMatchObject({ kind: "refuse" });
      // It names what is wrong with it, not the disguise.
      expect(JSON.stringify(disguised)).toContain("boese.example:3000");
    }
  });

  it("wants the name a reverse proxy calls the application by as well", () => {
    // Nothing tells it apart from a foreign one, and the refusal says which.
    const request = read("nas.fritz.box:3000", "preisalarm.example.com");

    expect(JSON.stringify(judgeAddress(request, LISTED))).toContain(
      "nas.fritz.box:3000",
    );
    expect(judgeAddress(request, [...LISTED, "nas.fritz.box"])).toEqual({
      kind: "answer",
    });
  });

  it("asks for the name a reverse proxy was reached under, not for its own", () => {
    // Rebinding works against the reverse proxy as well, and that one calls
    // the application by a local name whoever asks.
    for (const request of [
      read("app:3000", "boese.example"),
      write("http://boese.example", "app:3000", "boese.example"),
    ]) {
      expect(judgeAddress(request, LISTED)).toMatchObject({ kind: "refuse" });
    }
    expect(judgeAddress(read("app:3000", "192.168.1.10:8080"), [])).toEqual({
      kind: "answer",
    });
  });

  it("asks about every name in a chain, wherever it stands", () => {
    // Apache adds the name it was called by behind the one that was there, and
    // that one may be the page's own invention.
    for (const chain of [
      "localhost, boese.example",
      "preisalarm.example.com, boese.example",
      "boese.example, preisalarm.example.com",
      "a/b, boese.example",
      ", boese.example",
    ]) {
      expect(judgeAddress(read("app:3000", chain), LISTED)).toMatchObject({
        kind: "refuse",
      });
    }
    expect(
      judgeAddress(read("app:3000", "preisalarm.example.com, nas"), LISTED),
    ).toEqual({ kind: "answer" });
  });

  it.each([null, "", "   ", "kein host", "a/b"])(
    "refuses a request for %j",
    (host) => {
      expect(judgeAddress(read(host), LISTED)).toMatchObject({
        kind: "refuse",
      });
    },
  );

  it.each(["kein host", "a/b", "https://localhost", "localhost,"])(
    "refuses a request forwarded for %j instead of overlooking it",
    (forwardedHost) => {
      expect(
        judgeAddress(read("localhost:3000", forwardedHost), LISTED),
      ).toMatchObject({ kind: "refuse" });
    },
  );

  it.each([null, "", "   "])("takes %j for not forwarded", (forwardedHost) => {
    expect(judgeAddress(read("localhost:3000", forwardedHost), [])).toEqual({
      kind: "answer",
    });
  });
});

describe("where a write may come from", () => {
  it("accepts the page's own", () => {
    expect(
      judgeAddress(
        write("https://preisalarm.example.com", "preisalarm.example.com"),
        LISTED,
      ),
    ).toEqual({ kind: "answer" });
    for (const forwardedHost of [
      "preisalarm.example.com",
      // Next compares with the first one.
      "preisalarm.example.com, nas",
    ]) {
      expect(
        judgeAddress(
          write("https://preisalarm.example.com", "app:3000", forwardedHost),
          LISTED,
        ),
      ).toEqual({ kind: "answer" });
    }
  });

  it("tells Next the public name when the reverse proxy kept it to itself", () => {
    // Plain nginx sends its own upstream as the host. This is what the list
    // was introduced for.
    expect(
      judgeAddress(write("https://preisalarm.example.com", "app:3000"), LISTED),
    ).toEqual({ kind: "answer-as", host: "preisalarm.example.com" });
  });

  it("refuses another page's", () => {
    for (const origin of [
      "https://boese.example",
      // Another service on the same box is another page.
      "http://localhost:5000",
      "https://preisalarm.example.com:8443",
      // A sandboxed frame.
      "null",
      "kein Ursprung",
    ]) {
      expect(
        judgeAddress(write(origin, "localhost:3000"), LISTED),
      ).toMatchObject({ kind: "refuse" });
    }
  });

  it("leaves a request without an origin to Next", () => {
    // Every browser names it on a write. What does not is a command line.
    expect(judgeAddress(write(null, "localhost:3000"), [])).toEqual({
      kind: "answer",
    });
  });

  it("does not ask a page load where it comes from", () => {
    // Following a link from elsewhere is how links work.
    expect(
      judgeAddress(
        { ...read("localhost:3000"), origin: "https://boese.example" },
        [],
      ),
    ).toEqual({ kind: "answer" });
  });
});

describe("what a refusal says", () => {
  const reasonFor = (request: RequestAddress, configured: readonly string[]) =>
    // Not a conditional expect: a verdict without a reason fails every one.
    JSON.stringify(judgeAddress(request, configured));

  it("names the address and the setting, but not what is in it", () => {
    // Anybody may have asked, and the names in it are what a page would need
    // to pass for one of ours.
    const reason = reasonFor(read("nas.fritz.box:3000"), LISTED);

    expect(reason).toContain(REFUSED);
    expect(reason).toContain("nas.fritz.box:3000");
    expect(reason).toContain("APP_ORIGINS");
    expect(reason).not.toContain("preisalarm.example.com");
  });

  it("names where a refused write came from, not where it went", () => {
    const reason = reasonFor(write("https://preisalarm.lan", "app:3000"), []);

    expect(reason).toContain("preisalarm.lan");
    expect(reason).toContain("APP_ORIGINS");
  });

  it("does not pretend a host was received when none was", () => {
    expect(reasonFor(read(null), [])).toContain("keinen gültigen Host.");
  });

  it("shows what was received instead of a host", () => {
    // Entering it anywhere would not help: the reverse proxy sends it wrongly.
    const reason = reasonFor(read("app:3000", "https://preisalarm.lan"), []);

    expect(reason).toContain("„https://preisalarm.lan“");
    expect(reason).not.toContain("APP_ORIGINS");
  });

  it("does not repeat a header of any length", () => {
    const reason = reasonFor(read(`${"x".repeat(5000)}.example`), []);

    expect(reason.length).toBeLessThan(700);
  });
});

describe("the proxy in front of every page", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  function send(
    { method = "GET", ...headers }: Record<string, string>,
    configured = "",
  ) {
    vi.stubEnv("APP_ORIGINS", configured);
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    const response = proxy(
      new NextRequest("http://localhost:3000/produkte", { method, headers }),
    );
    return { response, log };
  }

  it("passes on what is fine, and says nothing", () => {
    const { response, log } = send({ host: "localhost:3000" });

    expect(response.headers.get("x-middleware-next")).toBe("1");
    expect(log).not.toHaveBeenCalled();
  });

  it("reads the list when a request arrives, not when it is built", () => {
    // The container's image is built long before anybody knows the address.
    const headers = { host: "preisalarm.example.com" };

    expect(send(headers).response.status).toBe(403);
    expect(send(headers, "preisalarm.example.com").response.status).toBe(200);
  });

  it("hands the public name on", () => {
    const { response } = send(
      {
        method: "POST",
        host: "app:3000",
        origin: "https://preisalarm.example.com",
        "next-action": "4056",
      },
      "preisalarm.example.com",
    );

    expect(response.headers.get("x-middleware-request-x-forwarded-host")).toBe(
      "preisalarm.example.com",
    );
    // Overriding one header must not lose the others.
    expect(response.headers.get("x-middleware-request-next-action")).toBe(
      "4056",
    );
  });

  it("leaves no address out", async () => {
    // A `matcher` would. What it was meant for was the build's own files, and
    // what it also let past was the not-found page with our sidebar in it.
    expect(await import("../../proxy")).not.toHaveProperty("config");
  });

  it("explains a refusal, and says what is configured in the log only", async () => {
    const { response, log } = send(
      { host: "boese.example" },
      "preisalarm.example.com",
    );
    const text = await response.text();

    expect(response.status).toBe(403);
    expect(response.headers.get("content-type")).toBe(
      "text/plain; charset=utf-8",
    );
    expect(text).toContain("boese.example");
    expect(text).not.toContain("preisalarm.example.com");
    expect(log).toHaveBeenCalledExactlyOnceWith(
      `${text} In APP_ORIGINS steht bisher: preisalarm.example.com.`,
    );
  });

  it("refuses a write in the one form Next's client passes on", () => {
    // It reads the text of an answer that is exactly `text/plain`, and
    // replaces every other one by a sentence of its own.
    const { response } = send({
      method: "POST",
      host: "localhost:3000",
      origin: "https://boese.example",
    });

    expect(response.status).toBe(403);
    expect(response.headers.get("content-type")).toBe("text/plain");
  });
});
