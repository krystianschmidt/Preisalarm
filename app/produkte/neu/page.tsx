import type { Metadata } from "next";
import Link from "next/link";

import { DefinitionChat } from "@/components/definition/DefinitionChat";
import { PageBody, PageHeader } from "@/components/shell/PageHeader";
import { SpecForm } from "@/components/spec/SpecForm";
import { InlineError } from "@/components/ui/primitives";
import { getDb } from "@/db/index";
import { hasApiKey } from "@/lib/llm/client";
import { EMPTY_SPEC_FORM } from "@/lib/spec-form";
import {
  OPEN_FIELDS,
  resolveDefinitionStart,
  STARTING_SUGGESTIONS,
} from "@/lib/view/definition";
import { captureLoad } from "@/lib/view/load";
import { loadFormFacts } from "@/lib/view/spec-form";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Neues Produkt" };

const WAYS = [
  { label: "Beschreiben", href: "/produkte/neu", form: false },
  {
    label: "Selbst ausfüllen",
    href: "/produkte/neu?weg=formular",
    form: true,
  },
];

export default async function NeuesProduktPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { start, weg } = await searchParams;
  // Read on the server. Whether a key exists is the only thing about it that
  // ever reaches the browser.
  const canChat = hasApiKey();
  const byForm = !canChat || weg === "formular";
  const facts = captureLoad(() => loadFormFacts(getDb()));

  return (
    <>
      <PageHeader title="Neues Produkt" />
      <PageBody>
        {canChat ? (
          <nav aria-label="Weg" className="mb-4 flex gap-1.5">
            {WAYS.map(({ label, href, form }) => (
              <Link
                key={href}
                href={href}
                aria-current={form === byForm ? "page" : undefined}
                className={`inline-flex min-h-10 items-center rounded-[var(--radius-pill)] border px-3.5 text-[13px] font-semibold md:min-h-8 ${
                  form === byForm
                    ? "border-accent-tint-border bg-accent-tint text-accent"
                    : "border-line bg-card text-ink-soft hover:bg-line-softer"
                }`}
              >
                {label}
              </Link>
            ))}
          </nav>
        ) : null}

        {facts.kind === "error" ? (
          <InlineError message={facts.message} />
        ) : byForm ? (
          <SpecForm
            initial={EMPTY_SPEC_FORM}
            productId={null}
            facts={facts.data}
          />
        ) : (
          <DefinitionChat
            suggestions={STARTING_SUGGESTIONS}
            openFields={OPEN_FIELDS}
            facts={facts.data}
            initialDraft={resolveDefinitionStart(start).initialDraft}
          />
        )}
      </PageBody>
    </>
  );
}
