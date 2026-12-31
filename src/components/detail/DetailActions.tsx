"use client";

import { useState } from "react";

import { DeleteProductDialog } from "@/components/produkte/DeleteProductDialog";
import { useTogglePause } from "@/components/produkte/useTogglePause";

/** Pause/resume and delete, from the product's own screen. */
export function DetailActions({
  productId,
  title,
  status,
}: {
  productId: number;
  title: string;
  status: "active" | "paused";
}) {
  const [confirming, setConfirming] = useState(false);
  const pause = useTogglePause(productId, status);

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={pause.toggle}
        disabled={pause.pending}
        className="rounded-[var(--radius-button)] border border-line-strong px-3 py-1.5 text-[12.5px] font-semibold text-ink-soft hover:bg-line-softer disabled:opacity-50"
      >
        {pause.label}
      </button>

      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="rounded-[var(--radius-button)] border border-line-strong px-3 py-1.5 text-[12.5px] font-semibold text-bad hover:bg-bad-tint"
      >
        Löschen
      </button>

      <DeleteProductDialog
        productId={productId}
        title={title}
        open={confirming}
        onClose={() => setConfirming(false)}
        redirectToList
      />
    </div>
  );
}
