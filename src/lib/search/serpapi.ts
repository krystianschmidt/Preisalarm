/**
 * SerpApi Google Shopping client.
 *
 * The response shape encoded here is a HYPOTHESIS taken from
 * docs/preisalarm-tool-implementierungsplan.md Phase 2, which states outright
 * that its field mapping is assumed and must be checked against a live
 * response. Once fixtures are captured, docs/findings/serpapi-response.md
 * records what the provider actually returns and this file is corrected to
 * match. Until then, treat every field name below as unverified.
 *
 * Validation happens at the boundary on purpose: if the provider renames a
 * field, we want a loud error naming it, not zero offers — which is
 * indistinguishable from an empty market and would go unnoticed for weeks.
 */
import { z } from "zod";

const BASE_URL = "https://serpapi.com/search";

const DEFAULT_GL = "de";
const DEFAULT_HL = "de";
const DEFAULT_GOOGLE_DOMAIN = "google.de";

/** Results requested per query. SerpApi caps this at 100. */
const RESULT_COUNT = "40";

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

/**
 * Base for everything this module throws, so callers can catch one type.
 *
 * Exported although nothing imports it yet: it and `SerpApiTransportError` are
 * thrown by exported functions, which makes them part of those functions'
 * contract. A caller has no other way to discriminate a transport failure from
 * a quota exhaustion. Not dead code — see docs/findings/test-coverage.md for
 * the distinction this project draws.
 */
export class SerpApiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

/** Missing or empty configuration. Raised before any network request. */
export class SerpApiConfigError extends SerpApiError {
  constructor(readonly variableName: string) {
    super(
      `Environment variable ${variableName} is not set. ` +
        `Copy .env.example to .env and fill it in.`,
    );
  }
}

/** The request never completed — DNS, TLS, socket, abort. */
export class SerpApiTransportError extends SerpApiError {
  constructor(
    message: string,
    override readonly cause?: unknown,
  ) {
    super(message);
  }
}

/** The provider answered with a non-success status. */
export class SerpApiResponseError extends SerpApiError {
  constructor(
    readonly status: number,
    detail?: string,
  ) {
    super(
      `SerpApi responded with status ${status}${detail ? `: ${detail}` : ""}`,
    );
  }
}

/**
 * The monthly search allowance is used up. Distinct from a generic response
 * error so scheduling logic can react to it without parsing message text.
 */
export class SerpApiQuotaExhaustedError extends SerpApiError {
  constructor(detail?: string) {
    super(`SerpApi search quota exhausted${detail ? `: ${detail}` : ""}`);
  }
}

/** The body did not match the expected shape — most likely an upstream change. */
export class SerpApiValidationError extends SerpApiError {
  constructor(
    message: string,
    readonly issues?: unknown,
  ) {
    super(message);
  }
}

// ---------------------------------------------------------------------------
// Response schema (unverified — see file header)
// ---------------------------------------------------------------------------

/**
 * `.passthrough()` throughout: unknown extra fields are fine and expected,
 * missing expected fields are not.
 */
const shoppingResultSchema = z
  .object({
    title: z.string(),
    /** Display string, e.g. "498,00 €". Not machine-comparable. */
    price: z.string().nullish(),
    /** Numeric price. The only field we trust for comparison. */
    extracted_price: z.number().nullish(),
    currency: z.string().nullish(),
    /** Merchant name. */
    source: z.string().nullish(),
    link: z.string().nullish(),
    product_link: z.string().nullish(),
    thumbnail: z.string().nullish(),
  })
  .passthrough();

const searchInformationSchema = z
  .object({
    total_results: z.number().nullish(),
    /** Present on some engines; wording varies. */
    organic_results_state: z.string().nullish(),
  })
  .passthrough();

const envelopeSchema = z
  .object({
    /** SerpApi reports failures in-band with a 200 body carrying `error`. */
    error: z.string().nullish(),
    search_information: searchInformationSchema.nullish(),
    shopping_results: z.array(shoppingResultSchema).nullish(),
  })
  .passthrough();

export type SerpApiEnvelope = z.infer<typeof envelopeSchema>;

// ---------------------------------------------------------------------------
// Offer contract
// ---------------------------------------------------------------------------

/**
 * A single offer, normalized away from provider naming.
 *
 * Guaranteed: `title`, `rawTitle`.
 * Optional (null when the provider omits them): everything else.
 *
 * `price` is `null` — never `0` — when no numeric price could be read. A `0`
 * would sail through every threshold comparison in the system.
 *
 * `rawTitle` duplicates `title` today. The plan distinguishes them so that
 * `title` can later carry a cleaned/normalized form while `rawTitle` keeps
 * exactly what the merchant published, which is what unit resolution and the
 * review queue must quote.
 */
export interface RawOffer {
  title: string;
  price: number | null;
  currency: string | null;
  merchant: string | null;
  url: string | null;
  thumbnail: string | null;
  rawTitle: string;
}

// ---------------------------------------------------------------------------
// Request building
// ---------------------------------------------------------------------------

/**
 * The variables this module reads. The index signature is load-bearing: without
 * it TypeScript treats an all-optional interface as a "weak type" and rejects
 * `process.env`, which shares no declared property with it.
 */
export interface SearchEnv {
  SERPAPI_KEY?: string | undefined;
  SEARCH_GL?: string | undefined;
  SEARCH_HL?: string | undefined;
  SEARCH_GOOGLE_DOMAIN?: string | undefined;
  [key: string]: string | undefined;
}

