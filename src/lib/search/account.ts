/**
 * How many searches are left, asked of the provider itself.
 *
 * The question is free and counts as no search. The answer holds more than
 * numbers — the key in plain text and the account's e-mail address — so what
 * leaves this module is picked by name, and nothing else is kept.
 */
import { z } from "zod";

import { describeTransportError } from "@/lib/http";
import { redact } from "@/lib/redact";

import {
  SerpApiConfigError,
  SerpApiResponseError,
  SerpApiTransportError,
  SerpApiValidationError,
  type SearchDeps,
} from "./serpapi";

const ACCOUNT_URL = "https://serpapi.com/account.json";
const TIMEOUT_MS = 15_000;

export interface SearchQuota {
  searchesLeft: number;
  searchesPerMonth: number;
  /** The calendar day the allowance starts anew, `2027-01-09`. */
  renewsOn: string | null;
}

const accountSchema = z.object({
  total_searches_left: z.number().int().nonnegative(),
  searches_per_month: z.number().int().nonnegative(),
  plan_renewal_date: z.iso.date().nullish().catch(null),
});

export async function fetchSearchQuota(
  deps: SearchDeps = {},
): Promise<SearchQuota> {
  const env = deps.env ?? process.env;
  const doFetch = deps.fetch ?? globalThis.fetch;

  const apiKey = env["SERPAPI_KEY"]?.trim();
  if (!apiKey) throw new SerpApiConfigError("SERPAPI_KEY");

  const params = new URLSearchParams({ api_key: apiKey });

  let response: Response;
  let body: unknown;
  try {
    response = await doFetch(`${ACCOUNT_URL}?${params.toString()}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    body = await response.json().catch(() => null);
  } catch (error) {
    const detail = redact(describeTransportError(error), apiKey);
    throw new SerpApiTransportError(`SerpApi nicht erreichbar: ${detail}`);
  }

  // Without the body: whatever went wrong, it may quote the account.
  if (!response.ok) throw new SerpApiResponseError(response.status, "");

  const account = accountSchema.safeParse(body);
  if (!account.success) {
    throw new SerpApiValidationError(
      "Die Auskunft von SerpApi über das Kontingent hat nicht die erwartete Form.",
    );
  }

  return {
    searchesLeft: account.data.total_searches_left,
    searchesPerMonth: account.data.searches_per_month,
    renewsOn: account.data.plan_renewal_date ?? null,
  };
}
