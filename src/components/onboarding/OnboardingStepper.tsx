"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { skipOnboardingAction } from "@app/willkommen/actions";
import type { OnboardingView } from "@/lib/view/onboarding";

type Step = 1 | 2 | 3;

export function OnboardingStepper({ view }: { view: OnboardingView }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>(1);
  const downstreamMissing = view.credentials.filter(
    (credential) =>
      !credential.configured && credential.variable !== "ANTHROPIC_API_KEY",
  );
  const modelCredential = view.credentials.find(
    (credential) => credential.variable === "ANTHROPIC_API_KEY",
  );

  function next() {
    setStep((current) => (current === 1 ? 2 : 3));
  }

  function back() {
    setStep((current) => (current === 3 ? 2 : 1));
  }

  return (
    <div className="mx-auto mt-2 w-full max-w-[580px]">
      {/* The same position in words is right below. */}
      <div className="mb-6 flex gap-2" aria-hidden="true">
        {[1, 2, 3].map((position) => (
          <span
            key={position}
            className={[
              "h-[5px] flex-1 rounded-full",
              position <= step ? "bg-accent" : "bg-line",
            ].join(" ")}
          />
        ))}
      </div>

      <section className="rounded-[18px] border border-line-soft bg-card p-9 shadow-[var(--shadow-card)]">
        <p className="mb-2.5 text-[12px] font-bold uppercase tracking-[0.05em] text-accent">
          Schritt {step} von 3
        </p>

        {step === 1 ? <WelcomeStep view={view} /> : null}
        {step === 2 ? (
          <ConfigurationStep view={view} onRefresh={() => router.refresh()} />
        ) : null}
        {step === 3 ? (
          <ProductStep
            view={view}
            modelConsequence={modelCredential?.consequence ?? null}
            downstreamMissing={downstreamMissing.map(
              (credential) => credential.consequence,
            )}
          />
        ) : null}

        <div className="mt-8 flex items-center gap-3 border-t border-line-soft pt-5">
          {step > 1 ? (
            <button
              type="button"
              onClick={back}
              className="rounded-[var(--radius-button)] border border-line px-4 py-2 text-[12.5px] font-semibold text-ink-soft hover:bg-line-softer"
            >
              Zurück
            </button>
          ) : null}

          <form action={skipOnboardingAction} className="ml-auto">
            <button
              type="submit"
              className="px-2 py-2 text-[12.5px] font-semibold text-ink-faint hover:text-ink-strong"
            >
              Überspringen
            </button>
          </form>

          {step < 3 ? (
            <button
              type="button"
              onClick={next}
              className="rounded-[var(--radius-button)] bg-accent px-4 py-2 text-[12.5px] font-semibold text-white shadow-[var(--shadow-accent)] hover:bg-accent-hover"
            >
              Weiter
            </button>
          ) : null}
        </div>
      </section>
    </div>
  );
}

