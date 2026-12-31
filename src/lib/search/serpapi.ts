/**
 * SerpApi Google Shopping client.
 *
 * The response shape was read off four real answers on 31 December 2026. They
 * are in `fixtures/serp-*.json`, and docs/findings/serpapi-response.md says
 * what they show and which fields were not among them.
 *
 * Validation happens at the boundary on purpose: if the provider renames a
 * field, we want a loud error naming it, not zero offers — which is
 * indistinguishable from an empty market and would go unnoticed for weeks.
 *
 * Every message here ends up in the run history, so they are German and carry
 * no key.
 */
import { z } from "zod";

import { describeTransportError } from "@/lib/http";
import { redact } from "@/lib/redact";

const BASE_URL = "https://serpapi.com/search";

const DEFAULT_GL = "de";
const DEFAULT_HL = "de";
const DEFAULT_GOOGLE_DOMAIN = "google.de";

/**
 * The provider searches while the connection waits, so this is generous. It
 * exists because without a limit one answer that never comes holds the whole
 * run.
 */
const TIMEOUT_MS = 60_000;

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
      `${variableName} ist nicht gesetzt. ` +
        `.env.example nach .env kopieren und dort eintragen.`,
    );
  }
}

/**
 * The request never completed — DNS, TLS, socket, timeout.
 *
 * Deliberately without the original error as `cause`: it can quote the request
 * URL, the key is part of that URL, and a logger prints causes too.
 */
export class SerpApiTransportError extends SerpApiError {}

/** The provider answered with a non-success status. */
export class SerpApiResponseError extends SerpApiError {
  constructor(
    readonly status: number,
    detail: string,
  ) {
    super(
      `SerpApi antwortete mit Status ${status}${detail ? `: ${detail}` : ""}`,
    );
  }
}

/**
 * The monthly search allowance is used up. Distinct from a generic response
 * error so scheduling logic can react to it without parsing message text.
 */
export class SerpApiQuotaExhaustedError extends SerpApiError {
  constructor(detail: string) {
    super(`Das Suchkontingent bei SerpApi ist aufgebraucht: ${detail}`);
  }
}

/** The body did not match the expected shape — most likely an upstream change. */
export class SerpApiValidationError extends SerpApiError {}

// ---------------------------------------------------------------------------
// Response schema
// ---------------------------------------------------------------------------

/**
 * Loose objects throughout: unknown extra fields are fine and expected,
 * missing expected fields are not.
 */
const shoppingResultSchema = z.looseObject({
  title: z.string(),
  /** Display string, e.g. "498,00 €". The only place the currency appears. */
  price: z.string().nullish(),
  /** Numeric price. The only field we trust for comparison. */
  extracted_price: z.number().nullish(),
  /**
   * What the shop asks, where it sells in another currency. The two fields
   * above are then Google's conversion of the day.
   */
  alternative_price: z
    .looseObject({
      extracted_price: z.number().nullish(),
      currency: z.string().nullish(),
    })
    .nullish(),
  /** Present when the listing quotes a monthly payment. */
  installment: z
    .looseObject({ extracted_price: z.number().nullish() })
    .nullish(),
  /** In the language of the search: „gebraucht“, „erneuert“. Absent if new. */
  second_hand_condition: z.string().nullish(),
  /** Merchant name. */
  source: z.string().nullish(),
  /** Documented, but in none of the real answers. */
  link: z.string().nullish(),
  /** Google's page for this offer, not the merchant's. */
  product_link: z.string().nullish(),
  thumbnail: z.string().nullish(),
});

const envelopeSchema = z.looseObject({
  /** Also set by a search that succeeded and simply found nothing. */
  error: z.string().nullish(),
  search_metadata: z.looseObject({ status: z.string().nullish() }).nullish(),
  search_information: z
    .looseObject({ total_results: z.number().nullish() })
    .nullish(),
  shopping_results: z.array(shoppingResultSchema).nullish(),
});

type ShoppingResult = z.infer<typeof shoppingResultSchema>;

// ---------------------------------------------------------------------------
// Offer contract
// ---------------------------------------------------------------------------

/**
 * A single offer, normalized away from provider naming.
 *
 * Guaranteed: the title and the two flags.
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
  /** What the shop asks, in its own currency. Shipping is not included. */
  price: number | null;
  /** ISO 4217 code, or null when the listing does not make it clear. */
  currency: string | null;
  merchant: string | null;
  /** Always http(s) — it is rendered as a link and sent in notifications. */
  url: string | null;
  thumbnail: string | null;
  rawTitle: string;
  /** The provider marks it as used or refurbished. `false` proves nothing. */
  secondHand: boolean;
  /** `price` is one month's payment, not what the item costs. */
  monthlyRate: boolean;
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
 * No result count: this engine returns one page of about forty offers and
 * ignores `num`.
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
    api_key: apiKey,
  });
}

// ---------------------------------------------------------------------------
// Quota detection
// ---------------------------------------------------------------------------

const QUOTA_PATTERN =
  /run out of searches|out of searches|search(es)? quota|exceeded your (monthly )?(search|plan)/i;

// ---------------------------------------------------------------------------
// Mapping
// ---------------------------------------------------------------------------

