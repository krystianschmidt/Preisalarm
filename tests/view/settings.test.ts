import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { recordUsage } from "../../src/db/assistant-usage";
import { storeQuota } from "../../src/db/quota";
import { products } from "../../src/db/schema";
import { seed } from "../../src/db/seed";
import { writeSetting } from "../../src/db/settings";
import { loadSettings } from "../../src/lib/view/settings";
import { createTempDatabase, type TempDatabase } from "../db/helpers";
import { normalizeSpaces } from "../helpers/text";

/** Real-looking values, so a leak would be findable in the output. */
const SECRETS = {
  SERPAPI_KEY: "serp-7f3k9x2q-abcdef",
  NTFY_TOPIC: "preisalarm-7f3k9x2q",
  ANTHROPIC_API_KEY: "sk-ant-api03-Zq8vN",
};

let ctx: TempDatabase;

beforeEach(() => {
  ctx = createTempDatabase();
});
afterEach(() => {
  ctx.cleanup();
});

describe("no credential value reaches the view model", () => {
  it("contains none of the configured values, whole or in part", () => {
    const view = loadSettings(ctx.db, SECRETS);
    const serialized = JSON.stringify(view);

    for (const value of Object.values(SECRETS)) {
      expect(serialized).not.toContain(value);
      // Not even a tail: on a self-chosen topic four characters narrow a
      // guess, and the topic is ntfy's only access control.
      expect(serialized).not.toContain(value.slice(-4));
    }
  });

  it("contains no length or fingerprint of a value", () => {
    const view = loadSettings(ctx.db, SECRETS);
    const serialized = JSON.stringify(view);

    for (const value of Object.values(SECRETS)) {
      expect(serialized).not.toContain(String(value.length));
    }
  });

  it("names the variable, which is a name and not a value", () => {
    const view = loadSettings(ctx.db, SECRETS);

    expect(view.credentials.map((c) => c.variable)).toContain("NTFY_TOPIC");
  });
});

describe("configuration status", () => {
  it("reports every credential as configured when all are set", () => {
    const view = loadSettings(ctx.db, SECRETS);

    expect(view.credentials).toHaveLength(3);
    expect(view.credentials.every((c) => c.configured)).toBe(true);
  });

  it("reports a missing credential with what stops working", () => {
    const view = loadSettings(ctx.db, {});

    for (const credential of view.credentials) {
      expect(credential.configured).toBe(false);
      // A bare field name would leave the reader to know which capability
      // depends on which value.
      expect(credential.consequence.length).toBeGreaterThan(20);
    }
  });

  it("treats a whitespace-only value as missing", () => {
    const view = loadSettings(ctx.db, { SERPAPI_KEY: "   " });

    expect(view.credentials[0]?.configured).toBe(false);
  });

  it("says where each value is maintained, since the screen does not change it", () => {
    const view = loadSettings(ctx.db, SECRETS);

    for (const credential of view.credentials) {
      expect(credential.maintainedIn).toContain(".env");
    }
  });
});

describe("messages", () => {
  it("come at any hour and without a way back until that is set", () => {
    expect(loadSettings(ctx.db, SECRETS)).toMatchObject({
      quietHours: null,
      appAddress: null,
    });

    writeSetting(ctx.db, "quietHours", { from: "22:00", to: "07:00" });
    writeSetting(ctx.db, "appAddress", "https://preise.example");

    expect(loadSettings(ctx.db, SECRETS)).toMatchObject({
      quietHours: { from: "22:00", to: "07:00" },
      appAddress: "https://preise.example",
    });
  });
});

describe("the assistant", () => {
  const assistant = (env: Record<string, string> = SECRETS) =>
    loadSettings(ctx.db, env).assistant;

  it("is off and has cost nothing until somebody wants it", () => {
    expect(assistant()).toEqual({
      state: "off",
      setting: { enabled: false, level: "thrifty", monthlyLimit: 2 },
      spent: "0 $",
      spentOn: [],
      unpriced: [],
    });
  });

  it("says what is missing where it was switched on in vain", () => {
    writeSetting(ctx.db, "assistant", {
      enabled: true,
      level: "thrifty",
      monthlyLimit: 2,
    });

    expect(assistant().state).toBe("ready");
    expect(assistant({}).state).toBe("no-key");
  });

  it("says what it has cost this month, and for what", () => {
    const spend = (purpose: "chat" | "offers", inputTokens: number) =>
      recordUsage(ctx.db, purpose, {
        model: "claude-haiku-5-5",
        inputTokens,
        outputTokens: 0,
      });
    spend("offers", 1_230_000);
    spend("chat", 20_000);

    const { spent, spentOn } = assistant();
    expect(normalizeSpaces(spent)).toBe("rund 0,13 $");
    expect(
      spentOn.map(({ label, amount }) => [label, normalizeSpaces(amount)]),
    ).toEqual([
      ["Produkte beschreiben", "unter 0,01 $"],
      ["Angebote lesen", "rund 0,12 $"],
    ]);
  });

  it("does not hide that a sum is incomplete", () => {
    recordUsage(ctx.db, "chat", {
      model: "claude-next",
      inputTokens: 1,
      outputTokens: 1,
    });

    expect(assistant()).toMatchObject({
      spent: "0 $",
      unpriced: ["claude-next"],
    });
  });

  it("is the one credential nothing depends on", () => {
    const optional = loadSettings(ctx.db, {}).credentials.filter(
      (credential) => credential.optional,
    );

    expect(optional.map(({ variable }) => variable)).toEqual([
      "ANTHROPIC_API_KEY",
    ]);
  });
});

