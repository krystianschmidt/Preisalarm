import { PageBody, PageHeader } from "@/components/shell/PageHeader";
import { Skeleton } from "@/components/ui/primitives";

export default function DetailLoading() {
  return (
    <>
      <PageHeader title="Produkt" />
      <PageBody>
        <Skeleton className="mb-5 h-[132px]" />
        <Skeleton className="mb-5 h-[320px]" />
        <div className="grid grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] gap-5">
          <Skeleton className="h-[220px]" />
          <Skeleton className="h-[220px]" />
        </div>
      </PageBody>
    </>
  );
}
