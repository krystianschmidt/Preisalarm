"use client";

import { saveOpensPagesAction } from "@app/einstellungen/actions";
import { Switch } from "@/components/ui/Switch";
import { useAction } from "@/components/ui/useAction";

/** Whether a run looks up on the page what a title leaves open. */
export function OpensPages({ stored }: { stored: boolean }) {
  const { pending, run } = useAction();

  return (
    <div>
      <Switch
        label="Auf den Seiten nachsehen"
        checked={stored}
        disabled={pending}
        onChange={(open) =>
          run(
            () => saveOpensPagesAction(open),
            open ? "Es wird nachgesehen" : "Es wird nicht mehr nachgesehen",
            () => saveOpensPagesAction(stored),
          )
        }
      />
      <p className="mt-1 text-[12px] leading-snug text-ink-faint">
        {stored
          ? "Lässt ein Titel etwas offen, öffnet der Suchdienst die Seite des Angebots, bevor er dich fragt. Den günstigsten Treffer prüft er genauso. Das kostet eine Suche je Seite. Jede wird nur einmal geöffnet, höchstens zehn je Produkt und Suchlauf, und die geplanten Suchen gehen vor."
          : "Gelesen wird nur der Titel. Was er offen lässt, steht bei den Fragen, und dort kannst du weiterhin nachsehen lassen."}
      </p>
    </div>
  );
}
