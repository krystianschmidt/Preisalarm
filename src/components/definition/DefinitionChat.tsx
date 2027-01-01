"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  createFromSpecAction,
  sendDefinitionMessage,
} from "@app/produkte/neu/actions";
import { SpecForm } from "@/components/spec/SpecForm";
import { buttonClass, QUIET_BUTTON } from "@/components/ui/button";
import type { Transcript } from "@/lib/llm/transcript";
import type { ProductSpec } from "@/lib/spec";
import type { SpecForm as SpecFormValues } from "@/lib/spec-form";
import { settle } from "@/lib/ui/settle";
import type { SpecEntry } from "@/lib/view/spec-entries";
import type { SpecFormFacts } from "@/lib/view/spec-form";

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
  problem?: boolean;
}

interface Proposal {
  spec: ProductSpec;
  fields: SpecEntry[];
  form: SpecFormValues;
}

export function DefinitionChat({
  suggestions,
  openFields,
  facts,
  initialDraft = "",
}: {
  suggestions: readonly string[];
  /** What the panel promises while there is no specification. */
  openFields: readonly string[];
  /** For adjusting a proposal by hand. */
  facts: SpecFormFacts;
  initialDraft?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const [transcript, setTranscript] = useState<Transcript>([]);
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  // Said, but not answered yet — and so not part of the conversation yet.
  const [sending, setSending] = useState<string | null>(null);
  // A route may prepare text, but only `send` can spend a model request.
  const [draft, setDraft] = useState(initialDraft);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [adjusting, setAdjusting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function send(text: string) {
    const said = text.trim();
    if (said === "" || pending) return;

    setError(null);
    setDraft("");
    setSending(said);

    startTransition(async () => {
      const turn = await settle(sendDefinitionMessage(transcript, said));
      setSending(null);

      if (!("transcript" in turn)) {
        // Nothing came of it, so nothing has changed: the words go back where
        // they can be sent again.
        setDraft(said);
        setError(turn.message);
        return;
      }

      setTranscript(turn.transcript);
      setBubbles((current) => [
        ...current,
        { from: "user", text: said },
        {
          from: "assistant",
          text: turn.message,
          problem: turn.kind === "rejected",
        },
      ]);
      // Anything but a new specification reopens what the last one settled.
      // Left standing, it could be created although it was just talked over.
      setProposal(turn.kind === "spec" ? turn : null);
    });
  }

  function create() {
    if (proposal === null || pending) return;
    setError(null);

    startTransition(async () => {
      const result = await settle(createFromSpecAction(proposal.spec));
      if (!result.ok) {
        setError(result.message);
        return;
      }
      // A transition of its own, so the button stays locked until the new
      // screen is there: a second click would create a second product.
      startTransition(() => {
        router.push(`/produkte/${result.productId}`);
      });
    });
  }

  if (adjusting && proposal !== null) {
    return (
      <>
        <button
          type="button"
          onClick={() => setAdjusting(false)}
          className={`mb-2 ${QUIET_BUTTON}`}
        >
          ← Zurück zum Gespräch
        </button>
        <SpecForm initial={proposal.form} productId={null} facts={facts} />
      </>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-5 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      <section className="flex flex-col rounded-[var(--radius-card)] border border-line bg-card p-4 shadow-[var(--shadow-card)]">
        <div
          role="log"
          aria-label="Gespräch"
          className="min-h-[200px] flex-1 space-y-3 md:min-h-[340px]"
        >
          {bubbles.length === 0 && sending === null ? (
            <div>
              <p className="text-[13px] text-ink-faint">
                Beschreibe in eigenen Worten, was du suchst und worauf es dir
                ankommt. Was unklar bleibt, wird nachgefragt.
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

          {sending === null ? null : (
            <>
              <Message bubble={{ from: "user", text: sending }} />
              <p className="text-[12.5px] text-ink-fainter">Einen Moment …</p>
            </>
          )}
        </div>

        {error !== null ? (
          <p
            role="alert"
            className="mt-3 rounded-[var(--radius-chip)] bg-bad-tint px-3 py-2 text-[12.5px] font-semibold text-bad-strong"
          >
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
          {/* Read-only instead of disabled while waiting: a disabled field
              loses the focus, and the next answer is typed right here. */}
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Beschreibe dein Produkt …"
            aria-label="Nachricht"
            readOnly={pending}
            className="min-w-0 flex-1 rounded-[var(--radius-chip)] border border-line-strong px-3 py-2 text-[16px] read-only:opacity-50 md:text-[13px]"
          />
          <button
            type="submit"
            disabled={pending || draft.trim() === ""}
            className={buttonClass("primary")}
          >
            Senden
          </button>
        </form>
      </section>

      {/* On a phone an empty panel is only something to scroll past. */}
      <section
        className={`rounded-[var(--radius-card)] border border-line bg-card p-4 shadow-[var(--shadow-card)] ${
          proposal === null ? "hidden md:block" : ""
        }`}
      >
        <h2 className="text-[14px] font-bold text-ink-strong">
          Danach wird gesucht
        </h2>

        <dl className="mt-3 space-y-2">
          {proposal === null
            ? openFields.map((label) => (
                <PanelRow key={label} label={label}>
                  <span className="italic text-warn-deep">noch offen</span>
                </PanelRow>
              ))
            : proposal.fields.map(({ label, value, note }, index) => (
                <PanelRow key={index} label={label}>
                  {value}
                  {note === undefined ? null : (
                    <span className="block text-[11px] text-ink-faint">
                      {note}
                    </span>
                  )}
                </PanelRow>
              ))}
        </dl>

        {/*
          Absent until a complete, validated specification exists — never
          rendered as disabled-but-present, because a control here is either
          absent or it works.
        */}
        {proposal !== null ? (
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={create}
              disabled={pending}
              className={`flex-1 ${buttonClass("primary")}`}
            >
              Anlegen und suchen
            </button>
            <button
              type="button"
              onClick={() => setAdjusting(true)}
              disabled={pending}
              className={buttonClass("secondary")}
            >
              Anpassen
            </button>
          </div>
        ) : (
          <p className="mt-4 text-[12px] leading-snug text-ink-faint">
            Sobald das Wesentliche klar ist, steht hier alles zum Prüfen.
          </p>
        )}
      </section>
    </div>
  );
}

function PanelRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-2">
      <dt className="text-[12px] text-ink-faint">{label}</dt>
      <dd className="text-[12.5px] wrap-anywhere text-ink-strong">
        {children}
      </dd>
    </div>
  );
}

function Message({ bubble }: { bubble: Bubble }) {
  if (bubble.from === "user") {
    return (
      <p className="ml-auto max-w-[85%] rounded-[var(--radius-chip)] bg-accent-tint px-3 py-2 text-[13px] wrap-anywhere text-ink-strong">
        {bubble.text}
      </p>
    );
  }

  return (
    <p
      className={[
        // The model may answer in several lines.
        "max-w-[85%] whitespace-pre-line wrap-anywhere rounded-[var(--radius-chip)] px-3 py-2 text-[13px]",
        bubble.problem
          ? "bg-warn-tint text-warn-deep"
          : "bg-line-softer text-ink-soft",
      ].join(" ")}
    >
      {bubble.text}
    </p>
  );
}
