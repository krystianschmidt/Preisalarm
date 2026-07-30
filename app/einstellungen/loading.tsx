import { PageBody, PageHeader } from "@/components/shell/PageHeader";
import { Skeleton } from "@/components/ui/primitives";

export default function EinstellungenLoading() {
  return (
    <>
      <PageHeader title="Einstellungen" />
      <PageBody>
        <div className="space-y-6">
          <div>
            <Skeleton className="mb-2.5 h-5 w-32" />
            <Skeleton className="h-[190px]" />
          </div>
          <div>
            <Skeleton className="mb-2.5 h-5 w-24" />
            <Skeleton className="h-[150px]" />
          </div>
        </div>
      </PageBody>
    </>
  );
}
