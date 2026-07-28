import { PageBody, PageHeader } from "@/components/shell/PageHeader";
import { Skeleton } from "@/components/ui/primitives";

/** Streaming fallback. Mirrors the eventual layout so nothing jumps. */
export default function DashboardLoading() {
  return (
    <>
      <PageHeader title="Dashboard" />
      <PageBody>
        <div className="mb-6 grid grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((index) => (
            <Skeleton key={index} className="h-[104px]" />
          ))}
        </div>
        <Skeleton className="mb-6 h-[200px]" />
        <div className="grid grid-cols-2 gap-5">
          <Skeleton className="h-[240px]" />
          <Skeleton className="h-[240px]" />
        </div>
      </PageBody>
    </>
  );
}
