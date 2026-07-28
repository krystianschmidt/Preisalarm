"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import {
  deleteProductAction,
  pauseProductAction,
  resumeProductAction,
} from "@app/produkte/actions";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";

/**
 * Per-row actions. Holds no data beyond the product's id, title and status —
 * everything else it needs comes back from the server after the mutation.
 */
export function RowActions({
  productId,
  title,
  status,
}: {
  productId: number;
  title: string;
  status: "active" | "paused";
}) {
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const toast = useToast();
  const container = useRef<HTMLDivElement>(null);

  // Only one menu may be open at a time; clicking anywhere else closes it.
  useEffect(() => {
    if (!open) return;

    function onPointerDown(event: MouseEvent) {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }

    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function togglePause(): void {
    setOpen(false);
    const paused = status === "paused";

    startTransition(async () => {
      const result = paused
        ? await resumeProductAction(productId)
        : await pauseProductAction(productId);

      if (!result.ok) {
        toast({ message: result.message });
        return;
      }

      router.refresh();
      // Reversible, so it gets an undo rather than a confirmation up front.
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
      const result = await deleteProductAction(productId);
      setConfirming(false);

      if (!result.ok) {
        toast({ message: result.message });
        return;
      }

      router.refresh();
      // No undo: an undo would mean soft deletion, and the price history is
      // what makes this irreversible in the first place.
      toast({ message: `„${title}" gelöscht` });
    });
  }

  return (
    <div ref={container} className="relative">
      <button
        type="button"
        aria-label={`Aktionen für ${title}`}
        aria-expanded={open}
        onClick={(event) => {
          // The whole row is a link; opening the menu must not follow it.
          event.preventDefault();
          event.stopPropagation();
          setOpen((current) => !current);
        }}
        className="rounded-[var(--radius-chip)] px-2 py-1 text-[15px] leading-none text-ink-faint hover:bg-line-softer"
      >
        ⋯
      </button>

      {open ? (
        // No click handler on this container. Its only job was to stop the
        // row-wide link from firing, and that guard now sits on the menu
        // buttons themselves — where a click handler belongs, and where it is
        // reachable by keyboard as well as mouse.
        <div className="absolute right-0 z-20 mt-1 w-[190px] overflow-hidden rounded-[var(--radius-control)] border border-line bg-card py-1 shadow-[var(--shadow-popover)]">
          <MenuItem
            label="Details öffnen"
            onClick={() => {
              setOpen(false);
              router.push(`/produkte/${productId}`);
            }}
          />
          <MenuItem
            label={status === "paused" ? "Fortsetzen" : "Pausieren"}
            onClick={togglePause}
            disabled={pending}
          />
          <MenuItem
            label="Löschen"
            tone="danger"
            onClick={() => {
              setOpen(false);
              setConfirming(true);
            }}
          />
        </div>
      ) : null}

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

function MenuItem({
  label,
  onClick,
  tone = "normal",
  disabled = false,
}: {
  label: string;
  onClick: () => void;
  tone?: "normal" | "danger";
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      // The row is covered by a navigation link; without this, choosing an
      // item would also follow it.
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onClick();
      }}
      disabled={disabled}
      className={[
        "block w-full px-3 py-2 text-left text-[13px] hover:bg-line-softer disabled:opacity-50",
        tone === "danger" ? "text-bad" : "text-ink-soft",
      ].join(" ")}
    >
      {label}
    </button>
  );
}
