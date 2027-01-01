import type { Metadata } from "next";

import { PageBody, PageHeader } from "@/components/shell/PageHeader";
import { SpecForm } from "@/components/spec/SpecForm";
import { EmptyState, InlineError } from "@/components/ui/primitives";
import { getDb } from "@/db/index";
import { coerceId } from "@/lib/actions";
import { captureLoad } from "@/lib/view/load";
import { loadSpecEdit } from "@/lib/view/spec-form";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Produkt bearbeiten" };

export default async function ProduktBearbeitenPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const productId = coerceId((await params).id);
  const result = captureLoad(() =>
    productId === null ? null : loadSpecEdit(getDb(), productId),
  );

  if (result.kind === "error") {
    return (
      <>
        <PageHeader title="Produkt bearbeiten" />
        <PageBody>
          <InlineError message={result.message} />
        </PageBody>
      </>
    );
  }
  if (result.data === null) {
    return (
      <>
        <PageHeader title="Produkt nicht gefunden" />
        <PageBody>
          <EmptyState
            title="Dieses Produkt gibt es nicht"
            body="Möglicherweise wurde es gelöscht oder der Link ist veraltet."
            action={{ label: "Zur Produktliste", href: "/produkte" }}
          />
        </PageBody>
      </>
    );
  }

  const { productId: id, title, initial, facts } = result.data;
  return (
    <>
      <PageHeader title={title} subtitle="Bearbeiten" />
      <PageBody>
        <SpecForm initial={initial} productId={id} facts={facts} />
      </PageBody>
    </>
  );
}
