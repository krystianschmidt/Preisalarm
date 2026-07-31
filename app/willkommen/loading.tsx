import { PageBody, PageHeader } from "@/components/shell/PageHeader";

export default function WillkommenLoading() {
  return (
    <>
      <PageHeader title="Willkommen" subtitle="Einrichtung in drei Schritten" />
      <PageBody>
        <div className="mx-auto mt-2 w-full max-w-[580px] animate-pulse">
          <div className="mb-6 flex gap-2">
            <div className="h-[5px] flex-1 rounded-full bg-line" />
            <div className="h-[5px] flex-1 rounded-full bg-line" />
            <div className="h-[5px] flex-1 rounded-full bg-line" />
          </div>
          <div className="rounded-[18px] border border-line-soft bg-card p-9 shadow-[var(--shadow-card)]">
            <div className="h-3 w-24 rounded bg-line" />
            <div className="mt-3 h-7 w-72 rounded bg-line" />
            <div className="mt-4 h-4 w-full rounded bg-line-soft" />
            <div className="mt-2 h-4 w-4/5 rounded bg-line-soft" />
            <div className="mt-7 space-y-4">
              {[1, 2, 3].map((item) => (
                <div key={item} className="flex gap-3">
                  <div className="h-[30px] w-[30px] rounded bg-line" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3 w-40 rounded bg-line" />
                    <div className="h-3 w-full rounded bg-line-soft" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </PageBody>
    </>
  );
}
