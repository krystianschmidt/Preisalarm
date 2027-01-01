import { describe, expect, it, vi } from "vitest";

import { createGuardedProduct } from "../../src/lib/product-create";
import {
  ONBOARDING_START_TOKEN,
  resolveDefinitionStart,
  STARTING_SUGGESTIONS,
} from "../../src/lib/view/definition";
import {
  buildOnboardingView,
  shouldShowOnboarding,
} from "../../src/lib/view/onboarding";
import { buildCredentialStatuses } from "../../src/lib/view/settings";

const SENTINELS = {
  SERPAPI_KEY: "serp-7f3k9x2q-abcdef",
  NTFY_TOPIC: "preisalarm-7f3k9x2q",
  ANTHROPIC_API_KEY: "sk-ant-api03-Zq8vN",
};

const VALID_SPEC = {
  type: "concrete",
  title: "Sony WH-1000XM5",
  category: "Kopfhörer",
  searchQueries: ["Sony WH-1000XM5"],
};

describe("the shared credential projection", () => {
  it("contains only safe fields and no value-derived material", () => {
    const statuses = buildCredentialStatuses(SENTINELS);
    const serialized = JSON.stringify(statuses);

    expect(Object.keys(statuses[0] ?? {}).sort()).toEqual(
      [
        "configured",
        "consequence",
        "label",
        "maintainedIn",
        "optional",
        "variable",
      ].sort(),
    );

    for (const value of Object.values(SENTINELS)) {
      expect(serialized).not.toContain(value);
      expect(serialized).not.toContain(value.slice(-4));
      expect(serialized).not.toContain(String(value.length));
    }
  });

  it("gives Settings and onboarding the same whitespace judgement", () => {
    const env = { ANTHROPIC_API_KEY: "   " };
    const shared = buildCredentialStatuses(env);
    const onboarding = buildOnboardingView(env);

    expect(onboarding.credentials).toEqual(shared);
    expect(onboarding.modelAvailable).toBe(false);
  });
});

describe("the first-run decision", () => {
  it.each([
    ["empty", false, true],
    ["empty", true, false],
    ["populated", false, false],
    ["populated", true, false],
    ["unreadable", false, false],
    ["unreadable", true, false],
  ] as const)(
    "%s with completed=%s yields %s",
    (productState, completed, expected) => {
      expect(shouldShowOnboarding({ productState, completed })).toBe(expected);
    },
  );
});

describe("the zero-cost definition handoff", () => {
  it("maps only the allowlisted token to an editable, unsent draft", () => {
    expect(resolveDefinitionStart(ONBOARDING_START_TOKEN)).toEqual({
      initialDraft: STARTING_SUGGESTIONS[0],
      submitsAutomatically: false,
    });
    expect(resolveDefinitionStart("arbitrary prompt")).toEqual({
      initialDraft: "",
      submitsAutomatically: false,
    });
    expect(resolveDefinitionStart([ONBOARDING_START_TOKEN])).toEqual({
      initialDraft: "",
      submitsAutomatically: false,
    });
  });
});

describe("the completion boundary", () => {
  it("marks completion only after a successful product write", async () => {
    const mark = vi.fn(async () => undefined);
    const result = await createGuardedProduct(VALID_SPEC, {
      create: () => ({ ok: true, productId: 7 }),
      markOnboardingComplete: mark,
    });

    expect(result).toEqual({ ok: true, productId: 7 });
    expect(mark).toHaveBeenCalledOnce();
  });

  it("does not mark a validation failure", async () => {
    const mark = vi.fn(async () => undefined);
    const create = vi.fn(() => ({ ok: true as const, productId: 7 }));

    const result = await createGuardedProduct(
      { title: "kaputt" },
      {
        create,
        markOnboardingComplete: mark,
      },
    );

    expect(result.ok).toBe(false);
    expect(create).not.toHaveBeenCalled();
    expect(mark).not.toHaveBeenCalled();
  });

  it("does not mark a failed write", async () => {
    const mark = vi.fn(async () => undefined);
    const refusal = {
      ok: false as const,
      message: "write failed",
      fieldPaths: [],
    };
    const result = await createGuardedProduct(VALID_SPEC, {
      create: () => refusal,
      markOnboardingComplete: mark,
    });

    expect(result).toEqual(refusal);
    expect(mark).not.toHaveBeenCalled();
  });
});
