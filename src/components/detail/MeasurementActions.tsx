"use client";

import { useState, useTransition, type ReactNode } from "react";

import {
  disregardMeasurementAction,
  excludeOfferAction,
  readmitOfferAction,
  reinstateMeasurementAction,
  type ActionResult,
} from "@app/produkte/actions";
import { useToast } from "@/components/ui/Toast";
import { settle } from "@/lib/ui/settle";

export interface DisregardOption {
  value: string;
  label: string;
}

/**
 * Saying that an offer, or one reading of it, does not belong here.
 *
 * Two answers, because they reach differently far: what is wrong with a
 * reading may be right tomorrow, what is wrong with the offer will not be. The
 * panel says which is which, or a used device is withdrawn anew every day.
 *
 * No dialog: both can be taken back, from the toast and from the row itself.
 * What each will move is said before it is chosen, because the figures it
 * moves are on the same screen.
 */
export function CorrectOffer({
  productId,
  pricePointId,
  consequence,
  exclusion,
  options,
}: {
  productId: number;
  pricePointId: number;
  consequence: string;
  /** Null where the offer could not be recognised again. */
  exclusion: string | null;
  options: readonly DisregardOption[];
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  function correct(
    action: () => Promise<ActionResult>,
    message: string,
    undo: () => Promise<ActionResult>,
  ): void {
    startTransition(async () => {
      const result = await settle(action());
      toast(result.ok ? { message, undo } : { message: result.message });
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
        Passt nicht?
      </button>

      {open ? (
        <div className="mt-1.5 space-y-3 rounded-[var(--radius-control)] bg-line-softer px-3 py-2.5">
          {exclusion === null ? null : (
            <Choice
              title="Das ganze Angebot"
              reach="Kein Lauf zählt es mehr."
              consequence={exclusion}
            >
              <ChoiceButton
                pending={pending}
                onClick={() =>
                  correct(
                    () => excludeOfferAction(productId, pricePointId),
                    "Angebot ausgeschlossen",
                    () => readmitOfferAction(productId, pricePointId),
                  )
                }
              >
                Angebot ausschließen
              </ChoiceButton>
            </Choice>
          )}

          <Choice
            title="Nur diese Messung"
            reach="Der nächste Lauf misst das Angebot neu."
            consequence={consequence}
          >
            {options.map(({ value, label }) => (
              <ChoiceButton
                key={value}
                pending={pending}
                onClick={() =>
                  correct(
                    () =>
                      disregardMeasurementAction(
                        productId,
                        pricePointId,
                        value,
                      ),
                    "Messung verworfen",
                    () => reinstateMeasurementAction(productId, pricePointId),
                  )
                }
              >
                {label}
              </ChoiceButton>
            ))}
          </Choice>
        </div>
      ) : null}
    </div>
  );
}

function Choice({
  title,
  reach,
  consequence,
  children,
}: {
  title: string;
  /** What it means for the runs to come. */
  reach: string;
  consequence: string;
  children: ReactNode;
}) {
  return (
    <div role="group" aria-label={title}>
      <p className="text-[11.5px] text-ink-soft">
        <span className="font-semibold text-ink-strong">{title}.</span> {reach}{" "}
        {consequence}
      </p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

function ChoiceButton({
  pending,
  onClick,
  children,
}: {
  pending: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={pending}
      onClick={onClick}
      className="rounded-[var(--radius-chip)] border border-line-strong bg-card px-2 py-1 text-[11.5px] font-semibold text-ink-soft hover:bg-row-hover disabled:opacity-50"
    >
      {children}
    </button>
  );
}

/** The way back, on the row for as long as it does not count. */
export function CountAgain({
  productId,
  pricePointId,
  excluded,
}: {
  productId: number;
  pricePointId: number;
  /** The whole offer, not this measurement alone. */
  excluded: boolean;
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
            excluded
              ? readmitOfferAction(productId, pricePointId)
              : reinstateMeasurementAction(productId, pricePointId),
          );
          toast({
            message: !result.ok
              ? result.message
              : excluded
                ? "Angebot zählt wieder"
                : "Messung zählt wieder",
          });
        });
      }}
      className="text-[11.5px] font-semibold text-accent hover:underline disabled:opacity-50"
    >
      Wieder zählen
    </button>
  );
}
