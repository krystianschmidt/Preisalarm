import { PageBody, PageHeader } from "@/components/shell/PageHeader";
import { Skeleton } from "@/components/ui/primitives";

export default function ReviewLoading() {
  return (
    <>
      <PageHeader title="Review" />
      <PageBody>
        <div className="space-y-4">
          <Skeleton className="h-[240px]" />
          <Skeleton className="h-[240px]" />
        </div>
      </PageBody>
    </>
  );
}
