import { PageBody, PageHeader } from "@/components/shell/PageHeader";
import { Skeleton } from "@/components/ui/primitives";

export default function LaeufeLoading() {
  return (
    <>
      <PageHeader title="Suchläufe" />
      <PageBody>
        <div className="space-y-6">
          <div>
            <Skeleton className="mb-2.5 h-5 w-44" />
            <Skeleton className="h-[120px]" />
          </div>
          <div>
            <Skeleton className="mb-2.5 h-5 w-20" />
            <div className="space-y-2.5">
              {[0, 1, 2].map((index) => (
                <Skeleton key={index} className="h-[92px]" />
              ))}
            </div>
          </div>
        </div>
      </PageBody>
    </>
  );
}
