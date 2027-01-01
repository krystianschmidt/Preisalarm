"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import type { ProductStatus } from "@/db/schema";
import { copyHref } from "@/lib/ui/product-links";

import { DeleteProductDialog } from "./DeleteProductDialog";
import { useTogglePause } from "./useTogglePause";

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
  status: ProductStatus;
}) {
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const pause = useTogglePause(productId, status);
  const router = useRouter();
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  // Closes as soon as anything else is clicked or reached with the keyboard,
  // which also means that only one menu is ever open.
  useEffect(() => {
    if (!open) return;

    function onElsewhere(event: Event) {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      trigger.current?.focus();
      setOpen(false);
    }

    document.addEventListener("mousedown", onElsewhere);
    document.addEventListener("focusin", onElsewhere);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onElsewhere);
      document.removeEventListener("focusin", onElsewhere);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  /** The chosen item disappears with the menu; its focus must not. */
  function choose(action: () => void): void {
    trigger.current?.focus();
    setOpen(false);
    action();
  }

  return (
    <div ref={container} className="relative">
      <button
        ref={trigger}
        type="button"
        aria-label={`Aktionen für ${title}`}
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className="rounded-[var(--radius-chip)] px-2 py-1 text-[15px] leading-none text-ink-faint hover:bg-line-softer"
      >
        ⋯
      </button>

      {open ? (
        <div className="absolute right-0 mt-1 w-[190px] overflow-hidden rounded-[var(--radius-control)] border border-line bg-card py-1 shadow-[var(--shadow-popover)]">
          <MenuItem
            label="Details öffnen"
            onClick={() => choose(() => router.push(`/produkte/${productId}`))}
          />
          <MenuItem
            label={pause.label}
            onClick={() => choose(pause.toggle)}
            disabled={pause.pending}
          />
          <MenuItem
            label="Kopieren"
            onClick={() => choose(() => router.push(copyHref(productId)))}
          />
          <MenuItem
            label="Löschen"
            tone="danger"
            onClick={() => choose(() => setConfirming(true))}
          />
        </div>
      ) : null}

      <DeleteProductDialog
        productId={productId}
        title={title}
        open={confirming}
        onClose={() => setConfirming(false)}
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
      onClick={onClick}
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
