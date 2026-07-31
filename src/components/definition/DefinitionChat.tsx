"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  createFromSpecAction,
  sendDefinitionMessage,
  type TurnResult,
} from "@app/produkte/neu/actions";
import { OPEN_PANEL, type SpecField } from "@/lib/view/definition";

/**
 * The definition conversation.
 *
 * Holds the transcript in component state and sends it back with each turn —
 * the model is stateless, and a two-minute conversation does not justify a
 * drafts table. The provider client and the API key never reach this bundle;
 * everything goes through the Server Actions.
 */

interface Bubble {
  from: "user" | "assistant";
  text: string;
  /** A rejected specification reads differently from an ordinary answer. */
  tone?: "normal" | "problem";
}

export function DefinitionChat({
  available,
  suggestions,
  initialDraft = "",
}: {
  available: boolean;
  suggestions: readonly string[];
  initialDraft?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const [transcript, setTranscript] = useState<TurnResult["transcript"]>([]);
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  // A route may prepare text, but only `send` can spend a model request.
  const [draft, setDraft] = useState(initialDraft);
  const [spec, setSpec] = useState<unknown>(null);
  const [fields, setFields] = useState<SpecField[]>(OPEN_PANEL);
  const [error, setError] = useState<string | null>(null);

  function send(text: string) {
    const trimmed = text.trim();
    if (trimmed === "" || pending) return;

    setError(null);
    setDraft("");
    setBubbles((current) => [...current, { from: "user", text: trimmed }]);

    startTransition(() => {
      void sendDefinitionMessage(transcript, trimmed).then((turn) => {
        // Kept even on failure, so a provider hiccup does not discard the
        // conversation.
        setTranscript(turn.transcript);

        if (turn.kind === "spec") {
          setSpec(turn.spec);
          setFields(turn.fields ?? OPEN_PANEL);
        }

        if (turn.kind === "failed") {
          setError(turn.message);
          return;
        }

        setBubbles((current) => [
          ...current,
          {
            from: "assistant",
            text: turn.message,
            tone: turn.kind === "rejected" ? "problem" : "normal",
          },
        ]);
      });
    });
  }

  function create() {
    if (spec === null || pending) return;
    setError(null);

    startTransition(() => {
      void createFromSpecAction(spec).then((result) => {
        if (!result.ok) {
          setError(
            result.message ?? "Das Produkt konnte nicht angelegt werden.",
          );
          return;
        }
        router.push(`/produkte/${result.productId}`);
      });
    });
  }

  if (!available) {
    return (
      <div className="rounded-[var(--radius-card)] border border-warn-border bg-warn-tint px-5 py-4">
        <h2 className="text-[14px] font-bold text-warn-deep">
          Definitionschat nicht verfügbar
        </h2>
        <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-warn-strong">
          Es ist kein <code>ANTHROPIC_API_KEY</code> hinterlegt. Trage ihn in{" "}
          <code>.env</code> ein (Vorlage: <code>.env.example</code>) und starte
          den Server neu. Bis dahin entstehen Produkte nur über{" "}
          <code>pnpm db:seed</code>.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-[1.2fr_1fr] gap-5">
      <section className="flex flex-col rounded-[var(--radius-card)] border border-line bg-card p-4 shadow-[var(--shadow-card)]">
        <div className="min-h-[340px] flex-1 space-y-3">
          {bubbles.length === 0 ? (
            <div>
              <p className="text-[13px] text-ink-faint">
                Beschreibe das Produkt in eigenen Worten. Was unklar bleibt,
                wird nachgefragt.
              </p>
              <div className="mt-3 space-y-1.5">
                {suggestions.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => send(suggestion)}
                    className="block w-full rounded-[var(--radius-chip)] border border-line px-3 py-2 text-left text-[12.5px] text-ink-soft hover:bg-line-softer"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            bubbles.map((bubble, index) => (
              <Message key={index} bubble={bubble} />
            ))
          )}

          {pending ? (
            <p className="text-[12.5px] text-ink-fainter">Einen Moment …</p>
          ) : null}
        </div>

        {error !== null ? (
          <p className="mt-3 rounded-[var(--radius-chip)] bg-bad-tint px-3 py-2 text-[12.5px] font-semibold text-bad-strong">
            {error}
          </p>
        ) : null}

        <form
          onSubmit={(event) => {
            event.preventDefault();
            send(draft);
          }}
          className="mt-3 flex gap-2"
        >
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Beschreibe dein Produkt …"
            disabled={pending}
            className="flex-1 rounded-[var(--radius-chip)] border border-line px-3 py-2 text-[13px] disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={pending || draft.trim() === ""}
            className="rounded-[var(--radius-button)] bg-accent px-4 py-2 text-[12.5px] font-semibold text-white disabled:opacity-50"
          >
            Senden
          </button>
        </form>
      </section>

      <section className="rounded-[var(--radius-card)] border border-line bg-card p-4 shadow-[var(--shadow-card)]">
        <h2 className="text-[14px] font-bold text-ink-strong">
          Produkt-Spezifikation
        </h2>

        <dl className="mt-3 space-y-2">
          {fields.map((field) => (
            <div key={field.label} className="grid grid-cols-[7rem_1fr] gap-2">
              <dt className="text-[12px] text-ink-faint">{field.label}</dt>
              <dd
                className={
                  field.value === null
                    ? "text-[12.5px] italic text-warn-strong"
                    : "text-[12.5px] text-ink-strong"
                }
              >
                {field.value ?? "noch offen"}
              </dd>
            </div>
          ))}
        </dl>

        {/*
          Absent until a complete, validated specification exists — never
          rendered as disabled-but-present, because a control here is either
          absent or it works.
        */}
        {spec !== null ? (
          <button
            type="button"
            onClick={create}
            disabled={pending}
            className="mt-4 w-full rounded-[var(--radius-button)] bg-accent px-4 py-2 text-[13px] font-semibold text-white shadow-[var(--shadow-accent)] hover:bg-accent-hover disabled:opacity-50"
          >
            Produkt anlegen
          </button>
        ) : (
          <p className="mt-4 text-[12px] leading-snug text-ink-fainter">
            Sobald alle Angaben geklärt sind, erscheint hier die vollständige
            Spezifikation und der Knopf zum Anlegen.
          </p>
        )}
      </section>
    </div>
  );
}

function Message({ bubble }: { bubble: Bubble }) {
  if (bubble.from === "user") {
    return (
      <p className="ml-auto max-w-[85%] rounded-[var(--radius-chip)] bg-accent-tint px-3 py-2 text-[13px] text-ink-strong">
        {bubble.text}
      </p>
    );
  }

  return (
    <p
      className={[
        "max-w-[85%] rounded-[var(--radius-chip)] px-3 py-2 text-[13px]",
        bubble.tone === "problem"
          ? "bg-warn-tint text-warn-strong"
          : "bg-line-softer text-ink-soft",
      ].join(" ")}
    >
      {bubble.text}
    </p>
  );
}
