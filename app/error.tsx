"use client";

import { PageBody, PageHeader } from "@/components/shell/PageHeader";

/**
 * Whatever no screen anticipated.
 *
 * The screens catch their own failed reads and say what failed. This is for
 * the rest, which Next otherwise reports in English and without the shell. It
 * cannot say what happened: outside development the message is withheld from
 * the browser, and the identifier leads to it in the server's output.
 */
export default function UnexpectedError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  const digest =
    error instanceof Error && "digest" in error ? String(error.digest) : null;

  return (
    <>
      <PageHeader title="Unerwarteter Fehler" />
      <PageBody>
        <div
          role="alert"
          className="rounded-[var(--radius-card)] border border-bad-border bg-bad-tint px-5 py-4 text-bad-strong"
        >
          <p className="text-[13.5px] font-semibold">
            Diese Seite konnte nicht angezeigt werden.
          </p>
          <p className="mt-1 text-[12.5px]">
            Die Ursache steht in der Ausgabe des Servers
            {digest === null ? "" : ` unter der Kennung ${digest}`}.
          </p>
          <button
            type="button"
            onClick={retry}
            className="mt-3 rounded-[var(--radius-button)] border border-bad-border bg-card px-3 py-1.5 text-[12.5px] font-semibold"
          >
            Noch einmal versuchen
          </button>
        </div>
      </PageBody>
    </>
  );
}
