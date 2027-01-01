import { inspect } from "node:util";

import { describe, expect, it } from "vitest";

import { REAL_ANSWERS, realOffers } from "../helpers/real-answers";

import { anOffer } from "../../src/lib/search/offer";

import {
  SerpApiConfigError,
  SerpApiQuotaExhaustedError,
  SerpApiResponseError,
  SerpApiTransportError,
  SerpApiValidationError,
  mapEnvelopeToOffers,
  obstacleOf,
  searchGoogleShopping,
  shoppingQuestion,
  type SearchEnv,
} from "../../src/lib/search/serpapi";

const KEY = "test-key-abc123";
const ENV: SearchEnv = { SERPAPI_KEY: KEY };

/** Minimal well-formed result, matching the documented field names. */
function result(overrides: Record<string, unknown> = {}) {
  return {
    title: "4x Continental TS860 205/55 R16 91H",
    price: "498,00 €",
    extracted_price: 498,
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
  it("asks in Germany unless told otherwise, the query unmodified", () => {
    // No result count either: the provider ignores one.
    expect(shoppingQuestion("Winterreifen 205/55 R16 Continental", {})).toEqual(
      {
        engine: "google_shopping",
        q: "Winterreifen 205/55 R16 Continental",
        gl: "de",
        hl: "de",
        google_domain: "google.de",
      },
    );
  });

  it("honours region overrides from the environment", () => {
    expect(
      shoppingQuestion("Winterreifen", {
        SEARCH_GL: "at",
        SEARCH_GOOGLE_DOMAIN: "google.at",
      }),
    ).toMatchObject({ gl: "at", google_domain: "google.at", hl: "de" });
  });

  it("sends the question with the key", async () => {
    let asked: URL | undefined;
    await searchGoogleShopping("Winterreifen 205/55 R16", {
      env: { SERPAPI_KEY: ` ${KEY}\n` },
      fetch: (async (url: string) => {
        asked = new URL(url);
        return jsonResponse({ shopping_results: [] });
      }) as unknown as typeof fetch,
    });

    expect(asked?.origin).toBe("https://serpapi.com");
    expect(asked?.searchParams.get("q")).toBe("Winterreifen 205/55 R16");
    expect(asked?.searchParams.get("api_key")).toBe(KEY);
  });

  it.each([undefined, "   "])(
    "names the missing variable before any request (%j)",
    async (key) => {
      let called = false;
      const spyFetch = (async () => {
        called = true;
        return jsonResponse({});
      }) as unknown as typeof globalThis.fetch;

      const error: unknown = await searchGoogleShopping("x", {
        env: { SERPAPI_KEY: key },
        fetch: spyFetch,
      }).catch((reason: unknown) => reason);

      expect(error).toBeInstanceOf(SerpApiConfigError);
      expect((error as Error).message).toContain("SERPAPI_KEY");
      expect(called).toBe(false);
    },
  );
});

// ---------------------------------------------------------------------------
// Mapping
// ---------------------------------------------------------------------------