export interface SearchDeps {
  /** Injected in tests. The suite blocks the global `fetch` outright. */
  fetch?: typeof globalThis.fetch;
  env?: SearchEnv;
}

/**
 * Builds the query parameters. Exported so tests can assert region handling
 * without touching the network.
 *
 * Throws {@link SerpApiConfigError} when the API key is missing — deliberately
 * before any request is constructed.
 */
export function buildSearchParams(
  query: string,
  env: SearchEnv = process.env,
): URLSearchParams {
  const apiKey = env.SERPAPI_KEY?.trim();
  if (!apiKey) throw new SerpApiConfigError("SERPAPI_KEY");

  return new URLSearchParams({
    engine: "google_shopping",
    q: query,
    gl: env.SEARCH_GL?.trim() || DEFAULT_GL,
    hl: env.SEARCH_HL?.trim() || DEFAULT_HL,
    google_domain: env.SEARCH_GOOGLE_DOMAIN?.trim() || DEFAULT_GOOGLE_DOMAIN,
    num: RESULT_COUNT,
    api_key: apiKey,
  });
}

/**
 * Removes the API key from any string bound for a log line or error message.
 * Every outward-facing string in this module goes through here.
 */
export function redactKey(text: string, apiKey: string | undefined): string {
  if (!apiKey) return text;
  return text.split(apiKey).join("[REDACTED]");
}

// ---------------------------------------------------------------------------
// Quota detection
// ---------------------------------------------------------------------------

const QUOTA_PATTERN =
  /run out of searches|out of searches|search(es)? quota|exceeded your (monthly )?(search|plan)/i;

function isQuotaMessage(message: string | null | undefined): boolean {
  return typeof message === "string" && QUOTA_PATTERN.test(message);
}

// ---------------------------------------------------------------------------
// Mapping
// ---------------------------------------------------------------------------

/**
 * Maps a validated envelope to offers.
 *
 * Distinguishes two cases the provider can present similarly:
 *  - a well-formed response whose result list is empty  -> zero offers
 *  - a response with no result list and no empty marker -> validation error
 *
 * The second case is what an upstream field rename looks like, and silently
 * returning `[]` for it is the failure mode this whole module exists to avoid.
 */
export function mapEnvelopeToOffers(envelope: unknown): RawOffer[] {
  const parsed = envelopeSchema.safeParse(envelope);
  if (!parsed.success) {
    throw new SerpApiValidationError(
      "SerpApi response did not match the expected shape.",
      parsed.error.issues,
    );
  }

  const body = parsed.data;

  if (isQuotaMessage(body.error)) {
    throw new SerpApiQuotaExhaustedError(body.error ?? undefined);
  }
  if (body.error) {
    throw new SerpApiValidationError(
      `SerpApi reported an error: ${body.error}`,
    );
  }

  const results = body.shopping_results;

  if (results == null) {
    const info = body.search_information;
    const explicitlyEmpty =
      info != null &&
      (info.total_results === 0 ||
        (typeof info.organic_results_state === "string" &&
          /empty|no results/i.test(info.organic_results_state)));

    if (!explicitlyEmpty) {
      throw new SerpApiValidationError(
        "SerpApi response contained no `shopping_results` array and no " +
          "explicit empty-result marker. The field may have been renamed " +
          "upstream — verify against docs/findings/serpapi-response.md.",
      );
    }
    return [];
  }

  return results.map((result): RawOffer => {
    const title = result.title;
    return {
      title,
      rawTitle: title,
      price:
        typeof result.extracted_price === "number" &&
        Number.isFinite(result.extracted_price)
          ? result.extracted_price
          : null,
      currency: result.currency ?? null,
      merchant: result.source ?? null,
      url: result.product_link ?? result.link ?? null,
      thumbnail: result.thumbnail ?? null,
    };
  });
}

// ---------------------------------------------------------------------------
// Live search
// ---------------------------------------------------------------------------

/**
 * Executes a live Google Shopping search. **Spends quota.**
 *
 * Nothing in the test suite may reach this; tests exercise
 * {@link buildSearchParams} and {@link mapEnvelopeToOffers} directly.
 */
export async function searchGoogleShopping(
  query: string,
  deps: SearchDeps = {},
): Promise<RawOffer[]> {
  const env: SearchEnv = deps.env ?? process.env;
  const doFetch = deps.fetch ?? globalThis.fetch;

  // Throws SerpApiConfigError before any request when the key is missing.
  const params = buildSearchParams(query, env);
  const apiKey = env.SERPAPI_KEY?.trim();
  const url = `${BASE_URL}?${params.toString()}`;

  let response: Response;
  try {
    response = await doFetch(url);
  } catch (cause) {
    throw new SerpApiTransportError(
      redactKey(
        `Request to SerpApi failed: ${cause instanceof Error ? cause.message : String(cause)}`,
        apiKey,
      ),
      cause,
    );
  }

  const bodyText = await response.text();

  if (!response.ok) {
    const detail = redactKey(bodyText.slice(0, 300), apiKey);
    if (response.status === 429 || isQuotaMessage(bodyText)) {
      throw new SerpApiQuotaExhaustedError(detail);
    }
    throw new SerpApiResponseError(response.status, detail);
  }

  let body: unknown;
  try {
    body = JSON.parse(bodyText);
  } catch {
    throw new SerpApiValidationError("SerpApi returned a non-JSON body.");
  }

  return mapEnvelopeToOffers(body);
}
