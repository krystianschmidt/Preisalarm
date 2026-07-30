"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { saveSpecAction } from "@app/produkte/actions";
import { useToast } from "@/components/ui/Toast";
import type { SpecEditView } from "@/lib/view/detail";

/**
 * Editing the specification itself.
 *
 * This exists because the review queue asks a question — „die Spezifikation
 * unterscheidet nichts" — whose only useful action used to lead to a screen
 * where the price target was the only thing that could change. The entry then
 * stayed open forever.
 *
 * Two things here are load-bearing rather than decorative:
 *
 * - **The type is shown and not offered.** It selects which of the other
 *   fields mean anything, so changing it would make the accumulated price
 *   history the answer to a different question. A control is either absent or
 *   it works; a disabled-looking one that gets refused on save is neither.
 * - **The consequence is stated before saving.** Changing what the filter
 *   reads discards the product's recorded decisions, which is what makes the
 *   sharpening apply to offers already seen — and what brings answered
 *   questions back. The user is choosing that, so they are told.
 */
export function SpecEditor({
  productId,
  initial,
  startOpen = false,
}: {
  productId: number;
  initial: SpecEditView;
  /**
   * Opened by the review queue's specification question, which links here with
   * `?bearbeiten=1`. Landing on a collapsed card would make the queue's action
   * technically correct and practically another dead end — the user arrives to
   * settle a question and has to find the control first.
   */
  startOpen?: boolean;
}) {
  const [open, setOpen] = useState(startOpen);
  const [form, setForm] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const toast = useToast();

  function set<K extends keyof SpecEditView>(
    key: K,
    value: SpecEditView[K],
  ): void {
    setForm((current) => ({ ...current, [key]: value }));
  }

  /**
   * Whether saving would discard the product's recorded decisions.
   *
   * Mirrors `FILTER_VISIBLE_FIELDS` in `src/lib/spec.ts`. The server decides
   * the truth; this only warns, and over-warning costs a sentence while
   * under-warning would surprise the user with a refilled review queue and no
   * stated cause.
   */
  const invalidates =
    form.requiredAttributes !== initial.requiredAttributes ||
    form.brandAllowlist !== initial.brandAllowlist ||
    form.condition !== initial.condition ||
    form.quantity !== initial.quantity ||
    form.mustInclude !== initial.mustInclude ||
    form.mustMatchBrand !== initial.mustMatchBrand;

  const dirty =
    invalidates ||
    form.title !== initial.title ||
    form.category !== initial.category ||
    form.optionalAttributes !== initial.optionalAttributes ||
    form.searchQueries !== initial.searchQueries;

  /** A total-scope target keeps its number while its meaning moves with this. */
  const quantityRelabelsTarget =
    form.quantity !== initial.quantity &&
    initial.thresholdScope === "total" &&
    initial.thresholdFormatted !== null;

  function save(): void {
    setError(null);
    startTransition(async () => {
      const result = await saveSpecAction(productId, {
        title: form.title,
        category: form.category,
        requiredAttributes: form.requiredAttributes,
        optionalAttributes: form.optionalAttributes,
        brandAllowlist: form.brandAllowlist,
        quantity: String(form.quantity),
        condition: form.condition,
        searchQueries: form.searchQueries,
        mustInclude: form.mustInclude,
        ...(form.mustMatchBrand ? { mustMatchBrand: "1" } : {}),
      });

      if (!result.ok) {
        // The entered values stay on screen: retyping a rejected form is how
        // people give up on correcting a product.
        setError(result.message);
        return;
      }

      router.refresh();
      setOpen(false);
      toast({ message: "Spezifikation gespeichert" });
    });
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-3 w-full rounded-[var(--radius-button)] border border-line px-3 py-1.5 text-[12.5px] font-semibold text-ink-soft hover:bg-line-softer"
      >
        Spezifikation bearbeiten
      </button>
    );
  }

  return (
    <div className="mt-3 space-y-3 border-t border-line-soft pt-3">
      <div className="flex items-center justify-between">
        <span className="text-[12px] text-ink-faint">Typ</span>
        <span className="text-[12.5px] text-ink-strong">
          {form.typeLabel}{" "}
          <span className="text-ink-fainter">(nicht änderbar)</span>
        </span>
      </div>

      <Field label="Titel">
        <input
          value={form.title}
          onChange={(event) => set("title", event.target.value)}
          className={INPUT}
        />
      </Field>

      <Field label="Kategorie">
        <input
          value={form.category}
          onChange={(event) => set("category", event.target.value)}
          className={INPUT}
        />
      </Field>

      <Field
        label="Pflichtmerkmale"
        hint={`Je Zeile merkmal=wert. Prüfbar: ${form.checkableKeys.join(", ")}. Ein anderes Merkmal würde bei jedem Angebot nachfragen, ohne dass eine Antwort hilft.`}
      >
        <textarea
          value={form.requiredAttributes}
          onChange={(event) => set("requiredAttributes", event.target.value)}
          rows={3}
          placeholder="size=205/55 R16"
          className={INPUT}
        />
      </Field>

      <Field label="Weitere Merkmale" hint="Beschreibend, nicht geprüft.">
        <textarea
          value={form.optionalAttributes}
          onChange={(event) => set("optionalAttributes", event.target.value)}
          rows={2}
          className={INPUT}
        />
      </Field>

      <Field label="Marken" hint="Komma-getrennt.">
        <input
          value={form.brandAllowlist}
          onChange={(event) => set("brandAllowlist", event.target.value)}
          placeholder="Continental, Michelin"
          className={INPUT}
        />
      </Field>

      <Field label="Nur diese Marken zulassen">
        <input
          type="checkbox"
          checked={form.mustMatchBrand}
          onChange={(event) => set("mustMatchBrand", event.target.checked)}
          className="h-4 w-4 accent-[var(--color-accent)]"
        />
      </Field>

      <Field
        label="Pflichtbegriffe"
        hint="Komma-getrennt. Müssen im Titel stehen."
      >
        <input
          value={form.mustInclude}
          onChange={(event) => set("mustInclude", event.target.value)}
          placeholder="205/55, R16"
          className={INPUT}
        />
      </Field>

      <Field label="Menge">
        <input
          value={String(form.quantity)}
          onChange={(event) =>
            set("quantity", Number.parseInt(event.target.value, 10) || 0)
          }
          inputMode="numeric"
          className={`${INPUT} w-20`}
        />
      </Field>

      {quantityRelabelsTarget ? (
        <p className="rounded-[var(--radius-chip)] bg-warn-tint px-2.5 py-1.5 text-[11.5px] leading-snug text-warn-deep">
          Das Preisziel {initial.thresholdFormatted} gilt für die gesamte Menge.
          Mit {form.quantity} statt {initial.quantity} Stück bleibt die Zahl
          gleich und meint etwas anderes — Ziel danach prüfen.
        </p>
      ) : null}

      <Field label="Zustand">
        <select
          value={form.condition}
          onChange={(event) =>
            set("condition", event.target.value as SpecEditView["condition"])
          }
          className={INPUT}
        >
          <option value="new">Neu</option>
          <option value="used">Gebraucht</option>
          <option value="any">Egal</option>
        </select>
      </Field>

      <Field
        label="Suchanfragen"
        hint="Eine pro Zeile. Jede kostet bei jedem Lauf eine Suche."
      >
        <textarea
          value={form.searchQueries}
          onChange={(event) => set("searchQueries", event.target.value)}
          rows={3}
          className={INPUT}
        />
      </Field>

      {invalidates ? (
        <p className="rounded-[var(--radius-chip)] bg-warn-tint px-2.5 py-1.5 text-[11.5px] leading-snug text-warn-deep">
          Bisherige Treffer-Entscheidungen werden verworfen — nur so gilt die
          Änderung auch für Angebote, die schon bewertet wurden. Bereits
          beantwortete Fragen können dadurch erneut auftauchen.
        </p>
      ) : null}

      {error !== null ? (
        <p className="rounded-[var(--radius-chip)] bg-bad-tint px-2.5 py-1.5 text-[12px] text-bad-strong">
          {error}
        </p>
      ) : null}

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={save}
          disabled={pending || !dirty}
          className="rounded-[var(--radius-button)] bg-accent px-3 py-1.5 text-[12.5px] font-semibold text-white disabled:opacity-40"
        >
          Speichern
        </button>
        <button
          type="button"
          onClick={() => {
            setForm(initial);
            setError(null);
            setOpen(false);
          }}
          disabled={pending}
          className="text-[12px] text-ink-faint underline hover:text-ink-soft disabled:opacity-40"
        >
          Abbrechen
        </button>
      </div>
    </div>
  );
}

const INPUT =
  "mt-1 w-full rounded-[var(--radius-chip)] border border-line px-2 py-1.5 text-[12.5px] outline-none focus:border-accent-tint-border";

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="text-[12px] text-ink-faint">{label}</span>
      {children}
      {hint !== undefined ? (
        <span className="mt-0.5 block text-[11px] leading-snug text-ink-fainter">
          {hint}
        </span>
      ) : null}
    </label>
  );
}
