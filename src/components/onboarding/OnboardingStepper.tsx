"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { skipOnboardingAction } from "@app/willkommen/actions";
import { buttonClass } from "@/components/ui/button";
import type { OnboardingView } from "@/lib/view/onboarding";

type Step = 1 | 2 | 3;

export function OnboardingStepper({ view }: { view: OnboardingView }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>(1);
  const downstreamMissing = view.credentials.filter(
    (credential) => !credential.configured && !credential.optional,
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
        Du sagst, was du suchst und was es kosten darf. Der Preiswächter schaut
        regelmäßig nach, empfiehlt etwas und meldet sich, wenn der Preis stimmt.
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
                    : credential.optional
                      ? "bg-line-softer text-ink-soft"
                      : "bg-warn-tint text-warn-deep",
                ].join(" ")}
              >
                {credential.configured
                  ? "hinterlegt"
                  : credential.optional
                    ? "freiwillig"
                    : "fehlt"}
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
  downstreamMissing,
}: {
  view: OnboardingView;
  downstreamMissing: string[];
}) {
  return (
    <div>
      <h2 className="text-[24px] font-extrabold tracking-[-0.02em] text-ink-strong">
        Erstes Produkt anlegen
      </h2>
      <p className="mt-3 text-[14px] leading-relaxed text-ink-faint">
        {view.modelAvailable
          ? "Beschreib im Gespräch, was du suchst, oder füll alles selbst aus. Der Text des Beispiels steht nur im Eingabefeld, du kannst ihn vorher ändern."
          : "Füll aus, was du suchst. Titel, Preis und ein Wort, das im Angebot stehen muss, genügen für den Anfang."}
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
            className={`mt-4 ${buttonClass("primary")}`}
          >
            Beispiel im Gespräch ansehen
          </Link>
        </div>
      ) : null}

      <Link
        href={view.formHref}
        className={`mt-5 ${buttonClass(view.modelAvailable ? "secondary" : "primary")}`}
      >
        Selbst ausfüllen
      </Link>
    </div>
  );
}
