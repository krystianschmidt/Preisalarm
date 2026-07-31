import type { ConfigEnv } from "@/lib/config";

import { buildCredentialStatuses, type CredentialStatus } from "./settings";
import { ONBOARDING_START_TOKEN } from "./definition";

export type ProductReadState = "empty" | "populated" | "unreadable";

export function shouldShowOnboarding(args: {
  productState: ProductReadState;
  completed: boolean;
}): boolean {
  return args.productState === "empty" && !args.completed;
}

export interface OnboardingFeature {
  icon: string;
  title: string;
  description: string;
}

export interface OnboardingView {
  credentials: CredentialStatus[];
  modelAvailable: boolean;
  features: OnboardingFeature[];
  exampleHref: string;
}

const FEATURES: OnboardingFeature[] = [
  {
    icon: "◎",
    title: "Kategorien statt nur Artikelnummern",
    description:
      "Beobachte eine Spezifikation wie Winterreifen in deiner Größe — nicht nur ein festes Modell.",
  },
  {
    icon: "✦",
    title: "Definition im Dialog",
    description:
      "Der Dialog fragt nach, bis aus dem Wunsch eine vollständige Spezifikation geworden ist.",
  },
  {
    icon: "✓",
    title: "Prüfen statt raten",
    description:
      "Unsichere Angebote landen in der Review-Warteschlange und werden nie still entschieden.",
  },
];

export function buildOnboardingView(
  env: ConfigEnv = process.env,
): OnboardingView {
  const credentials = buildCredentialStatuses(env);

  return {
    credentials,
    modelAvailable:
      credentials.find(
        (credential) => credential.variable === "ANTHROPIC_API_KEY",
      )?.configured ?? false,
    features: FEATURES,
    exampleHref: `/produkte/neu?start=${ONBOARDING_START_TOKEN}`,
  };
}
