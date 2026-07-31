"use server";

import { redirect } from "next/navigation";

import { markOnboardingComplete } from "@/lib/onboarding-state";

export async function skipOnboardingAction(): Promise<never> {
  await markOnboardingComplete();
  redirect("/");
}
