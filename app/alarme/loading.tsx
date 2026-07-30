import { PageBody, PageHeader } from "@/components/shell/PageHeader";
import { Skeleton } from "@/components/ui/primitives";

export default function AlarmeLoading() {
  return (
    <>
      <PageHeader title="Alarme" />
      <PageBody>
        <Skeleton className="mb-2.5 h-5 w-24" />
        <Skeleton className="h-[186px]" />
      </PageBody>
    </>
  );
}
