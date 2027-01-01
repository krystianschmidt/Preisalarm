"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";

import {
  markBoughtAction,
  pauseProductAction,
  resumeProductAction,
} from "@app/produkte/actions";
import { buttonClass } from "@/components/ui/button";
import { useToast } from "@/components/ui/Toast";
import type { Refusal } from "@/lib/refusal";
import { settle } from "@/lib/ui/settle";

/**
 * Notes that a product was bought, and what was paid if the user wants to say.
 *
 * Starts from the best offer: most of the time that is the one. Render it to
 * open it.
 */
export function PurchaseDialog({
  productId,
  wasPaused,
  quantity,
  currencySymbol,
  suggestion,
  onClose,
}: {
  productId: number;
  /** What taking it back leads to. */
  wasPaused: boolean;
  quantity: number;
  currencySymbol: string;
  suggestion: { price: string; from: string };
  onClose: () => void;
}) {
  const [price, setPrice] = useState(suggestion.price);
  const [from, setFrom] = useState(suggestion.from);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [pending, startTransition] = useTransition();
  const toast = useToast();
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  function save(): void {
    setRefusal(null);
    startTransition(async () => {
      const result = await settle(markBoughtAction(productId, { price, from }));
      if (!result.ok) {
        setRefusal(result);
        return;
      }
      onClose();
      toast({
        message: "Als gekauft abgelegt",
        undo: () =>
          wasPaused
            ? pauseProductAction(productId)
            : resumeProductAction(productId),
      });
    });
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby={`${id}-title`}
      closedby="any"
      onClose={(event) => {
        // Development mounts twice, so the first close may be old news.
        if (!event.currentTarget.open) onClose();
      }}
      className="m-auto w-full max-w-sm rounded-[var(--radius-card-lg)] border border-line bg-card p-5 text-ink shadow-[var(--shadow-popover)] backdrop:bg-black/25"
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
        className="space-y-4"
      >
        <div>
          <h2
            id={`${id}-title`}
            className="text-[15px] font-bold text-ink-strong"
          >
            Gekauft?
          </h2>
          <p className="mt-1 text-[13px] leading-relaxed text-ink-soft">
            Danach wird nicht mehr gesucht und nichts mehr gemeldet. Der Verlauf
            bleibt.
          </p>
        </div>

        <Field
          label={
            quantity > 1
              ? `Bezahlt für ${quantity} Stück, in ${currencySymbol}`
              : `Bezahlt, in ${currencySymbol}`
          }
          value={price}
          onChange={setPrice}
          inputMode="decimal"
          invalid={refusal?.fieldPaths.includes("price") ?? false}
        />
        <Field label="Wo?" value={from} onChange={setFrom} />

        {refusal === null ? (
          <p className="text-[12px] text-ink-faint">
            Beides kannst du leer lassen.
          </p>
        ) : (
          <p role="alert" className="text-[12.5px] text-bad-strong">
            {refusal.message}
          </p>
        )}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={pending}
            className={buttonClass("secondary")}
          >
            Abbrechen
          </button>
          <button
            type="submit"
            disabled={pending}
            className={buttonClass("primary")}
          >
            Gekauft
          </button>
        </div>
      </form>
    </dialog>
  );
}

function Field({
  label,
  value,
  onChange,
  inputMode,
  invalid = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  inputMode?: "decimal";
  invalid?: boolean;
}) {
  return (
    <label className="block">
      <span className="text-[12.5px] font-semibold text-ink-strong">
        {label}
      </span>
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        inputMode={inputMode}
        aria-invalid={invalid}
        maxLength={200}
        className={`mt-1 block min-h-10 w-full rounded-[var(--radius-chip)] border px-2.5 text-[13px] outline-none focus:border-accent md:min-h-9 ${
          invalid ? "border-bad" : "border-line-strong"
        }`}
      />
    </label>
  );
}