describe("mapping to offers", () => {
  it("maps a well-formed result", () => {
    const [offer] = mapEnvelopeToOffers({
      shopping_results: [
        result({
          rating: 4.6,
          reviews: 812,
          immersive_product_page_token: "eyJlaSI6",
        }),
      ],
    });

    expect(offer).toEqual(
      anOffer({
        origin: "shopping",
        rawTitle: "4x Continental TS860 205/55 R16 91H",
        price: 498,
        currency: "EUR",
        merchant: "ReifenDirekt",
        url: "https://example.test/offer/1",
        thumbnail: "https://example.test/thumb/1.jpg",
        rating: 4.6,
        reviews: 812,
        pageToken: "eyJlaSI6",
      }),
    );
  });

  it.each([
    ["498,00 €", "EUR"],
    ["€608", "EUR"],
    ["CHF 512.40", "CHF"],
    ["TRY 28,782.94", "TRY"],
    ["$5.88", "USD"],
    ["£12.00", "GBP"],
  ])("reads the currency out of %s", (price, currency) => {
    // There is no `currency` field in a result. The display string is the
    // only place that says what the number next to it is worth.
    const [offer] = mapEnvelopeToOffers({
      shopping_results: [result({ price })],
    });
    expect(offer?.currency).toBe(currency);
  });

  it("leaves an unreadable currency unknown", () => {
    const [offer] = mapEnvelopeToOffers({
      shopping_results: [result({ price: "498,00" })],
    });
    expect(offer?.currency).toBeNull();
  });

  it("takes the shop's own price where Google shows a conversion", () => {
    // From the real answer: a shop in Tanzania among German ones.
    const [offer] = mapEnvelopeToOffers({
      shopping_results: [
        result({
          price: "363,16 €",
          extracted_price: 363.16,
          alternative_price: {
            price: "1.086.000 TZS",
            extracted_price: 1086000,
            currency: "TZS",
          },
        }),
      ],
    });
    expect(offer).toMatchObject({ price: 1086000, currency: "TZS" });
  });

  it.each([
    // The provider's documentation shows the sign where the answer has a code.
    [{ extracted_price: 608, currency: "€" }, 608, "EUR"],
    [{ extracted_price: 4290, currency: "kr" }, 4290, "XXX"],
    [{ currency: "TZS" }, null, "TZS"],
    [{}, null, "XXX"],
  ])("never passes %j off as the converted price", (own, price, currency) => {
    const [offer] = mapEnvelopeToOffers({
      shopping_results: [result({ alternative_price: own })],
    });
    expect(offer).toMatchObject({ price, currency });
  });

  // The first two as a German search delivers them, the others as documented.
  it.each(["gebraucht", "erneuert", "used", "refurbished"])(
    "marks %s goods as second-hand",
    (value) => {
      const [offer] = mapEnvelopeToOffers({
        shopping_results: [result({ second_hand_condition: value })],
      });
      expect(offer?.secondHand).toBe(true);
    },
  );

  it("recognises a monthly rate in the documented shape", () => {
    // Quoted from the provider's documentation: the instalment takes the place
    // of the price, and nothing in the number itself gives it away.
    const [offer] = mapEnvelopeToOffers({
      shopping_results: [
        result({
          price: "$20.99/mo",
          extracted_price: 20.99,
          installment: {
            price: "$20.99/mo",
            extracted_price: 20.99,
            period: 36,
          },
        }),
      ],
    });
    expect(offer?.monthlyRate).toBe(true);
  });

  it("keeps a full price that merely offers instalments as well", () => {
    const [offer] = mapEnvelopeToOffers({
      shopping_results: [
        result({
          installment: {
            price: "20,75 €/Monat",
            extracted_price: 20.75,
            period: 24,
          },
        }),
      ],
    });
    expect(offer).toMatchObject({ monthlyRate: false, price: 498 });
  });

  it.each([
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "kein Link",
  ])("drops %s, which must never become a link", (link) => {
    const [offer] = mapEnvelopeToOffers({
      shopping_results: [result({ product_link: link })],
    });
    expect(offer?.url).toBeNull();
  });

  it("changes nothing about a link but its spaces", () => {
    // Every real one contains the search as it was typed. A notification hands
    // the link to a phone, and not every one opens an address with a space.
    const [offer] = mapEnvelopeToOffers({
      shopping_results: [
        result({
          product_link:
            "https://www.google.de/search?ibp=oshop&q=Winterreifen 205/55 R16" +
            "&prds=productid:2,headlineOfferDocid:3,rds:PC_4|PROD_PC_4,pvt:hg",
        }),
      ],
    });

    expect(offer?.url).toBe(
      "https://www.google.de/search?ibp=oshop&q=Winterreifen%20205/55%20R16" +
        "&prds=productid:2,headlineOfferDocid:3,rds:PC_4|PROD_PC_4,pvt:hg",
    );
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
// Real answers
// ---------------------------------------------------------------------------

describe("the answers captured on 31 December 2026", () => {
  it.each([
    // [answer, offers marked as second-hand, shops that sell in no euros]
    [REAL_ANSWERS.tyresByBrand, 13, []],
    [REAL_ANSWERS.tyresByBrandAgain, 13, []],
    [REAL_ANSWERS.tyres, 0, []],
    [
      REAL_ANSWERS.headphones,
      14,
      [
        ["CatchyJo", 340, "JOD"],
        ["Empire Online Shopping", 1086000, "TZS"],
      ],
    ],
  ])("reads every offer in %s", (file, secondHand, foreign) => {
    const offers = realOffers(file);

    expect(offers).toHaveLength(40);
    expect(
      offers
        .filter(({ currency }) => currency !== "EUR")
        .map(({ merchant, price, currency }) => [merchant, price, currency]),
    ).toEqual(foreign);
    for (const offer of offers) {
      expect(offer.price, offer.rawTitle).toBeGreaterThan(0);
      expect(offer.merchant, offer.rawTitle).toBeTruthy();
      expect(offer.monthlyRate, offer.rawTitle).toBe(false);
      // Usable as it stands: the ones delivered contained spaces.
      expect(new URL(offer.url!).href, offer.rawTitle).toBe(offer.url);
    }
    expect(new Set(offers.map(({ url }) => url)).size).toBe(40);
    expect(offers.filter((offer) => offer.secondHand)).toHaveLength(secondHand);
  });

  it("brings stars for most of them, always with how many gave them", () => {
    const offers = Object.values(REAL_ANSWERS).flatMap(realOffers);
    const rated = offers.filter(({ rating }) => rating !== null);

    expect([rated.length, offers.length]).toEqual([141, 160]);
    for (const { rating, reviews } of rated) {
      expect(rating).toBeGreaterThanOrEqual(1);
      expect(rating).toBeLessThanOrEqual(5);
      expect(reviews).toBeGreaterThan(0);
    }
  });

  it("always brings the token that opens the product's page", () => {
    const offers = Object.values(REAL_ANSWERS).flatMap(realOffers);
    expect(offers.filter(({ pageToken }) => pageToken === null)).toEqual([]);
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

  it("reads the documented empty answer as zero offers", () => {
    // A search that found nothing is a success, and says so in `error`.
    expect(
      mapEnvelopeToOffers({
        search_metadata: { status: "Success" },
        error: "Google hasn't returned any results for this query.",
      }),
    ).toEqual([]);
  });

  it("does not read a failed search as an empty one", () => {
    expect(() =>
      mapEnvelopeToOffers({
        search_metadata: { status: "Error" },
        error: "We couldn't get valid results for this search.",
      }),
    ).toThrowError(SerpApiValidationError);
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
    const exhausted = (async () =>
      jsonResponse(
        { error: "Your account has run out of searches." },
        429,
      )) as unknown as typeof fetch;

    await expect(
      searchGoogleShopping("x", { env: ENV, fetch: exhausted }),
    ).rejects.toBeInstanceOf(SerpApiQuotaExhaustedError);
  });

  it("does not call a throttled hour an exhausted month", async () => {
    // The same status means both, and they need opposite reactions: wait an
    // hour, or wait for the next month.
    const throttled = (async () =>
      jsonResponse(
        { error: "You are exceeding the hourly throughput limit." },
        429,
      )) as unknown as typeof fetch;

    const error: unknown = await searchGoogleShopping("x", {
      env: ENV,
      fetch: throttled,
    }).catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(SerpApiResponseError);
    expect((error as SerpApiResponseError).status).toBe(429);
    expect((error as Error).message).toContain("hourly throughput limit");
  });

  it("gives up on a provider that never answers", async () => {
    let signal: AbortSignal | null | undefined;
    const hanging = (async (_url: string, init?: RequestInit) => {
      signal = init?.signal;
      throw new DOMException("timed out", "TimeoutError");
    }) as unknown as typeof fetch;

    const error: unknown = await searchGoogleShopping("x", {
      env: ENV,
      fetch: hanging,
    }).catch((reason: unknown) => reason);

    expect(signal).toBeInstanceOf(AbortSignal);
    expect(error).toBeInstanceOf(SerpApiTransportError);
    expect((error as Error).message).toContain("Zeitlimit");
  });

  it("reports an answer that breaks off as a transport failure", async () => {
    const breaking = (async () =>
      new Response(
        new ReadableStream({
          start(controller) {
            controller.error(new TypeError("terminated"));
          },
        }),
      )) as unknown as typeof fetch;

    await expect(
      searchGoogleShopping("x", { env: ENV, fetch: breaking }),
    ).rejects.toBeInstanceOf(SerpApiTransportError);
  });

  it("carries the key neither in the message nor in what is attached", async () => {
    // A logger that prints the whole error prints its cause as well.
    const failing = (async (url: string) => {
      throw new TypeError(`Failed to parse URL from ${url}`);
    }) as unknown as typeof fetch;

    const error: unknown = await searchGoogleShopping("x", {
      env: ENV,
      fetch: failing,
    }).catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(SerpApiTransportError);
    expect(inspect(error, { depth: null })).not.toContain(KEY);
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

  it.each([
    ["an empty allowance", new SerpApiQuotaExhaustedError("leer"), "quota"],
    ["a missing key", new SerpApiConfigError("SERPAPI_KEY"), "key"],
    ["a refused key", new SerpApiResponseError(401, "Invalid key"), "key"],
    ["a closed account", new SerpApiResponseError(403, "Disabled"), "key"],
    // The next run may well be answered.
    ["a throttled hour", new SerpApiResponseError(429, "hourly"), null],
    ["a broken server", new SerpApiResponseError(503, ""), null],
    ["no connection", new SerpApiTransportError("offline"), null],
    ["a bug of our own", new TypeError("x is undefined"), null],
  ])("knows whether %s stands in the way of every search", (_, error, what) => {
    expect(obstacleOf(error)).toBe(what);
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
