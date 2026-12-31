import type { Metadata } from "next";

import { PageBody, PageHeader } from "@/components/shell/PageHeader";
import { EmptyState } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Seite nicht gefunden" };

export default function NotFound() {
  return (
    <>
      <PageHeader title="Seite nicht gefunden" />
      <PageBody>
        <EmptyState
          title="Diese Seite gibt es nicht"
          body="Der Link ist veraltet oder die Adresse enthält einen Tippfehler."
          action={{ label: "Zur Übersicht", href: "/" }}
        />
      </PageBody>
    </>
  );
}
