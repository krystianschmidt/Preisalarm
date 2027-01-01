"use client";

import { requestDetailsAction } from "@app/produkte/actions";
import { buttonClass } from "@/components/ui/button";
import { useAction } from "@/components/ui/useAction";
import type { RequestView } from "@/lib/view/search";

/**
 * Asks for tests, ratings and shops of one model. Says what it takes, like
 * every button that spends searches.
 */
export function RequestDetails({
  productId,
  modelKey,
  request,
  again,
}: {
  productId: number;
  modelKey: string;
  request: RequestView;
  /** Whether something was found before. */
  again: boolean;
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
        onClick={() =>
          run(
            () => requestDetailsAction(productId, modelKey),
            "Wird nachgesehen",
          )
        }
        className={buttonClass("secondary")}
      >
        {request.state === "running"
          ? "Sieht nach …"
          : busy
            ? "Gleich geht es los …"
            : again
              ? "Neu laden"
              : "Tests und Bewertungen laden"}
      </button>
      <span className="text-[11.5px] text-ink-faint">2 Suchen</span>
      <p
        role="status"
        className={`w-full text-[12px] leading-snug ${
          request.answer?.ok === false ? "text-bad-strong" : "text-ink-soft"
        }`}
      >
        {request.answer?.message}
      </p>
    </div>
  );
}
