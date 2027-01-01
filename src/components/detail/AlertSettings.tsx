"use client";

import { useState, useTransition } from "react";

import {
  saveThresholdAction,
  setAlertsEnabledAction,
} from "@app/produkte/actions";
import { useToast } from "@/components/ui/Toast";
import type { WriteResult } from "@/lib/refusal";
import { settle } from "@/lib/ui/settle";
import type { AlertConfigView } from "@/lib/view/detail";

/**
 * Editable alert configuration.
 *
 * The previous change deliberately made this read-only rather than showing
 * controls that discard changes. Now that a write path exists, the same
 * principle points the other way: every control here takes effect.
 *
 * Give it a `key` made of the stored target. The fields start from it, so a
 * target that has changed — saved, or removed — needs a fresh start: „Ziel
 * entfernen“ used to leave the old amount standing, ready to be saved again.
 */
export function AlertSettings({
  productId,
  config,
}: {
  productId: number;
  config: AlertConfigView;
}) {
  const storedAmount = config.amountValue?.toFixed(2).replace(".", ",") ?? "";
  const [amount, setAmount] = useState(storedAmount);
  const [scope, setScope] = useState<"per_unit" | "total">(config.scope);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  const dirty = scope !== config.scope || amount !== storedAmount;

  function run(
    action: () => Promise<WriteResult>,
    successMessage: string,
  ): void {
    setError(null);
    startTransition(async () => {
      const result = await settle(action());
      if (result.ok) toast({ message: successMessage });
      else setError(result.message);
    });
  }

  return (
    <div className="space-y-3">
      <label className="block">
        <span className="text-[12px] text-ink-faint">Preisziel</span>
        <div className="mt-1 flex items-center gap-2">
          <input
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            inputMode="decimal"
            placeholder="z. B. 480,00"
            aria-label={`Preisziel in ${config.currencySymbol}`}
            className="tabular w-28 rounded-[var(--radius-chip)] border border-line px-2 py-1.5 text-[13px] outline-none focus:border-accent-tint-border"
          />
          <span className="text-[12.5px] text-ink-faint">
            {config.currencySymbol}
          </span>
        </div>
      </label>

      {/*
        For a single-item product the two scopes are the same thing, so the
        toggle would be a choice without a difference.
      */}
      <fieldset className={config.quantity > 1 ? "" : "hidden"}>
        <legend className="text-[12px] text-ink-faint">Preis gilt</legend>
        <div className="mt-1 flex gap-1.5">
          {(["total", "per_unit"] as const).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={scope === option}
              onClick={() => setScope(option)}
              className={[
                "rounded-[var(--radius-chip)] border px-2.5 py-1.5 text-[12.5px]",
                scope === option
                  ? "border-accent-tint-border bg-accent-tint font-semibold text-accent"
                  : "border-line bg-card text-ink-soft hover:bg-line-softer",
              ].join(" ")}
            >
              {option === "total"
                ? `für ${config.quantity} Stück`
                : "pro Stück"}
            </button>
          ))}
        </div>

        {/*
          Switching the basis changes what the number means without the number
          moving: 480 € for a set becomes 480 € per tyre. Say so before saving.
        */}
        {config.quantity > 1 ? (
          <p className="mt-1.5 text-[11px] leading-snug text-ink-fainter">
            {scope === "total"
              ? `Der Alarm greift, wenn ${config.quantity} Stück zusammen höchstens das Ziel kosten.`
              : `Der Alarm greift, wenn ein einzelnes Stück höchstens das Ziel kostet — bei ${config.quantity} Stück also rund das ${config.quantity}-fache insgesamt.`}
          </p>
        ) : null}
      </fieldset>

      {error !== null ? (
        <p
          role="alert"
          className="rounded-[var(--radius-chip)] bg-bad-tint px-2.5 py-1.5 text-[12px] text-bad-strong"
        >
          {error}
        </p>
      ) : null}

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() =>
            run(
              () => saveThresholdAction(productId, { amount, scope }),
              "Preisziel gespeichert",
            )
          }
          disabled={pending || !dirty}
          className="rounded-[var(--radius-button)] bg-accent px-3 py-1.5 text-[12.5px] font-semibold text-white disabled:opacity-40"
        >
          Speichern
        </button>
        {config.amountValue !== null ? (
          <button
            type="button"
            onClick={() =>
              run(
                () =>
                  saveThresholdAction(productId, {
                    amount,
                    scope,
                    remove: "1",
                  }),
                "Preisziel entfernt",
              )
            }
            disabled={pending}
            className="text-[12px] text-ink-faint underline hover:text-ink-soft disabled:opacity-40"
          >
            Ziel entfernen
          </button>
        ) : null}
      </div>

      <div className="border-t border-line-soft pt-3">
        {/*
          Not a <label>: a label can only name a form control, and this is a
          button acting as a switch. `aria-labelledby` is the association that
          actually reaches assistive technology.
        */}
        <div className="flex items-center justify-between">
          <span id="alerts-switch-label" className="text-[12px] text-ink-faint">
            Benachrichtigen
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={config.enabled}
            aria-labelledby="alerts-switch-label"
            onClick={() =>
              run(
                () => setAlertsEnabledAction(productId, !config.enabled),
                config.enabled
                  ? "Benachrichtigung aus"
                  : "Benachrichtigung aktiv",
              )
            }
            disabled={pending}
            className={[
              "relative h-[22px] w-[38px] rounded-[13px] transition-colors disabled:opacity-50",
              config.enabled ? "bg-accent" : "bg-line-strong",
            ].join(" ")}
          >
            <span
              className={[
                "absolute top-[3px] h-4 w-4 rounded-full bg-white transition-[left] duration-150",
                config.enabled ? "left-[19px]" : "left-[3px]",
              ].join(" ")}
            />
          </button>
        </div>

        {config.suppressedByPause ? (
          <p className="mt-1.5 text-[11px] leading-snug text-ink-fainter">
            Tracking ist pausiert — es wird ohnehin nicht benachrichtigt.
          </p>
        ) : config.enabled && config.amountValue !== null ? (
          // Without this, the silence after the first message looks like a
          // fault. The rule itself is `decideAlert`.
          <p className="mt-1.5 text-[11px] leading-snug text-ink-fainter">
            Gemeldet wird nur einmal, bis der Preis wieder über das Ziel steigt.
          </p>
        ) : null}

        <div className="mt-2 flex justify-between">
          <span className="text-[12px] text-ink-faint">Kanal</span>
          <span className="text-[12.5px] text-ink-strong">
            {config.channel}
          </span>
        </div>
      </div>
    </div>
  );
}
