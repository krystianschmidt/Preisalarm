import { describe, expect, it } from "vitest";

import {
  SerpApiConfigError,
  SerpApiQuotaExhaustedError,
  SerpApiResponseError,
  SerpApiValidationError,
  buildSearchParams,
  mapEnvelopeToOffers,
  redactKey,
  searchGoogleShopping,
  type SearchEnv,
} from "../../src/lib/search/serpapi";

const KEY = "test-key-abc123";
const ENV: SearchEnv = { SERPAPI_KEY: KEY };

/** Minimal well-formed result, matching the currently assumed field names. */
function result(overrides: Record<string, unknown> = {}) {
  return {
    title: "4x Continental TS860 205/55 R16 91H",
    price: "498,00 €",
    extracted_price: 498,
    currency: "EUR",
    source: "ReifenDirekt",
    product_link: "https://example.test/offer/1",
    thumbnail: "https://example.test/thumb/1.jpg",
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

// ---------------------------------------------------------------------------
// Request building
// ---------------------------------------------------------------------------

describe("query execution", () => {
  it("uses German defaults when no region variables are set", () => {
    const params = buildSearchParams(
      "Winterreifen 205/55 R16 Continental",
      ENV,
    );

    expect(params.get("engine")).toBe("google_shopping");
    expect(params.get("q")).toBe("Winterreifen 205/55 R16 Continental");
    expect(params.get("gl")).toBe("de");
    expect(params.get("hl")).toBe("de");
    expect(params.get("google_domain")).toBe("google.de");
  });

  it("honours region overrides from the environment", () => {
    const params = buildSearchParams("Winterreifen", {
      ...ENV,
      SEARCH_GL: "at",
      SEARCH_GOOGLE_DOMAIN: "google.at",
    });

    expect(params.get("gl")).toBe("at");
    expect(params.get("google_domain")).toBe("google.at");
    expect(params.get("hl")).toBe("de");
  });

  it("passes the query through unmodified", () => {
    const query = "Winterreifen 205/55 R16 Continental";
    expect(buildSearchParams(query, ENV).get("q")).toBe(query);
  });

  it("raises a configuration error naming the missing variable", () => {
    expect(() => buildSearchParams("x", {})).toThrowError(SerpApiConfigError);

    try {
      buildSearchParams("x", { SERPAPI_KEY: "   " });
      expect.unreachable("expected a config error");
    } catch (error) {
      expect(error).toBeInstanceOf(SerpApiConfigError);
      expect((error as SerpApiConfigError).message).toContain("SERPAPI_KEY");
    }
  });

  it("raises the configuration error before any request is attempted", async () => {
    let called = false;
    const spyFetch = (async () => {
      called = true;
      return jsonResponse({});
    }) as unknown as typeof globalThis.fetch;

    await expect(
      searchGoogleShopping("x", { env: {}, fetch: spyFetch }),
    ).rejects.toBeInstanceOf(SerpApiConfigError);
    expect(called).toBe(false);
  });
});

describe("key redaction", () => {
  it("removes the key from arbitrary text", () => {
    expect(
      redactKey(`https://serpapi.com/search?api_key=${KEY}`, KEY),
    ).not.toContain(KEY);
    expect(redactKey(`api_key=${KEY}`, KEY)).toContain("[REDACTED]");
  });
});

// ---------------------------------------------------------------------------
// Mapping
// ---------------------------------------------------------------------------

describe("mapping to offers", () => {
  it("maps a well-formed result", () => {
    const [offer] = mapEnvelopeToOffers({ shopping_results: [result()] });

    expect(offer).toEqual({
      title: "4x Continental TS860 205/55 R16 91H",
      rawTitle: "4x Continental TS860 205/55 R16 91H",
      price: 498,
      currency: "EUR",
      merchant: "ReifenDirekt",
      url: "https://example.test/offer/1",
      thumbnail: "https://example.test/thumb/1.jpg",
    });
  });

  it("falls back from product_link to link", () => {
    const [offer] = mapEnvelopeToOffers({
      shopping_results: [
        result({
          product_link: undefined,
          link: "https://example.test/fallback",
        }),
      ],
    });
    expect(offer?.url).toBe("https://example.test/fallback");
  });

  it("surfaces a missing price as null, never zero", () => {
    const [offer] = mapEnvelopeToOffers({
      shopping_results: [result({ extracted_price: undefined })],
    });

    expect(offer?.price).toBeNull();
    expect(offer?.price).not.toBe(0);
  });

  it("keeps a priceless offer rather than discarding it", () => {
    const offers = mapEnvelopeToOffers({
      shopping_results: [result({ extracted_price: null })],
    });
    expect(offers).toHaveLength(1);
  });

  it("invents no placeholder for a missing merchant or thumbnail", () => {
    const [offer] = mapEnvelopeToOffers({
      shopping_results: [result({ source: undefined, thumbnail: null })],
    });

    expect(offer?.merchant).toBeNull();
    expect(offer?.thumbnail).toBeNull();
  });

  it("tolerates unknown extra fields", () => {
    const offers = mapEnvelopeToOffers({
      shopping_results: [result({ some_new_field: "whatever" })],
      unexpected_top_level: 1,
    });
    expect(offers).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Response shape validation
// ---------------------------------------------------------------------------

describe("response shape validation", () => {
  it("raises when the results container is missing entirely", () => {
    expect(() =>
      mapEnvelopeToOffers({ search_metadata: { id: "x" } }),
    ).toThrowError(SerpApiValidationError);
  });

  it("names the missing container so a rename is diagnosable", () => {
    try {
      mapEnvelopeToOffers({ search_metadata: { id: "x" } });
      expect.unreachable("expected a validation error");
    } catch (error) {
      expect((error as Error).message).toContain("shopping_results");
    }
  });

  it("returns zero offers for a well-formed empty response", () => {
    expect(mapEnvelopeToOffers({ shopping_results: [] })).toEqual([]);
  });

  it("accepts an explicit zero-result marker without the container", () => {
    expect(
      mapEnvelopeToOffers({ search_information: { total_results: 0 } }),
    ).toEqual([]);
  });

  it("raises when a result is missing its title", () => {
    expect(() =>
      mapEnvelopeToOffers({ shopping_results: [{ extracted_price: 1 }] }),
    ).toThrowError(SerpApiValidationError);
  });
});

// ---------------------------------------------------------------------------
// Failure reporting
// ---------------------------------------------------------------------------

describe("transport and quota failure reporting", () => {
  it("raises a response error carrying the status", async () => {
    const failing = (async () =>
      new Response("upstream boom", {
        status: 503,
      })) as unknown as typeof fetch;

    try {
      await searchGoogleShopping("x", { env: ENV, fetch: failing });
      expect.unreachable("expected a response error");
    } catch (error) {
      expect(error).toBeInstanceOf(SerpApiResponseError);
      expect((error as SerpApiResponseError).status).toBe(503);
    }
  });

  it("keeps the API key out of error messages", async () => {
    const failing = (async () =>
      new Response(`bad request for api_key=${KEY}`, {
        status: 400,
      })) as unknown as typeof fetch;

    try {
      await searchGoogleShopping("x", { env: ENV, fetch: failing });
      expect.unreachable("expected a response error");
    } catch (error) {
      expect((error as Error).message).not.toContain(KEY);
      expect((error as Error).message).toContain("[REDACTED]");
    }
  });

  it("identifies quota exhaustion from a 429", async () => {
    const throttled = (async () =>
      new Response("slow down", { status: 429 })) as unknown as typeof fetch;

    await expect(
      searchGoogleShopping("x", { env: ENV, fetch: throttled }),
    ).rejects.toBeInstanceOf(SerpApiQuotaExhaustedError);
  });

  it("identifies quota exhaustion from an in-band error message", () => {
    expect(() =>
      mapEnvelopeToOffers({
        error: "Your account has run out of searches.",
      }),
    ).toThrowError(SerpApiQuotaExhaustedError);
  });

  it("distinguishes a generic provider error from quota exhaustion", () => {
    try {
      mapEnvelopeToOffers({ error: "Unsupported `gl` parameter." });
      expect.unreachable("expected a validation error");
    } catch (error) {
      expect(error).toBeInstanceOf(SerpApiValidationError);
      expect(error).not.toBeInstanceOf(SerpApiQuotaExhaustedError);
    }
  });

  it("reports a non-JSON body as a validation error", async () => {
    const html = (async () =>
      new Response("<html>maintenance</html>", {
        status: 200,
      })) as unknown as typeof fetch;

    await expect(
      searchGoogleShopping("x", { env: ENV, fetch: html }),
    ).rejects.toBeInstanceOf(SerpApiValidationError);
  });

  it("returns offers on a successful live-shaped response", async () => {
    const ok = (async () =>
      jsonResponse({
        shopping_results: [result()],
      })) as unknown as typeof fetch;

    const offers = await searchGoogleShopping("x", { env: ENV, fetch: ok });
    expect(offers).toHaveLength(1);
    expect(offers[0]?.price).toBe(498);
  });
});

// ---------------------------------------------------------------------------
// Quota discipline
// ---------------------------------------------------------------------------

describe("quota discipline", () => {
  it("blocks the global fetch so no test can reach the provider", async () => {
    // The setup file replaces globalThis.fetch for every test. A call that
    // forgets to inject a fetch must fail loudly rather than spend quota.
    await expect(searchGoogleShopping("x", { env: ENV })).rejects.toThrowError(
      /live network request/i,
    );
  });

  it("stays blocked even when a key is present in the real environment", async () => {
    const previous = process.env["SERPAPI_KEY"];
    process.env["SERPAPI_KEY"] = KEY;
    try {
      await expect(searchGoogleShopping("x")).rejects.toThrowError(
        /live network request/i,
      );
    } finally {
      if (previous === undefined) delete process.env["SERPAPI_KEY"];
      else process.env["SERPAPI_KEY"] = previous;
    }
  });
});
