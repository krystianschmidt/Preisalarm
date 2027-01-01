import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { storeQuota } from "../../src/db/quota";
import { writeSetting } from "../../src/db/settings";
import {
  readProblem,
  storeProblem,
  writeWorkerReport,
} from "../../src/db/worker-status";
import type { RunSummary } from "../../src/lib/pipeline/run";
import { describeEmptyQuota, describeProblem } from "../../src/lib/problem";
import { mindProblem, problemOf } from "../../src/worker/problem";
import { createTempDatabase, type TempDatabase } from "../db/helpers";
import { makeRunSummary } from "../helpers/summary";

const ENV = { NTFY_TOPIC: "test", NTFY_SERVER: "https://ntfy.test" };
const report = {
  startedAt: new Date(2027, 0, 5, 6, 0),
  seenAt: new Date(2027, 0, 5, 6, 1),
  stoppedAt: null,
  nextRunAt: null,
  activity: null,
};

const working = makeRunSummary({ searchesUsed: 3 });
const unanswered = makeRunSummary({ searchesFailed: 3 });
const exhausted = makeRunSummary({ searchesFailed: 1, obstacle: "quota" });
const refused = makeRunSummary({ searchesFailed: 1, obstacle: "key" });

let ctx: TempDatabase;
let sent: { title: string; message: string; click?: string }[];
let reachable: boolean;

beforeEach(() => {
  ctx = createTempDatabase();
  writeWorkerReport(ctx.db, report);
  sent = [];
  reachable = true;
});
afterEach(() => ctx.cleanup());

const mind = (summary: RunSummary, trigger: "schedule" | "manual") =>
  mindProblem(ctx.db, summary, trigger, {
    env: ENV,
    fetch: (async (_url: string, init: RequestInit) => {
      if (!reachable) throw new Error("connect ECONNREFUSED");
      sent.push(JSON.parse(String(init.body)) as (typeof sent)[number]);
      return new Response("{}");
    }) as unknown as typeof fetch,
  });
const planned = (summary: RunSummary) => mind(summary, "schedule");

describe("what a run says about the searches", () => {
  it.each([
    ["works", working, null],
    [
      "works, although one went unanswered",
      { ...working, searchesFailed: 1 },
      null,
    ],
    ["is out of searches", exhausted, "quota"],
    ["ran out of them half way", { ...exhausted, searchesUsed: 2 }, "quota"],
    ["is refused", refused, "key"],
    ["gets no answer at all", unanswered, "no-answer"],
    // No product was due. That says nothing in either direction.
    ["was not asked", makeRunSummary(), undefined],
  ] as const)("%s", (_, summary, problem) => {
    expect(problemOf(summary)).toBe(problem);
  });
});

describe("the notice about it", () => {
  it("comes once per cause, not with every run", async () => {
    await planned(exhausted);
    await planned(exhausted);

    expect(sent.map(({ title }) => title)).toEqual([
      "Preiswächter: Keine Suchen mehr übrig",
    ]);
    expect(readProblem(ctx.db)).toMatchObject({ kind: "quota", told: true });
  });

  it("waits for the second run before it calls the provider silent", async () => {
    await planned(unanswered);
    expect(sent).toEqual([]);
    expect(readProblem(ctx.db)).toMatchObject({ told: false });

    await planned(unanswered);
    expect(sent).toHaveLength(1);
  });

  it("starts over once a search has worked", async () => {
    await planned(exhausted);
    await planned(working);
    expect(readProblem(ctx.db)).toBeNull();

    await planned(exhausted);
    expect(sent).toHaveLength(2);
  });

  it("is taken back by a search somebody asked for, but never raised by one", async () => {
    await mind(refused, "manual");
    expect(readProblem(ctx.db)).toBeNull();

    await planned(refused);
    await mind(working, "manual");
    expect(readProblem(ctx.db)).toBeNull();
    expect(sent).toHaveLength(1);
  });

  it("stands while nothing was due", async () => {
    await planned(exhausted);
    await planned(makeRunSummary());

    expect(readProblem(ctx.db)?.kind).toBe("quota");
  });

  it("is told at the next run when it did not get out", async () => {
    reachable = false;
    await expect(planned(exhausted)).rejects.toThrow("ntfy nicht erreichbar");
    const since = readProblem(ctx.db)?.since;
    expect(readProblem(ctx.db)).toMatchObject({ told: false });

    reachable = true;
    await planned(exhausted);
    expect(sent).toHaveLength(1);
    expect(readProblem(ctx.db)).toEqual({ kind: "quota", since, told: true });
  });

  it("names the day it goes on, and leads back to the app", async () => {
    storeQuota(ctx.db, {
      searchesLeft: 0,
      searchesPerMonth: 250,
      renewsOn: "2099-02-09",
    });
    writeSetting(ctx.db, "appAddress", "https://preise.example");

    await planned(exhausted);

    expect(sent[0]).toMatchObject({ click: "https://preise.example" });
    expect(sent[0]?.message).toMatch(/Weiter geht es am 09\.02\./);
  });

  it("outlives a restart of the worker", async () => {
    await planned(exhausted);
    writeWorkerReport(ctx.db, { ...report, startedAt: new Date() });
    await planned(exhausted);

    expect(sent).toHaveLength(1);
  });
});

describe("a stored problem", () => {
  it("that can no longer be read counts as none", () => {
    ctx.sqlite.exec(
      `UPDATE worker_status SET problem_json = '{"kind":"storm"}'`,
    );

    expect(readProblem(ctx.db)).toBeNull();
  });

  it("is not there before the worker has ever reported", () => {
    ctx.sqlite.exec("DELETE FROM worker_status");
    storeProblem(ctx.db, {
      kind: "key",
      since: new Date().toISOString(),
      told: true,
    });

    expect(readProblem(ctx.db)).toBeNull();
  });
});

describe("the words for it", () => {
  const now = new Date(2027, 0, 5, 9, 0);

  it("say when the searches come back", () => {
    expect(describeEmptyQuota("2027-01-09", now)).toBe(
      "Die Suchen für diesen Monat sind aufgebraucht. Weiter geht es am 09.01.",
    );
    expect(describeEmptyQuota("2027-01-06", now)).toBe(
      "Die Suchen für diesen Monat sind aufgebraucht. Weiter geht es morgen.",
    );
  });

  it("promise no day that is over or was never named", () => {
    const bare = "Die Suchen für diesen Monat sind aufgebraucht.";

    expect(describeEmptyQuota("2027-01-04", now)).toBe(bare);
    expect(describeEmptyQuota(null, now)).toBe(bare);
  });

  it("carry no value of a credential, only its name", () => {
    expect(describeProblem("key", null, now).text).toContain("SERPAPI_KEY");
  });
});
