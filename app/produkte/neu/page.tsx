import { DefinitionChat } from "@/components/definition/DefinitionChat";
import { PageBody, PageHeader } from "@/components/shell/PageHeader";
import { hasApiKey } from "@/lib/llm/client";
import { STARTING_SUGGESTIONS } from "@/lib/view/definition";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default function NeuesProduktPage() {
  // Read on the server. Whether a key exists is the only thing about it that
  // ever reaches the browser.
  const available = hasApiKey();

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
        />
      </PageBody>
    </>
  );
}