describe("the schedule", () => {
  it("shows the environment's times with the zone they are meant in", () => {
    const { schedule } = loadSettings(ctx.db, {
      WORKER_SCHEDULE: "30 7,19 * * *",
      WORKER_TZ: "Asia/Tokyo",
    });

    expect(schedule.times).toEqual(["07:30", "19:30"]);
    expect(schedule.description).toBe(
      "täglich um 07:30 und 19:30 Uhr, Zeitzone Asia/Tokyo",
    );
  });

  it("shows what was set in the app rather than the environment", () => {
    writeSetting(ctx.db, "schedule", { times: ["08:15"] });

    const { schedule } = loadSettings(ctx.db, { WORKER_SCHEDULE: "0 6 * * *" });
    expect(schedule.times).toEqual(["08:15"]);
  });

  it("does not turn an expression it cannot read into times", () => {
    const { schedule } = loadSettings(ctx.db, { WORKER_SCHEDULE: "0 6 * * 1" });

    expect(schedule.times).toBeNull();
    expect(schedule.description).toContain("0 6 * * 1");
  });

  it("shows an unknown zone as configured, not as the default", () => {
    const { description } = loadSettings(ctx.db, {
      WORKER_TZ: "Europe/Berln",
    }).schedule;

    expect(description).toContain("Europe/Berln (unbekannte Zeitzone)");
  });

  it("adds up what the active products cost in a month", () => {
    seed(ctx.db);
    const before = loadSettings(ctx.db, {}).schedule.monthly;
    expect(before).toHaveLength(4);
    expect(before[1]).toBeGreaterThan(before[0]!);

    // Two searches a day instead of one, but not for a weekly product.
    ctx.db.update(products).set({ searchInterval: "weekly" }).run();
    const weekly = loadSettings(ctx.db, {}).schedule.monthly;
    expect(weekly[0]).toBeLessThan(before[0]!);
    expect(new Set(weekly).size).toBe(1);

    ctx.db.update(products).set({ status: "paused" }).run();
    expect(loadSettings(ctx.db, {}).schedule.monthly).toEqual([0, 0, 0, 0]);
  });
});

describe("plain settings", () => {
  it("shows the search region", () => {
    const view = loadSettings(ctx.db, { SEARCH_GL: "at" });
    const region = view.values.find((v) => v.label === "Suchregion");

    expect(region?.value).toContain("at");
    expect(region?.isDefault).toBe(false);
  });
});

it("has pages opened until somebody switches it off", () => {
  expect(loadSettings(ctx.db, {}).opensPages).toBe(true);
  writeSetting(ctx.db, "pages", { open: false });
  expect(loadSettings(ctx.db, {}).opensPages).toBe(false);
});

describe("the searches that are left", () => {
  const now = new Date(2026, 11, 31, 14, 32);

  it("claims nothing before the provider was asked", () => {
    // Not zero either: that would read as an empty allowance.
    expect(loadSettings(ctx.db, SECRETS).quota).toBeNull();
  });

  it("repeats what the provider said, and when", () => {
    storeQuota(
      ctx.db,
      { searchesLeft: 200, searchesPerMonth: 250, renewsOn: "2027-01-09" },
      now,
    );

    expect(loadSettings(ctx.db, SECRETS, now).quota).toEqual({
      left: 200,
      perMonth: 250,
      percentLeft: 80,
      renewsOn: "09.01.",
      checked: "heute 14:32",
    });
  });

  it("does not run over with searches bought on top", () => {
    storeQuota(ctx.db, {
      searchesLeft: 900,
      searchesPerMonth: 250,
      renewsOn: null,
    });

    expect(loadSettings(ctx.db, SECRETS).quota).toMatchObject({
      percentLeft: 100,
      renewsOn: null,
    });
  });
});
