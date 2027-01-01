"use client";

import { useState, useTransition } from "react";

import { saveAssistantAction } from "@app/einstellungen/actions";
import { useToast } from "@/components/ui/Toast";
import { buttonClass } from "@/components/ui/button";
import { settle } from "@/lib/ui/settle";
import type { AssistantView } from "@/lib/view/settings";

type Setting = AssistantView["setting"];

const LEVELS: { value: Setting["level"]; name: string; about: string }[] = [
  {
    value: "thrifty",
    name: "Sparsam",
    about: "Claude Haiku. Kostet wenige Cent im Monat und reicht meistens.",
  },
  {
    value: "thorough",
    name: "Gründlich",
    about: "Claude Opus. Liest genauer und kostet rund das Vierzigfache.",
  },
];

const LIMITS = [1, 2, 5, 10, 20];

const STATES: Record<AssistantView["state"], string> = {
  ready: "Eingeschaltet.",
  off: "Ausgeschaltet. Über Angebote entscheiden nur die Regeln.",
  "no-key": "Eingeschaltet, aber der Schlüssel fehlt.",
  limit: "Das Limit für diesen Monat ist erreicht. Am Ersten geht es weiter.",
};

/**
 * Whether the assistant helps, how carefully, and what it may cost.
 *
 * Give it a `key` made of the stored setting, so that it starts afresh with
 * what was saved.
 */
export function AssistantSettings({ assistant }: { assistant: AssistantView }) {
  const [setting, setSetting] = useState(assistant.setting);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  const stored = assistant.setting;
  const dirty = JSON.stringify(setting) !== JSON.stringify(stored);
  const limits = LIMITS.includes(stored.monthlyLimit)
    ? LIMITS
    : [...LIMITS, stored.monthlyLimit].sort((a, b) => a - b);

  function save(next: Setting, message: string): void {
    setError(null);
    startTransition(async () => {
      const result = await settle(saveAssistantAction(next));
      if (result.ok) toast({ message });
      else setError(result.message);
    });
  }

  return (
    <div className="space-y-4">
      <p className="text-[13px] leading-relaxed text-ink-soft">
        Sie liest die Titel neuer Angebote und, wo nachgesehen wurde, auch ihre
        Seite. Sie sortiert Zubehör und falsche Modelle aus, erkennt das Modell
        und fasst auf Wunsch Tests zusammen.
      </p>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          role="switch"
          aria-checked={stored.enabled}
          disabled={pending}
          onClick={() =>
            save(
              { ...setting, enabled: !stored.enabled },
              stored.enabled
                ? "KI-Hilfe ausgeschaltet"
                : "KI-Hilfe eingeschaltet",
            )
          }
          className={buttonClass(stored.enabled ? "secondary" : "primary")}
        >
          {stored.enabled ? "Ausschalten" : "Einschalten"}
        </button>
        <p
          className={`min-w-0 flex-1 text-[12.5px] leading-snug ${
            assistant.state === "no-key" || assistant.state === "limit"
              ? "text-warn-deep"
              : "text-ink-soft"
          }`}
        >
          {STATES[assistant.state]}
        </p>
      </div>

      <fieldset>
        <legend className="text-[12px] text-ink-faint">Wie gründlich?</legend>
        <div className="mt-1.5 grid grid-cols-1 gap-2">
          {LEVELS.map(({ value, name, about }) => (
            <label
              key={value}
              className={[
                "grid cursor-pointer grid-cols-[auto_minmax(0,1fr)] gap-x-2.5 rounded-[var(--radius-chip)] border px-3 py-2.5 text-[12.5px] leading-snug",
                setting.level === value
                  ? "border-accent-tint-border bg-accent-tint"
                  : "border-line hover:bg-line-softer",
              ].join(" ")}
            >
              <input
                type="radio"
                name="level"
                checked={setting.level === value}
                onChange={() => setSetting({ ...setting, level: value })}
                className="accent-[var(--color-accent)]"
              />
              <span className="font-semibold text-ink-strong">{name}</span>
              <span className="col-start-2 text-ink-soft">{about}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <label className="block">
        <span className="text-[12px] text-ink-faint">Höchstens im Monat</span>
        <select
          value={setting.monthlyLimit}
          onChange={(event) =>
            setSetting({ ...setting, monthlyLimit: Number(event.target.value) })
          }
          className="mt-1.5 block min-h-10 rounded-[var(--radius-chip)] border border-line bg-card px-2.5 text-[13px] md:min-h-9"
        >
          {limits.map((limit) => (
            <option key={limit} value={limit}>
              {limit} $
            </option>
          ))}
        </select>
        <span className="mt-1.5 block text-[12px] leading-snug text-ink-faint">
          Danach pausiert die KI-Hilfe bis zum Monatsende. Das Gespräch beim
          Anlegen zählt mit, geht aber weiter.
        </span>
      </label>

      <div className="text-[12.5px] leading-snug text-ink-faint">
        <p>
          Diesen Monat bisher {assistant.spent}, nach der Preisliste gerechnet.
        </p>
        {assistant.spentOn.length === 0 ? null : (
          <p>
            {assistant.spentOn
              .map(({ label, amount }) => `${label}: ${amount}`)
              .join(" · ")}
          </p>
        )}
        {assistant.unpriced.length === 0 ? null : (
          <p>
            Ohne {assistant.unpriced.join(", ")}: Der Preis dafür ist hier nicht
            bekannt.
          </p>
        )}
      </div>

      {error !== null ? (
        <p
          role="alert"
          className="rounded-[var(--radius-chip)] bg-bad-tint px-2.5 py-1.5 text-[12.5px] text-bad-strong"
        >
          {error}
        </p>
      ) : null}

      {dirty ? (
        <button
          type="button"
          disabled={pending}
          onClick={() => save(setting, "Gespeichert")}
          className={buttonClass("primary")}
        >
          Speichern
        </button>
      ) : null}
    </div>
  );
}
