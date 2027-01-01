"use client";

import { useRouter } from "next/navigation";
import {
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";

import { saveSpecAction } from "@app/produkte/actions";
import { createFromFormAction } from "@app/produkte/neu/actions";
import { buttonClass, QUIET_BUTTON } from "@/components/ui/button";
import { useToast } from "@/components/ui/Toast";
import type { Refusal } from "@/lib/refusal";
import type { SpecForm as Values } from "@/lib/spec-form";
import { countSearches } from "@/lib/ui/searches";
import { settle } from "@/lib/ui/settle";
import { countOf } from "@/lib/ui/text";
import type { SpecFormFacts } from "@/lib/view/spec-form";

const linesOf = (text: string) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");

/**
 * Everything about a product, to type in, to correct and to adjust what the
 * chat has proposed.
 *
 * What it says is checked on the server. A refusal names the fields it is
 * about, and what was typed stays: retyping a refused form is how people give
 * up on it.
 */
export function SpecForm({
  initial,
  productId,
  facts: { checkableAttributes, searchesLeft, assistantReady },
}: {
  initial: Values;
  /** Null for a product that does not exist yet. */
  productId: number | null;
  facts: SpecFormFacts;
}) {
  const [form, setForm] = useState(initial);
  // The query follows the title until somebody writes one of their own.
  const [ownQueries, setOwnQueries] = useState(
    initial.searchQueries !== initial.title,
  );
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const toast = useToast();
  const element = useRef<HTMLFormElement>(null);

  // On a phone the marked field is usually far off the screen.
  useEffect(() => {
    if (refusal === null) return;
    element.current
      ?.querySelector<HTMLElement>('[aria-invalid="true"]')
      ?.focus();
  }, [refusal]);

  const set = <K extends keyof Values>(key: K, value: Values[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  /** Marked when the refusal is about this field, or about a part of it. */
  const invalid = (path: string) =>
    refusal?.fieldPaths.some(
      (named) => named === path || named.startsWith(`${path}.`),
    ) ?? false;

  /** What a text field needs, whichever kind it is. */
  const text = (key: TextKey, path: string = key) => ({
    value: form[key],
    invalid: invalid(path),
    onChange: (value: string) => set(key, value),
  });
  const check = (key: CheckKey) => ({
    checked: form[key],
    onChange: (value: boolean) => set(key, value),
  });

  function setTitle(title: string): void {
    setForm((current) => ({
      ...current,
      title,
      ...(ownQueries ? {} : { searchQueries: title }),
    }));
  }

  function save(): void {
    setRefusal(null);
    startTransition(async () => {
      const result =
        productId === null
          ? await settle(createFromFormAction(form))
          : await settle(saveSpecAction(productId, form));
      if (!result.ok) {
        setRefusal(result);
        return;
      }
      if (productId !== null) toast({ message: "Gespeichert" });
      const id = "productId" in result ? result.productId : productId;
      // A transition of its own, so the button stays locked until the new
      // screen is there: a second click would create a second product.
      startTransition(() => router.push(`/produkte/${id}`));
    });
  }

  const several = Number(form.quantity) > 1;
  const tellsApart =
    [form.mustInclude, form.mustIncludeAny, form.requiredAttributes].some(
      (entries) => linesOf(entries).length > 0,
    ) ||
    (form.mustMatchBrand && linesOf(form.brandAllowlist).length > 0);
  const searches = countSearches(linesOf(form.searchQueries).length, {
    ebay: form.ebay,
    classifieds: form.classifieds,
    stores: form.stores,
  });

  return (
    <form
      ref={element}
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
      className="max-w-2xl space-y-5"
    >
      <Section title="Was suchst du?">
        {productId === null ? (
          <Choice
            label="Gesucht wird"
            value={form.type}
            onChange={(type) => set("type", type)}
            options={[
              {
                value: "category",
                label: "Eine Produktart",
                about: "Die App findet passende Modelle und vergleicht sie.",
              },
              {
                value: "concrete",
                label: "Ein bestimmtes Modell",
                about: "Die App sucht den besten Preis dafür.",
              },
            ]}
          />
        ) : null}
        <TextField
          label="Titel"
          {...text("title")}
          onChange={setTitle}
          placeholder={
            form.type === "category" ? "Kühlschrank 60 cm" : "Sony WH-1000XM5"
          }
        />
        <TextField
          label="Produktart"
          {...text("category")}
          placeholder={form.type === "category" ? "Kühlschrank" : "Kopfhörer"}
        />
        <ListField
          label="Worauf es ankommt"
          hint="In eigenen Worten. Das liest die KI-Hilfe, wenn sie Angebote beurteilt."
          {...text("notes")}
          placeholder="Freistehend, mit Gefrierfach. Kein Einbaugerät."
        />
      </Section>

      <Section title="Preis">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField
            label="Preisziel"
            hint="Ab diesem Preis kommt eine Nachricht. Leer: nur beobachten."
            {...text("targetAmount", "priceThreshold")}
            unit={form.currency === "EUR" ? "€" : form.currency}
            inputMode="decimal"
            placeholder="480"
          />
          <TextField
            label="Menge"
            {...text("quantity")}
            unit="Stück"
            inputMode="numeric"
          />
        </div>
        {several ? (
          <Choice
            label="Das Preisziel gilt"
            value={form.targetScope}
            onChange={(scope) => set("targetScope", scope)}
            options={[
              { value: "total", label: `für alle ${form.quantity} zusammen` },
              { value: "per_unit", label: "pro Stück" },
            ]}
          />
        ) : null}
        <Choice
          label="Zustand"
          value={form.condition}
          onChange={(condition) => set("condition", condition)}
          options={[
            { value: "new", label: "Neu" },
            { value: "used", label: "Gebraucht" },
            { value: "any", label: "Beides" },
          ]}
        />
        {form.condition === "any" ? (
          <TextField
            label="Gebraucht höchstens"
            hint="Teureres Gebrauchtes fällt weg. Leer: keine Grenze."
            {...text("usedMaxPrice")}
            unit={form.currency === "EUR" ? "€" : form.currency}
            inputMode="decimal"
          />
        ) : null}
      </Section>

      <Section
        title="Woran ist das Richtige zu erkennen?"
        about="Pro Zeile ein Eintrag oder mit Komma getrennt. Groß und klein, Bindestriche und Leerzeichen sind egal."
      >
        {tellsApart || assistantReady ? null : (
          <div className="rounded-[var(--radius-chip)] bg-warn-tint px-3 py-2 text-[12.5px] leading-snug text-warn-deep">
            Ohne ein Wort, ein Maß oder feste Marken kann die App nichts
            unterscheiden und fragt bei jedem Angebot nach.
            {form.type === "concrete" && form.title.trim() !== "" ? (
              <button
                type="button"
                onClick={() =>
                  set(
                    "mustInclude",
                    form.title
                      .split(/\s+/)
                      .filter((word) => /[\p{L}\d]/u.test(word))
                      .join("\n"),
                  )
                }
                className="mt-1 block font-semibold underline underline-offset-2"
              >
                Alle Wörter aus dem Titel verlangen
              </button>
            ) : null}
          </div>
        )}
        <ListField
          label="Muss im Titel stehen"
          hint="Fehlt eins davon, fällt das Angebot weg. Mehrere Möglichkeiten gehen in einem Eintrag: PC oder Rechner."
          {...text("mustInclude", "matchRules.mustInclude")}
          placeholder={form.type === "concrete" ? "WH-1000XM5" : ""}
        />
        <ListField
          label="Eins davon im Titel"
          hint="Für alles, was jeder Händler anders nennt."
          {...text("mustIncludeAny", "matchRules.mustIncludeAny")}
          placeholder={
            form.type === "category"
              ? "Kühlschrank\nKühl-Gefrier-Kombination"
              : ""
          }
        />
        <ListField
          label="Darf nicht im Titel stehen"
          hint="Zubehör, Ersatzteile und Defektes fallen ohnehin weg."
          {...text("mustExclude", "matchRules.mustExclude")}
        />
        <ListField
          label="Marken"
          hint={
            form.mustMatchBrand
              ? "Alle anderen fallen weg."
              : "Sie zählen bei der Empfehlung mehr als andere."
          }
          {...text("brandAllowlist")}
        />
        <CheckField label="Nur diese Marken" {...check("mustMatchBrand")} />
        <ListField
          label="Maße und Merkmale"
          hint={
            <>
              Pro Zeile „Merkmal: Wert“. Prüfen lässt sich:
              {checkableAttributes.map((line) => (
                <span key={line} className="block">
                  · {line}
                </span>
              ))}
            </>
          }
          {...text("requiredAttributes")}
          placeholder="Breite: 60 cm"
        />
        <details>
          <summary className="cursor-pointer text-[12.5px] font-semibold text-accent hover:underline">
            Selten gebraucht
          </summary>
          <div className="mt-3 space-y-4">
            <ListField
              label="Nicht bei diesen Händlern"
              {...text("excludeMerchants", "matchRules.excludeMerchants")}
            />
            <ListField
              label="Weitere Merkmale"
              hint="Pro Zeile „Merkmal: Wert“. Liest nur die KI-Hilfe."
              {...text("optionalAttributes")}
            />
          </div>
        </details>
      </Section>

      <Section title="Wo wird gesucht?">
        <ListField
          label="Suchanfragen bei Google Shopping"
          hint="So, wie du sie dort eintippen würdest. Jede kostet pro Suchlauf eine Suche."
          {...text("searchQueries")}
          onChange={(value) => {
            setOwnQueries(true);
            set("searchQueries", value);
          }}
        />
        <div className="space-y-2">
          <CheckField
            label="eBay"
            about="Gebrauchtes und Neues mit Zustand, Verkäufer und Versand"
            {...check("ebay")}
          />
          <CheckField
            label="Kleinanzeigen"
            about="Private Anzeigen mit Link, etwa jede zweite mit Preis"
            {...check("classifieds")}
          />
          <CheckField
            label="Alle Händler zum besten Treffer"
            about="Mit Versandkosten und Links direkt in die Shops"
            {...check("stores")}
          />
        </div>
        {form.ebay || form.classifieds ? (
          <TextField
            label="Suchworte für Gebrauchtes"
            hint="Für eBay und Kleinanzeigen, höchstens vier Wörter. Leer: die erste Suchanfrage."
            {...text("usedQuery")}
          />
        ) : null}
        <p className="text-[12.5px] font-medium text-ink-soft">
          Macht {countOf(searches, "Suche", "Suchen")} pro Suchlauf
          {searchesLeft === null ? "" : `, ${searchesLeft} sind übrig`}.
        </p>
      </Section>

      <Section
        title="Preis oder Qualität?"
        about="Das ordnet die Angebote und bestimmt die Empfehlung. Gemeldet wird immer nach dem Preis."
      >
        <Choice
          label="Bei der Empfehlung zählt"
          value={form.priority}
          onChange={(priority) => set("priority", priority)}
          options={[
            { value: "price", label: "Nur der Preis" },
            { value: "balanced", label: "Ausgewogen" },
            { value: "quality", label: "Qualität zuerst" },
          ]}
        />
        <TextField
          label="Mindestens so gut bewertet"
          hint="Schlechteres fällt weg, Unbewertetes bleibt. Leer: keine Grenze."
          {...text("minRating", "quality.minRating")}
          unit="Sterne"
          inputMode="decimal"
          placeholder="4"
        />
      </Section>

      {refusal === null ? null : (
        <p
          role="alert"
          className="rounded-[var(--radius-chip)] bg-bad-tint px-3 py-2 text-[13px] font-semibold text-bad-strong"
        >
          {refusal.message}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button
          type="submit"
          disabled={pending}
          className={buttonClass("primary")}
        >
          {productId === null ? "Anlegen und suchen" : "Speichern"}
        </button>
        {productId === null ? null : (
          <button
            type="button"
            disabled={pending}
            onClick={() => router.push(`/produkte/${productId}`)}
            className={QUIET_BUTTON}
          >
            Abbrechen
          </button>
        )}
        <p className="text-[12px] text-ink-faint">
          {productId === null
            ? `Sucht gleich danach, das kostet ${countOf(searches, "Suche", "Suchen")}.`
            : "Neue Regeln gelten sofort, auch für schon Gefundenes."}
        </p>
      </div>
    </form>
  );
}

type KeysOf<T> = {
  [K in keyof Values]: Values[K] extends T ? K : never;
}[keyof Values];
type CheckKey = KeysOf<boolean>;
/** Without the choices, whose value is one of a few. */
type TextKey = {
  [K in KeysOf<string>]: string extends Values[K] ? K : never;
}[KeysOf<string>];

// ---------------------------------------------------------------------------
// Pieces
// ---------------------------------------------------------------------------

function Section({
  title,
  about,
  children,
}: {
  title: string;
  about?: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-[var(--radius-card)] border border-line bg-card px-4 py-4 shadow-[var(--shadow-card)] md:px-5">
      <h2 className="text-[14px] font-bold tracking-tight text-ink-strong">
        {title}
      </h2>
      {about === undefined ? null : (
        <p className="mt-0.5 text-[12px] leading-snug text-ink-faint">
          {about}
        </p>
      )}
      <div className="mt-3.5 space-y-4">{children}</div>
    </section>
  );
}

const LABEL = "text-[12.5px] font-semibold text-ink-strong";
const HINT = "mt-1 text-[11.5px] leading-snug text-ink-faint";
/** Sixteen pixels, or a phone zooms into the field and stays there. */
const INPUT =
  "w-full rounded-[var(--radius-chip)] border bg-card px-2.5 text-[13px] text-ink-strong outline-none placeholder:text-ink-fainter focus:border-accent";
const borderOf = (invalid: boolean) =>
  invalid ? "border-bad" : "border-line-strong";

interface FieldProps {
  label: string;
  hint?: ReactNode;
  value: string;
  invalid: boolean;
  onChange: (value: string) => void;
  placeholder?: string;
}

function TextField({
  label,
  hint,
  value,
  invalid,
  onChange,
  placeholder,
  unit,
  inputMode,
}: FieldProps & { unit?: string; inputMode?: "decimal" | "numeric" }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      <div className="mt-1 flex items-center gap-2">
        <input
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          inputMode={inputMode}
          aria-invalid={invalid}
          aria-describedby={hint === undefined ? undefined : `${id}-hint`}
          className={`min-h-10 md:min-h-9 ${INPUT} ${borderOf(invalid)} ${
            unit === undefined ? "" : "tabular max-w-32"
          }`}
        />
        {unit === undefined ? null : (
          <span className="text-[12.5px] text-ink-faint">{unit}</span>
        )}
      </div>
      {hint === undefined ? null : (
        <p id={`${id}-hint`} className={HINT}>
          {hint}
        </p>
      )}
    </div>
  );
}

function ListField({
  label,
  hint,
  value,
  invalid,
  onChange,
  placeholder,
}: FieldProps) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      <textarea
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        // One line more than there is, to show that another one is possible.
        rows={Math.min(8, Math.max(2, value.split("\n").length + 1))}
        placeholder={placeholder}
        aria-invalid={invalid}
        aria-describedby={hint === undefined ? undefined : `${id}-hint`}
        className={`mt-1 block py-2 ${INPUT} ${borderOf(invalid)}`}
      />
      {hint === undefined ? null : (
        <p id={`${id}-hint`} className={HINT}>
          {hint}
        </p>
      )}
    </div>
  );
}

function CheckField({
  label,
  about,
  checked,
  onChange,
}: {
  label: string;
  about?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5 py-1">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 size-4 shrink-0 accent-[var(--color-accent)]"
      />
      <span className="text-[12.5px] leading-snug text-ink-strong">
        {label}
        {about === undefined ? null : (
          <span className="block text-[11.5px] text-ink-faint">{about}</span>
        )}
      </span>
    </label>
  );
}

function Choice<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: readonly { value: T; label: string; about?: string }[];
}) {
  const name = useId();
  return (
    <fieldset>
      <legend className={LABEL}>{label}</legend>
      <div className="mt-1.5 flex flex-wrap gap-2">
        {options.map((option) => (
          <label
            key={option.value}
            className={[
              "flex cursor-pointer items-start gap-2 rounded-[var(--radius-chip)] border px-3 py-2 text-[12.5px] leading-snug",
              option.about === undefined ? "" : "flex-1 basis-56",
              option.value === value
                ? "border-accent-tint-border bg-accent-tint"
                : "border-line-strong hover:bg-line-softer",
            ].join(" ")}
          >
            <input
              type="radio"
              name={name}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
              className="mt-0.5 accent-[var(--color-accent)]"
            />
            <span className="font-medium text-ink-strong">
              {option.label}
              {option.about === undefined ? null : (
                <span className="block text-[11.5px] font-normal text-ink-faint">
                  {option.about}
                </span>
              )}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
