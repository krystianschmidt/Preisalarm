import "server-only";

import { cookies } from "next/headers";

const COOKIE_NAME = "preisalarm_onboarding";
const COMPLETE = "done";
const TEN_YEARS = 60 * 60 * 24 * 365 * 10;

export async function hasCompletedOnboarding(): Promise<boolean> {
  return (await cookies()).get(COOKIE_NAME)?.value === COMPLETE;
}

export async function markOnboardingComplete(): Promise<void> {
  (await cookies()).set(COOKIE_NAME, COMPLETE, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: TEN_YEARS,
  });
}
