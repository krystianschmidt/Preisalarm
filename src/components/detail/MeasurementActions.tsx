"use client";

import { useState, useTransition } from "react";

import {
  disregardMeasurementAction,
  reinstateMeasurementAction,
} from "@app/produkte/actions";
import { useToast } from "@/components/ui/Toast";
import { settle } from "@/lib/ui/settle";

export interface DisregardOption {
  value: string;
  label: string;
}

/**
 * Withdrawing a measurement that was read wrongly.
 *
 * No dialog: this can be taken back, from the toast and from the row itself.
 * What it will move is said before the reason is chosen, because the figures
 * it moves are on the same screen.
 */
export function DisregardMeasurement({
  productId,
  pricePointId,
  consequence,
  options,
}: {
  productId: number;
  pricePointId: number;
  consequence: string;
  options: readonly DisregardOption[];
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  function disregard(reason: string): void {
    startTransition(async () => {
      const result = await settle(
        disregardMeasurementAction(productId, pricePointId, reason),
      );
      toast(
        result.ok
          ? {
              message: "Messung verworfen",
              undo: () => reinstateMeasurementAction(productId, pricePointId),
            }
          : { message: result.message },
      );
    });
  }

  return (
    <div className="mt-1">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="text-[11.5px] text-ink-faint hover:text-ink-soft hover:underline"
      >
        Falsche Messung?
      </button>

      {open ? (
        <div className="mt-1.5 rounded-[var(--radius-control)] bg-line-softer px-3 py-2.5">
          <p className="text-[11.5px] text-ink-soft">{consequence}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {options.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                disabled={pending}
                onClick={() => disregard(value)}
                className="rounded-[var(--radius-chip)] border border-line-strong bg-card px-2 py-1 text-[11.5px] font-semibold text-ink-soft hover:bg-row-hover disabled:opacity-50"
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** The way back, on the row for as long as the measurement is withdrawn. */
export function ReinstateMeasurement({
  productId,
  pricePointId,
}: {
  productId: number;
  pricePointId: number;
}) {
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        startTransition(async () => {
          const result = await settle(
            reinstateMeasurementAction(productId, pricePointId),
          );
          toast({
            message: result.ok ? "Messung zählt wieder" : result.message,
          });
        });
      }}
      className="text-[11.5px] font-semibold text-accent hover:underline disabled:opacity-50"
    >
      Wieder zählen
    </button>
  );
}
