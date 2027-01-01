"use client";

import { buttonClass } from "@/components/ui/button";
import { useAction } from "@/components/ui/useAction";
import type { WriteResult } from "@/lib/refusal";
import type { RequestView } from "@/lib/view/search";

/**
 * Has the worker look something up. Says what it takes, like every button that
 * spends searches, and why there is none where nothing would come of it.
 */
export function RequestButton({
  request,
  label,
  cost,
  ask,
}: {
  request: RequestView;
  label: string;
  cost: string;
  ask: () => Promise<WriteResult>;
}) {
  const { pending, run } = useAction();

  if (request.unavailable !== null) {
    return (
      <p className="text-[12px] leading-snug text-bad-strong">
        {request.unavailable}
      </p>
    );
  }

  const busy = pending || request.state !== "idle";
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <button
        type="button"
        disabled={busy}
        onClick={() => run(ask, "Wird nachgesehen")}
        className={buttonClass("secondary")}
      >
        {request.state === "running"
          ? "Sieht nach …"
          : busy
            ? "Gleich geht es los …"
            : label}
      </button>
      <span className="text-[11.5px] text-ink-faint">{cost}</span>
      <RequestAnswer request={request} />
    </div>
  );
}

/** What the last request brought. Announced, because it arrives by itself. */
export function RequestAnswer({ request }: { request: RequestView }) {
  return (
    <p
      role="status"
      className={`w-full text-[12.5px] leading-snug empty:hidden ${
        request.answer?.ok === false ? "text-bad-strong" : "text-ink-soft"
      }`}
    >
      {request.answer?.message}
    </p>
  );
}
