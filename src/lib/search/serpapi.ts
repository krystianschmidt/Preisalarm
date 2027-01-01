/**
 * SerpApi: how it is asked, what can go wrong, and its Google Shopping search.
 *
 * The response shape was read off four real answers on 31 December 2026. They
 * are in `fixtures/serp-*.json`, and docs/findings/serpapi-response.md says
 * what they show and which fields were not among them. The other searches are
 * in the modules beside this one.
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

import { anOffer, webAddress, type RawOffer } from "./offer";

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

/**
 * What has to change before any search is answered again. Null for everything
 * the next one may be spared.
 */
export function obstacleOf(error: unknown): "quota" | "key" | null {
  if (error instanceof SerpApiQuotaExhaustedError) return "quota";
  if (error instanceof SerpApiConfigError) return "key";
  return error instanceof SerpApiResponseError &&
    (error.status === 401 || error.status === 403)
    ? "key"
    : null;
}

// ---------------------------------------------------------------------------
// Asking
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

/** Country and language, for every search that goes through Google. */
export function regionOf(env: SearchEnv): Record<string, string> {
  return {
    gl: env.SEARCH_GL?.trim() || DEFAULT_GL,
    hl: env.SEARCH_HL?.trim() || DEFAULT_HL,
    google_domain: env.SEARCH_GOOGLE_DOMAIN?.trim() || DEFAULT_GOOGLE_DOMAIN,
  };
}

const QUOTA_PATTERN =
  /run out of searches|out of searches|search(es)? quota|exceeded your (monthly )?(search|plan)/i;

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
 * Sends one search and returns the answer unread. **Spends quota.**
 *
 * Throws {@link SerpApiConfigError} when the API key is missing — deliberately
 * before any request is made.
 */
export async function askSerpApi(
  question: Record<string, string>,
  { env = process.env, fetch: doFetch = globalThis.fetch }: SearchDeps = {},
): Promise<unknown> {
  const apiKey = env.SERPAPI_KEY?.trim();
  if (!apiKey) throw new SerpApiConfigError("SERPAPI_KEY");
  const params = new URLSearchParams({ ...question, api_key: apiKey });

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

  try {
    return JSON.parse(bodyText) as unknown;
  } catch {
    throw new SerpApiValidationError(
      "Die Antwort von SerpApi ist kein lesbares JSON.",
    );
  }
}

// ---------------------------------------------------------------------------
// Reading an answer
// ---------------------------------------------------------------------------

/**
 * What every answer states about itself.
 *
 * Loose objects throughout: unknown extra fields are fine and expected,
 * missing expected fields are not.
 */
const envelopeSchema = z.looseObject({
  /** Also set by a search that succeeded and simply found nothing. */
  error: z.string().nullish(),
  search_metadata: z.looseObject({ status: z.string().nullish() }).nullish(),
  search_information: z
    .looseObject({ total_results: z.number().nullish() })
    .nullish(),
});

function readAs<T>(schema: z.ZodType<T>, value: unknown, at?: string): T {
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;

  const paths = parsed.error.issues.map(({ path }) =>
    (at === undefined ? path : [at, ...path]).join("."),
  );
  throw new SerpApiValidationError(
    `Die Antwort von SerpApi hat nicht die erwartete Form. ` +
      `Betroffen: ${[...new Set(paths)].slice(0, 3).join(", ") || "die ganze Antwort"}.`,
  );
}

/**
 * Takes the part of an answer that holds what was searched for.
 *
 * Distinguishes three cases the provider presents similarly:
 *  - a search that succeeded and found nothing      -> null
 *  - a search that failed                           -> error with its reason
 *  - an answer with neither results nor a statement -> validation error
 *
 * The last is what an upstream field rename looks like, and silently passing
 * it on as "nothing" is the failure mode this whole module exists to avoid.
 */
export function readAnswer<T>(
  answer: unknown,
  field: string,
  schema: z.ZodType<T>,
): T | null {
  const envelope = readAs(envelopeSchema, answer);
  const { error } = envelope;

  if (error && QUOTA_PATTERN.test(error)) {
    throw new SerpApiQuotaExhaustedError(error);
  }

  // "Google hasn't returned any results for this query." arrives in `error`
  // too, but under a status that says the search itself went well.
  const foundNothing =
    envelope.search_information?.total_results === 0 ||
    (error != null && envelope.search_metadata?.status === "Success");

  if (error && !foundNothing) {
    throw new SerpApiValidationError(`SerpApi meldet: ${error}`);
  }

  const results = envelope[field];
  if (results != null) return readAs(schema, results, field);
  if (foundNothing) return null;

  throw new SerpApiValidationError(
    `Die Antwort von SerpApi enthält weder \`${field}\` noch einen Hinweis, ` +
      "dass nichts gefunden wurde. Vermutlich hat der Anbieter das Feld " +
      "umbenannt — siehe docs/findings/serpapi-response.md.",
  );
}

// ---------------------------------------------------------------------------
// Google Shopping
// ---------------------------------------------------------------------------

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
  rating: z.number().nullish(),
  reviews: z.number().nullish(),
  immersive_product_page_token: z.string().nullish(),
});

/**
 * What is asked. No result count: this engine returns one page of about forty
 * offers and ignores `num`.
 */
export function shoppingQuestion(
  query: string,
  env: SearchEnv = process.env,
): Record<string, string> {
  return { engine: "google_shopping", q: query, ...regionOf(env) };
}

const CURRENCY_BY_SIGN: Record<string, string> = {
  "€": "EUR",
  $: "USD",
  "£": "GBP",
};

/** Signs first: "UVP 498,00 €" holds three capitals that are no currency. */
export function readCurrency(price: string): string | null {
  const sign = /[€$£]/.exec(price)?.[0];
  if (sign !== undefined) return CURRENCY_BY_SIGN[sign] ?? null;
  return /\b[A-Z]{3}\b/.exec(price)?.[0] ?? null;
}

function toOffer(result: z.infer<typeof shoppingResultSchema>): RawOffer {
  const shown = result.extracted_price ?? null;
  const foreign = result.alternative_price;

  return anOffer({
    origin: "shopping",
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
    rating: result.rating ?? null,
    reviews: result.reviews ?? null,
    pageToken: result.immersive_product_page_token ?? null,
  });
}

/** Every offer in an answer from Google Shopping. */
export function mapEnvelopeToOffers(answer: unknown): RawOffer[] {
  const results = readAnswer(
    answer,
    "shopping_results",
    z.array(shoppingResultSchema),
  );
  return (results ?? []).map(toOffer);
}

/** Searches Google Shopping. **Spends quota.** */
export async function searchGoogleShopping(
  query: string,
  deps: SearchDeps = {},
): Promise<RawOffer[]> {
  return mapEnvelopeToOffers(
    await askSerpApi(shoppingQuestion(query, deps.env), deps),
  );
}
