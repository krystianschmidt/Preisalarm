import type { Metadata } from "next";

import { OnboardingStepper } from "@/components/onboarding/OnboardingStepper";
import { PageBody, PageHeader } from "@/components/shell/PageHeader";
import { buildOnboardingView } from "@/lib/view/onboarding";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Willkommen" };

export default function WillkommenPage() {
  // Only the safe projection reaches the client stepper. The environment
  // values remain on the server and are never passed as props.
  const view = buildOnboardingView();

  return (
    <>
      <PageHeader title="Willkommen" subtitle="Einrichtung in drei Schritten" />
      <PageBody>
        <OnboardingStepper view={view} />
      </PageBody>
    </>
  );
}
