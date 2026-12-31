import { describe, expect, it } from "vitest";

import { fetchSearchQuota } from "../../src/lib/search/account";
import { SerpApiConfigError, SerpApiError } from "../../src/lib/search/serpapi";

const KEY = "geheim-7f3k9x2q";
const env = { SERPAPI_KEY: ` ${KEY} ` };

/** The shape of a real answer from 31 December 2026, with invented values. */
const ACCOUNT = {
  account_email: "jemand@example.org",
  api_key: KEY,
  plan_name: "Free Plan",
  searches_per_month: 250,
  plan_searches_left: 243,
  extra_credits: 0,
  total_searches_left: 243,
  this_month_usage: 7,
  account_rate_limit_per_hour: 250,
  plan_renewal_date: "2027-01-09",
};

const answering =
  (body: unknown, status = 200) =>
  async () =>
    new Response(typeof body === "string" ? body : JSON.stringify(body), {
      status,
    });

async function failure(run: Promise<unknown>): Promise<Error> {
  try {
    await run;
  } catch (error) {
    return error as Error;
  }
  throw new Error("Kein Fehler");
}

describe("asking the provider what is left", () => {
  it("takes the numbers and the day, and nothing else", async () => {
    const quota = await fetchSearchQuota({ env, fetch: answering(ACCOUNT) });

    // The answer carries the key and an e-mail address. Neither may get as far
    // as the database.
    expect(quota).toEqual({
      searchesLeft: 243,
      searchesPerMonth: 250,
      renewsOn: "2027-01-09",
    });
  });

  it("does without the day when there is none it can read", async () => {
    for (const plan_renewal_date of [undefined, null, "bald"]) {
      const quota = await fetchSearchQuota({
        env,
        fetch: answering({ ...ACCOUNT, plan_renewal_date }),
      });
      expect(quota.renewsOn).toBeNull();
    }
  });

  it("asks nobody without a key", async () => {
    const error = await failure(
      fetchSearchQuota({
        env: {},
        fetch: () => {
          throw new Error("gefragt");
        },
      }),
    );
    expect(error).toBeInstanceOf(SerpApiConfigError);
  });

  it.each([
    ["a refusal", answering({ error: `Invalid API key: ${KEY}` }, 401)],
    ["another shape", answering({ api_key: KEY, account_email: "x@y.z" })],
    ["no JSON", answering("<html>")],
    [
      "no connection",
      async () => {
        throw new Error(`fetch failed for ?api_key=${KEY}`);
      },
    ],
  ])("fails without quoting the account for %s", async (_name, fetch) => {
    const error = await failure(fetchSearchQuota({ env, fetch }));

    expect(error).toBeInstanceOf(SerpApiError);
    expect(error.message).not.toContain(KEY);
    expect(error.message).not.toContain("x@y.z");
  });
});
