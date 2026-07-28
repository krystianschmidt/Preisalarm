"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  deleteProductAction,
  pauseProductAction,
  resumeProductAction,
} from "@app/produkte/actions";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";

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
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const toast = useToast();

  const paused = status === "paused";

  function togglePause(): void {
    startTransition(async () => {
      const result = paused
        ? await resumeProductAction(productId)
        : await pauseProductAction(productId);

      if (!result.ok) {
        toast({ message: result.message });
        return;
      }

      router.refresh();
      toast({
        message: paused ? "Tracking fortgesetzt" : "Tracking pausiert",
        undo: async () => {
          await (paused
            ? pauseProductAction(productId)
            : resumeProductAction(productId));
          router.refresh();
        },
      });
    });
  }

  function confirmDelete(): void {
    startTransition(async () => {
      // The detail route stops existing once this succeeds, so the action
      // navigates away itself.
      const result = await deleteProductAction(productId, {
        redirectToList: true,
      });
      if (!result.ok) {
        setConfirming(false);
        toast({ message: result.message });
      }
    });
  }

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={togglePause}
        disabled={pending}
        className="rounded-[var(--radius-button)] border border-line-strong px-3 py-1.5 text-[12.5px] font-semibold text-ink-soft hover:bg-line-softer disabled:opacity-50"
      >
        {paused ? "Fortsetzen" : "Pausieren"}
      </button>

      <button
        type="button"
        onClick={() => setConfirming(true)}
        disabled={pending}
        className="rounded-[var(--radius-button)] border border-line-strong px-3 py-1.5 text-[12.5px] font-semibold text-bad hover:bg-bad-tint disabled:opacity-50"
      >
        Löschen
      </button>

      <ConfirmDialog
        open={confirming}
        title="Produkt löschen?"
        body={`„${title}" wird mit seinem gesamten Preisverlauf gelöscht. Der Verlauf wurde über Tage gemessen und lässt sich nicht wiederherstellen.`}
        confirmLabel="Endgültig löschen"
        pending={pending}
        onConfirm={confirmDelete}
        onCancel={() => setConfirming(false)}
      />
    </div>
  );
}