const CURRENCY_BY_SIGN: Record<string, string> = {
  "€": "EUR",
  $: "USD",
  "£": "GBP",
};

/** Signs first: "UVP 498,00 €" holds three capitals that are no currency. */
function readCurrency(price: string): string | null {
  const sign = /[€$£]/.exec(price)?.[0];
  if (sign !== undefined) return CURRENCY_BY_SIGN[sign] ?? null;
  return /\b[A-Z]{3}\b/.exec(price)?.[0] ?? null;
}

/**
 * The address as a browser would open it, or null when it is not a web address.
 *
 * Google's are delivered with the spaces of the search still in them. A browser
 * puts up with that, a notification on a phone need not.
 */
function webAddress(url: string | null | undefined): string | null {
  const address = url == null ? null : URL.parse(url);
  return address?.protocol === "https:" || address?.protocol === "http:"
    ? address.href
    : null;
}

function toOffer(result: ShoppingResult): RawOffer {
  const shown = result.extracted_price ?? null;
  const foreign = result.alternative_price;

  return {
    title: result.title,
    rawTitle: result.title,
    price: foreign ? (foreign.extracted_price ?? null) : shown,
    // `XXX` is the code for a currency that cannot be named. `null` would pass
    // for the product's own.
    currency: foreign
      ? (readCurrency(foreign.currency ?? "") ?? "XXX")
      : readCurrency(result.price ?? ""),
    merchant: result.source ?? null,
    url: webAddress(result.product_link) ?? webAddress(result.link),
    thumbnail: result.thumbnail ?? null,
    secondHand: result.second_hand_condition != null,
    // A rate is delivered in place of the price, so the two are then equal. A
    // listing that states both keeps its full price.
    monthlyRate:
      shown !== null && result.installment?.extracted_price === shown,
  };
}

/**
 * Maps an answer to offers.
 *
 * Distinguishes three cases the provider presents similarly:
 *  - a search that succeeded and found nothing      -> zero offers
 *  - a search that failed                           -> error with its reason
 *  - an answer with neither results nor a statement -> validation error
 *
 * The last is what an upstream field rename looks like, and silently returning
 * `[]` for it is the failure mode this whole module exists to avoid.
 */
export function mapEnvelopeToOffers(envelope: unknown): RawOffer[] {
  const parsed = envelopeSchema.safeParse(envelope);
  if (!parsed.success) {
    const paths = parsed.error.issues.map((issue) => issue.path.join("."));
    throw new SerpApiValidationError(
      `Die Antwort von SerpApi hat nicht die erwartete Form. ` +
        `Betroffen: ${[...new Set(paths)].slice(0, 3).join(", ") || "die ganze Antwort"}.`,
    );
  }

  const body = parsed.data;

  if (body.error && QUOTA_PATTERN.test(body.error)) {
    throw new SerpApiQuotaExhaustedError(body.error);
  }

  // "Google hasn't returned any results for this query." arrives in `error`
  // too, but under a status that says the search itself went well.
  const foundNothing =
    body.search_information?.total_results === 0 ||
    (body.error != null && body.search_metadata?.status === "Success");

  if (body.error && !foundNothing) {
    throw new SerpApiValidationError(`SerpApi meldet: ${body.error}`);
  }

  if (body.shopping_results == null) {
    if (foundNothing) return [];
    throw new SerpApiValidationError(
      "Die Antwort von SerpApi enthält weder `shopping_results` noch einen " +
        "Hinweis, dass nichts gefunden wurde. Vermutlich hat der Anbieter das " +
        "Feld umbenannt — siehe docs/findings/serpapi-response.md.",
    );
  }

  return body.shopping_results.map(toOffer);
}

// ---------------------------------------------------------------------------
// Live search
// ---------------------------------------------------------------------------

/** The provider's own explanation, or the start of whatever else came back. */
function readErrorDetail(bodyText: string): string {
  try {
    const { error } = JSON.parse(bodyText) as { error?: unknown };
    if (typeof error === "string") return error;
  } catch {
    // Not JSON: an error page from something in between.
  }
  return bodyText.slice(0, 300);
}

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

  let response: Response;
  let bodyText: string;
  try {
    response = await doFetch(`${BASE_URL}?${params.toString()}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    // Inside, because a connection can break off halfway through the body.
    bodyText = await response.text();
  } catch (error) {
    const detail = redact(describeTransportError(error), env.SERPAPI_KEY);
    throw new SerpApiTransportError(`SerpApi nicht erreichbar: ${detail}`);
  }

  if (!response.ok) {
    // Status 429 means an exhausted month as well as a throttled hour. Only
    // the text tells which, so only the text decides.
    const detail = redact(readErrorDetail(bodyText), env.SERPAPI_KEY);
    if (QUOTA_PATTERN.test(detail)) {
      throw new SerpApiQuotaExhaustedError(detail);
    }
    throw new SerpApiResponseError(response.status, detail);
  }

  let body: unknown;
  try {
    body = JSON.parse(bodyText);
  } catch {
    throw new SerpApiValidationError(
      "Die Antwort von SerpApi ist kein lesbares JSON.",
    );
  }

  return mapEnvelopeToOffers(body);
}
