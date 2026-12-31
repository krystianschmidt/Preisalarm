import type { Metadata } from "next";

import { DefinitionChat } from "@/components/definition/DefinitionChat";
import { PageBody, PageHeader } from "@/components/shell/PageHeader";
import { hasApiKey } from "@/lib/llm/client";
import {
  OPEN_FIELDS,
  resolveDefinitionStart,
  STARTING_SUGGESTIONS,
} from "@/lib/view/definition";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Neues Produkt" };

export default async function NeuesProduktPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Read on the server. Whether a key exists is the only thing about it that
  // ever reaches the browser.
  const available = hasApiKey();
  const { start } = await searchParams;
  const prepared = resolveDefinitionStart(start);

  return (
    <>
      <PageHeader
        title="Neues Produkt"
        subtitle="Im Dialog zur Spezifikation"
      />
      <PageBody>
        <DefinitionChat
          available={available}
          suggestions={STARTING_SUGGESTIONS}
          openFields={OPEN_FIELDS}
          initialDraft={prepared.initialDraft}
        />
      </PageBody>
    </>
  );
}