function WelcomeStep({ view }: { view: OnboardingView }) {
  return (
    <div>
      <h2 className="text-[24px] font-extrabold tracking-[-0.02em] text-ink-strong">
        Willkommen beim Preiswächter
      </h2>
      <p className="mt-3 text-[14px] leading-relaxed text-ink-faint">
        Hier beobachtest du nicht nur einen festen Artikel. Du beschreibst, was
        ein Angebot erfüllen muss — der Preiswächter sucht passende Produkte und
        fragt nach, wenn eine Zuordnung nicht sicher ist.
      </p>

      <ul className="mt-6 space-y-4">
        {view.features.map((feature) => (
          <li key={feature.title} className="flex items-start gap-3">
            <span className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[var(--radius-chip)] bg-accent-tint text-[15px] text-accent">
              {feature.icon}
            </span>
            <div>
              <div className="text-[13.5px] font-semibold text-ink-strong">
                {feature.title}
              </div>
              <p className="mt-0.5 text-[12.5px] leading-snug text-ink-faint">
                {feature.description}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ConfigurationStep({
  view,
  onRefresh,
}: {
  view: OnboardingView;
  onRefresh: () => void;
}) {
  return (
    <div>
      <h2 className="text-[24px] font-extrabold tracking-[-0.02em] text-ink-strong">
        Zugänge einordnen
      </h2>
      <p className="mt-3 text-[14px] leading-relaxed text-ink-faint">
        Die Werte selbst bleiben in <code>.env</code>, im Container in den
        Umgebungsvariablen des Stacks. Hier siehst du nur, ob ein nicht-leerer
        Wert vorhanden ist — nicht, ob ein Anbieter ihn akzeptiert.
      </p>

      <ul className="mt-5 divide-y divide-line-soft rounded-[var(--radius-card)] border border-line-soft">
        {view.credentials.map((credential) => (
          <li key={credential.variable} className="px-4 py-3">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-[13px] font-semibold text-ink-strong">
                  {credential.label}
                </div>
                <code className="mt-0.5 block text-[11px] text-ink-fainter">
                  {credential.variable} · {credential.maintainedIn}
                </code>
              </div>
              <span
                className={[
                  "shrink-0 rounded-[var(--radius-pill)] px-2 py-0.5 text-[11px] font-semibold",
                  credential.configured
                    ? "bg-good-tint text-good-strong"
                    : "bg-warn-tint text-warn-deep",
                ].join(" ")}
              >
                {credential.configured ? "hinterlegt" : "fehlt"}
              </span>
            </div>
            {!credential.configured ? (
              <p className="mt-1.5 text-[12px] leading-snug text-ink-faint">
                {credential.consequence}
              </p>
            ) : null}
          </li>
        ))}
      </ul>

      <div className="mt-4 rounded-[var(--radius-chip)] bg-line-softer px-3 py-2.5 text-[11.5px] leading-snug text-ink-faint">
        Damit eine Änderung gilt, muss die App in der Regel neu gestartet
        werden. Das erneute Lesen prüft nur die lokale Präsenz und ruft keinen
        Anbieter auf.
      </div>
      <button
        type="button"
        onClick={onRefresh}
        className="mt-3 rounded-[var(--radius-button)] border border-line px-3 py-2 text-[12px] font-semibold text-ink-soft hover:bg-line-softer"
      >
        Status erneut lesen
      </button>
    </div>
  );
}

function ProductStep({
  view,
  modelConsequence,
  downstreamMissing,
}: {
  view: OnboardingView;
  modelConsequence: string | null;
  downstreamMissing: string[];
}) {
  return (
    <div>
      <h2 className="text-[24px] font-extrabold tracking-[-0.02em] text-ink-strong">
        Erstes Produkt vorbereiten
      </h2>
      <p className="mt-3 text-[14px] leading-relaxed text-ink-faint">
        Starte mit einem Kategorie-Beispiel. Der Text landet nur im Eingabefeld
        des Definitionsdialogs — du kannst ihn ändern, bevor du ihn absendest.
      </p>

      {downstreamMissing.length > 0 ? (
        <ul className="mt-4 space-y-1.5 rounded-[var(--radius-chip)] bg-warn-tint px-3 py-2.5 text-[11.5px] leading-snug text-warn-deep">
          {downstreamMissing.map((consequence) => (
            <li key={consequence}>• {consequence}</li>
          ))}
        </ul>
      ) : null}

      {view.modelAvailable ? (
        <div className="mt-5 rounded-[var(--radius-card)] border border-accent-tint-border bg-accent-tint p-4">
          <div className="text-[13.5px] font-semibold text-ink-strong">
            Winterreifen in meiner Größe
          </div>
          <p className="mt-1 text-[12px] leading-snug text-ink-faint">
            205/55 R16, Continental oder Michelin, vier Stück und ein Ziel für
            den ganzen Satz.
          </p>
          <Link
            href={view.exampleHref}
            className="mt-4 inline-flex rounded-[var(--radius-button)] bg-accent px-4 py-2 text-[12.5px] font-semibold text-white shadow-[var(--shadow-accent)] hover:bg-accent-hover"
          >
            Beispiel im Dialog bearbeiten
          </Link>
        </div>
      ) : (
        <div className="mt-5 rounded-[var(--radius-card)] border border-warn-border bg-warn-tint p-4">
          <div className="text-[13.5px] font-semibold text-warn-deep">
            Produktdefinition noch nicht verfügbar
          </div>
          <p className="mt-1.5 text-[12px] leading-snug text-warn-deep">
            {modelConsequence ??
              "Ohne ANTHROPIC_API_KEY lässt sich kein Produkt definieren."}{" "}
            Hinterlege <code>ANTHROPIC_API_KEY</code> und starte die App neu.
          </p>
        </div>
      )}
    </div>
  );
}
