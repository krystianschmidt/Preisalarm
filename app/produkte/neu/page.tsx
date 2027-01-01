import type { Metadata } from "next";
import Link from "next/link";

import { DefinitionChat } from "@/components/definition/DefinitionChat";
import { PageBody, PageHeader } from "@/components/shell/PageHeader";
import { SpecForm } from "@/components/spec/SpecForm";
import { InlineError } from "@/components/ui/primitives";
import { getDb } from "@/db/index";
import { coerceId } from "@/lib/actions";
import { hasApiKey } from "@/lib/llm/client";
import { EMPTY_SPEC_FORM } from "@/lib/spec-form";
import {
  OPEN_FIELDS,
  resolveDefinitionStart,
  STARTING_SUGGESTIONS,
} from "@/lib/view/definition";
import { captureLoad } from "@/lib/view/load";
import { loadFormFacts, loadSpecCopy } from "@/lib/view/spec-form";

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
  const { start, weg, vorlage } = await searchParams;
  // Read on the server. Whether a key exists is the only thing about it that
  // ever reaches the browser.
  const canChat = hasApiKey();
  const byForm = !canChat || weg === "formular";
  const model = coerceId(vorlage);
  const loaded = captureLoad(() => {
    const db = getDb();
    return {
      facts: loadFormFacts(db),
      // A product that is gone leaves an empty form, not an error.
      copy: model === null ? null : loadSpecCopy(db, model),
    };
  });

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

        {loaded.kind === "error" ? (
          <InlineError message={loaded.message} />
        ) : byForm ? (
          <SpecForm
            initial={loaded.data.copy ?? EMPTY_SPEC_FORM}
            productId={null}
            facts={loaded.data.facts}
          />
        ) : (
          <DefinitionChat
            suggestions={STARTING_SUGGESTIONS}
            openFields={OPEN_FIELDS}
            facts={loaded.data.facts}
            initialDraft={resolveDefinitionStart(start).initialDraft}
          />
        )}
      </PageBody>
    </>
  );
}
