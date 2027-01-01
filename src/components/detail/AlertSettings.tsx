"use client";

import Link from "next/link";
import { useId, useState, useTransition } from "react";

import {
  saveThresholdAction,
  setAlertWishesAction,
} from "@app/produkte/actions";
import { Switch } from "@/components/ui/Switch";
import { useToast } from "@/components/ui/Toast";
import { buttonClass, QUIET_BUTTON } from "@/components/ui/button";
import { useAction } from "@/components/ui/useAction";
import type { AlertWishes } from "@/db/mutations";
import { FALLS } from "@/lib/alert/kinds";
import type { WriteResult } from "@/lib/refusal";
import { settle } from "@/lib/ui/settle";
import type { AlertConfigView } from "@/lib/view/detail";

/** From what price on a product reports, and what else it does. */
export function AlertSettings({
  productId,
  config,
}: {
  productId: number;
  config: AlertConfigView;
}) {
  return (
    <div className="space-y-4">
      {/*
        The fields start from what is stored, so a target that has changed
        needs a fresh start: „Ziel entfernen“ used to leave the old amount
        standing, ready to be saved again.
      */}
      <Target
        key={`${config.amount} ${config.scope}`}
        productId={productId}
        config={config}
      />
      <div className="border-t border-line-soft pt-3">
        <Wishes productId={productId} config={config} />
      </div>
    </div>
  );
}

const SMALL = "text-[12px] text-ink-faint";
const HINT = "mt-1 text-[11.5px] leading-snug text-ink-faint";

// ---------------------------------------------------------------------------
// The target
// ---------------------------------------------------------------------------

