"use client";

import { useState, useSyncExternalStore } from "react";

import {
  saveAppAddressAction,
  saveQuietHoursAction,
} from "@app/einstellungen/actions";
import { Switch } from "@/components/ui/Switch";
import { buttonClass, QUIET_BUTTON } from "@/components/ui/button";
import { useAction } from "@/components/ui/useAction";
import type { QuietHours } from "@/lib/notify/quiet";

const HINT = "mt-1 text-[12px] leading-snug text-ink-faint";

/** Where the hours start when somebody switches them on. */
const NIGHT: QuietHours = { from: "22:00", to: "07:00" };

const ENDS = [
  { end: "from", word: "von", name: "Anfang der Ruhezeit" },
  { end: "to", word: "bis", name: "Ende der Ruhezeit" },
] as const;

/**
 * The hours in which no message arrives.
 *
 * Give it a `key` made of the stored hours, so that it starts afresh with what
 * was saved.
 */
export function QuietHoursSettings({ stored }: { stored: QuietHours | null }) {
  const [hours, setHours] = useState(stored ?? NIGHT);
  const { pending, run } = useAction();

  const save = (next: QuietHours | null, done: string) =>
    run(
      () => saveQuietHoursAction(next),
      done,
      () => saveQuietHoursAction(stored),
    );

  return (
    <div>
      <Switch
        label="Ruhezeit"
        checked={stored !== null}
        disabled={pending}
        onChange={(checked) =>
          save(
            checked ? hours : null,
            checked ? "Ruhezeit eingeschaltet" : "Ruhezeit ausgeschaltet",
          )
        }
      />

      {stored === null ? null : (
        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[12.5px] text-ink-soft">
          {ENDS.map(({ end, word, name }) => (
            <span key={end} className="flex items-center gap-2">
              {word}
              <input
                type="time"
                required
                value={hours[end]}
                aria-label={name}
                onChange={(event) =>
                  setHours({ ...hours, [end]: event.target.value })
                }
                className="tabular min-h-10 rounded-[var(--radius-chip)] border border-line bg-card px-2.5 text-[13px] outline-none focus:border-accent-tint-border md:min-h-9"
              />
            </span>
          ))}
          {hours.from === stored.from && hours.to === stored.to ? null : (
            <button
              type="button"
              disabled={pending}
              onClick={() => save(hours, "Ruhezeit gespeichert")}
              className={buttonClass("primary")}
            >
              Speichern
            </button>
          )}
        </div>
      )}

      <p className={HINT}>
        {stored === null
          ? "Nachrichten kommen zu jeder Uhrzeit."
          : "Gesucht wird trotzdem. Was dabei zu melden ist, kommt am Ende der Ruhezeit."}
      </p>
    </div>
  );
}

const never = () => () => {};

/** What stands in the address bar. Unknown while the server renders. */
const useOwnAddress = () =>
  useSyncExternalStore(
    never,
    () => window.location.origin,
    () => null,
  );

/** Whether a message has a button that leads back here. */
export function LinkInMessages({ stored }: { stored: string | null }) {
  const here = useOwnAddress();
  const { pending, run } = useAction();

  const save = (address: string | null, done: string) =>
    run(
      () => saveAppAddressAction(address),
      done,
      () => saveAppAddressAction(stored),
    );

  return (
    <div>
      <Switch
        label="Knopf zu dieser Seite"
        checked={stored !== null}
        disabled={pending || here === null}
        onChange={(checked) =>
          save(
            checked ? here : null,
            checked
              ? "Nachrichten führen jetzt auch hierher"
              : "Nachrichten führen nur noch zum Angebot",
          )
        }
      />
      {stored === null ? (
        <p className={HINT}>
          Damit öffnest du das Produkt aus der Nachricht heraus hier. Die
          Adresse dieser Seite geht dann mit jeder Nachricht über den Server von
          ntfy.
        </p>
      ) : (
        <p className={HINT}>
          Nachrichten öffnen das Produkt unter{" "}
          <span className="wrap-anywhere text-ink-soft">{stored}</span>. Ob dein
          Handy diese Adresse erreicht, zeigt die Testnachricht.
        </p>
      )}
      {stored === null || here === null || here === stored ? null : (
        <button
          type="button"
          disabled={pending}
          onClick={() => save(here, "Adresse geändert")}
          className={QUIET_BUTTON}
        >
          Stattdessen {here} verwenden
        </button>
      )}
    </div>
  );
}
