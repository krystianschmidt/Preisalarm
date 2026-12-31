"use client";

import { useEffect, useId, useRef } from "react";

/**
 * Confirmation for irreversible actions.
 *
 * Deliberately not used for reversible ones: putting a dialog in front of
 * everything trains people to dismiss dialogs, which is exactly what you do not
 * want when the irreversible one appears.
 *
 * Render it to open it. The browser's own modal does the rest: the page behind
 * cannot be reached by mouse or keyboard, focus starts on the first button —
 * the safe one — and returns to where it was.
 */
export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  onConfirm,
  onCancel,
  pending = false,
}: {
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  pending?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-body`}
      // Escape and a click next to it both ask first, through `onCancel`.
      closedby="any"
      onCancel={(event) => {
        if (pending) event.preventDefault();
      }}
      onClose={(event) => {
        // Development mounts twice, so the first close may be old news.
        if (!event.currentTarget.open) onCancel();
      }}
      className="m-auto w-full max-w-md rounded-[var(--radius-card-lg)] border border-line bg-card p-5 text-ink shadow-[var(--shadow-popover)] backdrop:bg-black/25"
    >
      <h2 id={`${id}-title`} className="text-[15px] font-bold text-ink-strong">
        {title}
      </h2>
      <p
        id={`${id}-body`}
        className="mt-2 text-[13px] leading-relaxed text-ink-soft"
      >
        {body}
      </p>

      <div className="mt-5 flex justify-end gap-2">
        <button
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
    </dialog>
  );
}