function Target({
  productId,
  config,
}: {
  productId: number;
  config: AlertConfigView;
}) {
  const [amount, setAmount] = useState(config.amount);
  const [scope, setScope] = useState(config.scope);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  const dirty = scope !== config.scope || amount !== config.amount;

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
        <span className={SMALL}>Preisziel</span>
        <span className="mt-1 flex items-center gap-2">
          <input
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            inputMode="decimal"
            placeholder="z. B. 480"
            aria-label={`Preisziel in ${config.currencySymbol}`}
            aria-invalid={error !== null}
            className="tabular min-h-10 w-28 rounded-[var(--radius-chip)] border border-line-strong px-2.5 text-[13px] outline-none focus:border-accent md:min-h-9"
          />
          <span className="text-[12.5px] text-ink-faint">
            {config.currencySymbol}
          </span>
        </span>
      </label>

      {/* For a single item both are the same thing. */}
      {config.quantity > 1 ? (
        <fieldset>
          <legend className={SMALL}>Das Ziel gilt</legend>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {(["total", "per_unit"] as const).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={scope === option}
                onClick={() => setScope(option)}
                className={[
                  "min-h-10 rounded-[var(--radius-chip)] border px-2.5 text-[12.5px] md:min-h-8",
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
            moving: 480 € for a set becomes 480 € per tyre.
          */}
          <p className={HINT}>
            {scope === "total"
              ? `Erreicht, wenn ${config.quantity} Stück zusammen höchstens so viel kosten.`
              : `Erreicht, wenn ein einzelnes Stück höchstens so viel kostet. Für ${config.quantity} Stück ist das rund das ${config.quantity}-Fache.`}
          </p>
        </fieldset>
      ) : null}

      {error !== null ? (
        <p
          role="alert"
          className="rounded-[var(--radius-chip)] bg-bad-tint px-2.5 py-1.5 text-[12px] text-bad-strong"
        >
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <button
          type="button"
          onClick={() =>
            run(
              () => saveThresholdAction(productId, { amount, scope }),
              "Preisziel gespeichert",
            )
          }
          disabled={pending || !dirty}
          className={buttonClass("primary")}
        >
          Speichern
        </button>
        {config.amount === "" ? null : (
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
            className={QUIET_BUTTON}
          >
            Ziel entfernen
          </button>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// What is reported
// ---------------------------------------------------------------------------

/** Everything here takes effect at once and can be taken back. */
function Wishes({
  productId,
  config: {
    amount,
    wishes,
    searchesAds,
    suppressedByPause,
    onRequestOnly,
    quietHours,
  },
}: {
  productId: number;
  config: AlertConfigView;
}) {
  const { pending, run } = useAction();
  const id = useId();
  const hasTarget = amount !== "";

  function change(next: Partial<AlertWishes>, done: string): void {
    run(
      () => setAlertWishesAction(productId, next),
      done,
      () => setAlertWishesAction(productId, wishes),
    );
  }

  const { alertsEnabled, alertMode, alertOnLow, alertOnFall } = wishes;
  const silent =
    !hasTarget && alertMode === "once" && !alertOnLow && alertOnFall === null;

  return (
    <div>
      <Switch
        label="Nachricht aufs Handy"
        checked={alertsEnabled}
        disabled={pending}
        onChange={(checked) =>
          change(
            { alertsEnabled: checked },
            checked ? "Nachrichten an" : "Keine Nachrichten mehr",
          )
        }
      />

      {suppressedByPause ? (
        <p className={HINT}>
          Das Produkt ist pausiert, solange kommt ohnehin nichts.
        </p>
      ) : onRequestOnly && alertsEnabled ? (
        <p className={HINT}>
          Gesucht wird hier nur auf Wunsch. Von allein kommt also nichts.
        </p>
      ) : null}

      {alertsEnabled ? (
        <div className="mt-2 space-y-3">
          <fieldset disabled={pending} className="space-y-1">
            <legend className={SMALL}>Wann?</legend>
            <Option
              kind="radio"
              name={`${id}-mode`}
              label="Wenn das Preisziel erreicht ist"
              about={
                searchesAds && hasTarget
                  ? "Einmal, bis der Preis wieder darüber steigt. Solange kein Händler so günstig ist, auch jede neue Anzeige im Ziel."
                  : "Einmal, bis der Preis wieder darüber steigt."
              }
              checked={alertMode === "once"}
              onChange={() =>
                change({ alertMode: "once" }, "Gemeldet wird das Preisziel")
              }
            />
            <Option
              kind="radio"
              name={`${id}-mode`}
              label="Bei jedem neuen Angebot"
              about={
                hasTarget
                  ? "Wenn es passt und höchstens das Ziel kostet. Auch neue Kleinanzeigen, selbst ohne Preis."
                  : "Wenn es passt, zu jedem Preis. Auch neue Kleinanzeigen."
              }
              checked={alertMode === "every-new"}
              onChange={() =>
                change(
                  { alertMode: "every-new" },
                  "Gemeldet wird jedes neue Angebot",
                )
              }
            />
          </fieldset>

          <fieldset disabled={pending} className="space-y-1">
            <legend className={SMALL}>Außerdem</legend>
            <Option
              kind="checkbox"
              label="Bei einem neuen Tiefstpreis"
              about="Günstiger als je zuvor gemessen."
              checked={alertOnLow}
              onChange={(checked) =>
                change(
                  { alertOnLow: checked },
                  checked
                    ? "Neue Tiefstpreise werden gemeldet"
                    : "Tiefstpreise werden nicht mehr gemeldet",
                )
              }
            />
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 py-1">
              <label
                htmlFor={`${id}-fall`}
                className="text-[12.5px] text-ink-strong"
              >
                Bei einem Preissturz
              </label>
              <select
                id={`${id}-fall`}
                value={alertOnFall ?? ""}
                onChange={({ target: { value } }) =>
                  change(
                    { alertOnFall: value === "" ? null : Number(value) },
                    value === ""
                      ? "Preisstürze werden nicht mehr gemeldet"
                      : `Gemeldet ab ${value} % weniger`,
                  )
                }
                className="min-h-10 rounded-[var(--radius-chip)] border border-line bg-card px-2 text-[12.5px] text-ink-soft md:min-h-8"
              >
                <option value="">nein</option>
                {FALLS.map((percent) => (
                  <option key={percent} value={percent}>
                    ab {percent} % weniger
                  </option>
                ))}
              </select>
            </div>
            <p className={HINT}>
              Verglichen wird mit den letzten 30 Tagen. Beides geht erst nach
              fünf Tagen und fünf Suchen los, vorher fehlt der Vergleich.
            </p>
          </fieldset>

          {silent ? (
            <p className="rounded-[var(--radius-chip)] bg-warn-tint px-2.5 py-1.5 text-[12px] leading-snug text-warn-deep">
              So kommt keine Nachricht. Trag ein Preisziel ein oder wähle etwas
              anderes aus.
            </p>
          ) : null}

          <p className="text-[11.5px] text-ink-faint">
            {quietHours === null
              ? "Kommt zu jeder Uhrzeit. "
              : `Ruhezeit ${quietHours}. `}
            <Link
              href="/einstellungen"
              className="text-accent underline-offset-2 hover:underline"
            >
              {quietHours === null ? "Ruhezeit einstellen" : "Ändern"}
            </Link>
          </p>
        </div>
      ) : null}
    </div>
  );
}

function Option({
  kind,
  name,
  label,
  about,
  checked,
  onChange,
}: {
  kind: "radio" | "checkbox";
  name?: string;
  label: string;
  about: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5 py-1">
      <input
        type={kind}
        name={name}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 size-4 shrink-0 accent-[var(--color-accent)]"
      />
      <span className="text-[12.5px] leading-snug text-ink-strong">
        {label}
        <span className="block text-[11.5px] text-ink-faint">{about}</span>
      </span>
    </label>
  );
}
