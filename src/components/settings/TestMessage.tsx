"use client";

import { useTransition } from "react";

import { requestTestMessageAction } from "@app/einstellungen/actions";
import { useToast } from "@/components/ui/Toast";
import { buttonClass } from "@/components/ui/button";
import { settle } from "@/lib/ui/settle";
import type { RequestView } from "@/lib/view/search";

/** Costs nothing, and is the only way to see that a message arrives. */
export function TestMessage({ request }: { request: RequestView }) {
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  if (request.unavailable !== null) {
    return (
      <p className="text-[12.5px] leading-snug text-bad-strong">
        {request.unavailable}
      </p>
    );
  }

  const busy = pending || request.state !== "idle";

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        disabled={busy}
        onClick={() =>
          startTransition(async () => {
            const result = await settle(requestTestMessageAction());
            if (!result.ok) toast({ message: result.message });
          })
        }
        className={buttonClass("secondary")}
      >
        {busy ? "Wird verschickt …" : "Testnachricht schicken"}
      </button>
      <p
        role="status"
        className={`text-[12.5px] leading-snug ${
          request.answer?.ok === false ? "text-bad-strong" : "text-ink-soft"
        }`}
      >
        {request.answer?.message}
      </p>
    </div>
  );
}
