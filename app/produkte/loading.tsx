import { PageBody, PageHeader } from "@/components/shell/PageHeader";
import { Skeleton } from "@/components/ui/primitives";

export default function ProdukteLoading() {
  return (
    <>
      <PageHeader title="Produkte" />
      <PageBody>
        <Skeleton className="mb-4 h-9 w-full" />
        <div className="space-y-px">
          {[0, 1, 2, 3, 4].map((index) => (
            <Skeleton key={index} className="h-[58px]" />
          ))}
        </div>
      </PageBody>
    </>
  );
}
