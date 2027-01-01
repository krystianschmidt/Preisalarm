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
  formHref: string;
}

const FEATURES: OnboardingFeature[] = [
  {
    icon: "◎",
    title: "Produktarten statt nur Artikelnummern",
    description:
      "Sag, worauf es ankommt, etwa Winterreifen in deiner Größe. Die App findet passende Modelle und wägt Preis und Qualität ab.",
  },
  {
    icon: "✦",
    title: "Neu und gebraucht",
    description:
      "Gesucht wird bei Google Shopping und auf Wunsch bei eBay und Kleinanzeigen.",
  },
  {
    icon: "✓",
    title: "Nachfragen statt raten",
    description:
      "Was nicht sicher passt, wird gefragt. Was aussortiert wurde, siehst du mit Grund.",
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
    formHref: "/produkte/neu?weg=formular",
  };
}
