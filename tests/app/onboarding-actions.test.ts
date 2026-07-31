import { beforeEach, describe, expect, it, vi } from "vitest";

const actionMocks = vi.hoisted(() => ({
  markOnboardingComplete: vi.fn<() => Promise<void>>(),
  redirect: vi.fn<(path: string) => never>(),
}));

vi.mock("@/lib/onboarding-state", () => ({
  markOnboardingComplete: actionMocks.markOnboardingComplete,
}));
vi.mock("next/navigation", () => ({ redirect: actionMocks.redirect }));

import { skipOnboardingAction } from "../../app/willkommen/actions";

function deferred(): {
  promise: Promise<void>;
  resolve: () => void;
} {
  let resolve!: () => void;
  const promise = new Promise<void>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

describe("skipping onboarding", () => {
  beforeEach(() => {
    actionMocks.markOnboardingComplete.mockReset();
    actionMocks.redirect.mockReset();
    actionMocks.redirect.mockImplementation(() => {
      throw new Error("NEXT_REDIRECT");
    });
  });

  it("persists completion before redirecting to the dashboard", async () => {
    const completion = deferred();
    actionMocks.markOnboardingComplete.mockReturnValueOnce(completion.promise);

    const action = skipOnboardingAction();
    const redirected = expect(action).rejects.toThrow("NEXT_REDIRECT");

    await Promise.resolve();

    expect(actionMocks.markOnboardingComplete).toHaveBeenCalledOnce();
    expect(actionMocks.redirect).not.toHaveBeenCalled();

    completion.resolve();
    await redirected;

    expect(actionMocks.redirect).toHaveBeenCalledOnce();
    expect(actionMocks.redirect).toHaveBeenCalledWith("/");
  });
});
