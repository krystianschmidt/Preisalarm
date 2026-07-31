import { beforeEach, describe, expect, it, vi } from "vitest";

const cookieMocks = vi.hoisted(() => {
  let values = new Map<string, string>();

  const get = vi.fn((name: string) => {
    const value = values.get(name);
    return value === undefined ? undefined : { name, value };
  });
  const set = vi.fn(
    (name: string, value: string, _options: Record<string, unknown>) => {
      values.set(name, value);
    },
  );
  const cookies = vi.fn(async () => ({ get, set }));

  return {
    cookies,
    get,
    set,
    reset() {
      values = new Map<string, string>();
      cookies.mockClear();
      get.mockClear();
      set.mockClear();
    },
    store(name: string, value: string) {
      values.set(name, value);
    },
  };
});

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: cookieMocks.cookies }));

import {
  hasCompletedOnboarding,
  markOnboardingComplete,
} from "../../src/lib/onboarding-state";

const COOKIE_NAME = "preisalarm_onboarding";
const TEN_YEARS_IN_SECONDS = 60 * 60 * 24 * 365 * 10;

describe("the server-owned onboarding marker", () => {
  beforeEach(() => {
    cookieMocks.reset();
  });

  it("does not treat an absent marker as completion", async () => {
    await expect(hasCompletedOnboarding()).resolves.toBe(false);

    expect(cookieMocks.cookies).toHaveBeenCalledOnce();
    expect(cookieMocks.get).toHaveBeenCalledWith(COOKIE_NAME);
  });

  it.each(["", "complete", "DONE", " done ", "malformed=value"])(
    "does not accept the unrelated value %j",
    async (value) => {
      cookieMocks.store(COOKIE_NAME, value);

      await expect(hasCompletedOnboarding()).resolves.toBe(false);
    },
  );

  it("accepts exactly the owned completion value", async () => {
    cookieMocks.store(COOKIE_NAME, "done");

    await expect(hasCompletedOnboarding()).resolves.toBe(true);
  });

  it("writes a long-lived marker for the whole server-rendered application", async () => {
    await markOnboardingComplete();

    expect(cookieMocks.cookies).toHaveBeenCalledOnce();
    expect(cookieMocks.set).toHaveBeenCalledWith(COOKIE_NAME, "done", {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: TEN_YEARS_IN_SECONDS,
    });
  });
});
