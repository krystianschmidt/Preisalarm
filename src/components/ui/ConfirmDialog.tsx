"use client";

import { useEffect, useRef } from "react";

/**
 * Confirmation for irreversible actions.
 *
 * Deliberately not used for reversible ones: putting a dialog in front of
 * everything trains people to dismiss dialogs, which is exactly what you do not
 * want when the irreversible one appears.
 */
export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  onConfirm,
  onCancel,
  pending = false,
}: {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  pending?: boolean;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);

  // Focus the safe option, and let Escape dismiss.
  useEffect(() => {
    if (!open) return;
    cancelRef.current?.focus();

    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onCancel();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      {/*
        The backdrop is a real button, not a div with a click handler. Clicking
        outside to dismiss is a mouse-only gesture otherwise; as a button it is
        reachable by keyboard too, and screen readers get a name for it rather
        than an unexplained clickable region.
      */}
      <button
        type="button"
        aria-label="Abbrechen"
        onClick={onCancel}
        className="absolute inset-0 cursor-default bg-black/25"
      />

      <div className="relative w-full max-w-md rounded-[var(--radius-card-lg)] border border-line bg-card p-5 shadow-[var(--shadow-popover)]">
        <h2 className="text-[15px] font-bold text-ink-strong">{title}</h2>
        <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">{body}</p>

        <div className="mt-5 flex justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            disabled={pending}
            className="rounded-[var(--radius-button)] border border-line-strong px-3.5 py-2 text-[13px] font-semibold text-ink-soft hover:bg-line-softer disabled:opacity-50"
          >
            Abbrechen
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={pending}
            className="rounded-[var(--radius-button)] bg-bad px-3.5 py-2 text-[13px] font-semibold text-white hover:bg-bad-strong disabled:opacity-50"
          >
            {pending ? "…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
