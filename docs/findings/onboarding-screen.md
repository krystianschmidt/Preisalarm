# Onboarding: Einrichtung ohne Secret-Oberfläche

Stand 2026-08-01. `/willkommen` schließt die letzte noch fehlende Fläche aus
dem UI-Handoff. Eine leere, noch nicht eingerichtete Installation wird vom
Dashboard dorthin geführt; ein übersprungenes oder abgeschlossenes Onboarding
kehrt nicht von selbst zurück.

## Der Mockup-Schritt für Zugangsdaten wurde nicht übernommen

Der Prototyp zeigt Eingabefelder, maskierte Enden und „gültig“-Badges für
SerpApi, Anthropic und ntfy. Alle drei Aussagen wären im gebauten System falsch
oder gefährlich:

- Ein maskiertes Ende ist bereits aus einem Secret abgeleitet. Beim frei
  gewählten ntfy-Topic ist das Topic selbst die einzige Zugangskontrolle.
- Ein vorhandener Wert ist nicht nachweislich gültig. Das zeigt erst ein echter
  Lauf; Onboarding gibt dafür keine Anbieter-Anfrage aus.
- `.env` aus einer Server Action zu schreiben würde eine zweite
  Konfigurationsoberfläche schaffen, während der laufende Prozess den alten
  Wert weiterbenutzt.

Onboarding verwendet deshalb dieselbe Projektion wie Einstellungen: Label,
Variablenname, `hinterlegt` oder `fehlt`, Folge und Pflegeort. Ein gemeinsames
`buildCredentialStatuses(env)` entscheidet auch Leerzeichen identisch. Mit
drei synthetischen Sentinel-Werten wurde die ausgelieferte HTML-/RSC-Antwort
geprüft: kein Wert, kein Ende und keine sonstige wertabgeleitete Darstellung
erreichte den Browser.

## Abgeschlossen heißt: eine Folge ist eingetreten

Das Anzeigen von Schritt 3 schließt nichts ab. Der Completion-Cookie wird erst
gesetzt, wenn der Nutzer überspringt oder ein Produkt tatsächlich erfolgreich
geschrieben wurde. Eine abgebrochene Unterhaltung und ein fehlgeschlagener
Write bleiben unvollständig.

Der Marker ist ein lang lebender, HTTP-only SameSite-Cookie und keine neue
Datenbanktabelle. Er speichert eine browserseitige UI-Entscheidung, keine
Produkt- oder Konfigurationsdaten. Dass bereits ein Produkt existiert, ist
unabhängig davon immer ein Grund, das Onboarding nicht zu erzwingen. Dadurch
öffnet ein gelöschter Cookie keine Einrichtung über einem befüllten System.

Seit 2026-08-01 wird diese Grenze nicht mehr nur über ihre reinen Helfer
geprüft. Ein Test importiert den echten server-only Adapter und ersetzt allein
`next/headers` durch einen frischen Cookie-Speicher pro Fall. Fehlende, leere,
fremde und fehlerhafte Werte zählen nicht als Abschluss; nur der eigene Wert
`done` tut es. Beim Schreiben werden Name, Wert, HTTP-only, SameSite-Lax,
anwendungsweiter Pfad und lange Lebensdauer gemeinsam geprüft.

Die Skip-Action wird mit einer absichtlich angehaltenen Persistierung getestet:
Solange der Cookie-Schreibpfad wartet, darf kein Redirect stattfinden. Erst
danach geht es zu `/`. Die bereits vorhandenen Produkterstellungstests sichern
die zweite Grenze: Validierung oder fehlgeschlagener Write markieren nichts,
ein erfolgreicher Write schon. Beide Wege importieren denselben Adapter.

Ein Datenbankfehler gilt ausdrücklich nicht als „keine Produkte“. Der Redirect
wird erst nach einem erfolgreichen Dashboard-Read entschieden; andernfalls
bleibt der vorhandene Fehlerzustand sichtbar.

## Das Beispiel kostet beim Öffnen nichts

Schritt 3 verlinkt mit dem symbolischen Token `start=winterreifen` in den
vorhandenen Definitionsdialog. Der Server löst nur diesen bekannten Token auf.
Der Beispieltext liegt danach editierbar im Eingabefeld; Transcript, Antworten
und Spezifikation bleiben leer, bis der Nutzer selbst auf „Senden“ klickt.
Unbekannte oder mehrfach übergebene Tokens werden ignoriert.

Fehlt `ANTHROPIC_API_KEY`, gibt es keinen Startknopf. Fehlende Suche oder
Benachrichtigung blockieren die Definition dagegen nicht; ihre späteren Folgen
bleiben im letzten Schritt sichtbar.

## Durchlauf gegen isolierte Daten

Der Produktions-Build lief am 2026-08-01 gegen eine eigene gitignorierte
SQLite-Datei und synthetische Konfiguration. Im Headless-Browser geprüft:

1. Leere Datenbank führt von `/` nach `/willkommen`.
2. Schritte 1 → 2 → zurück → 1 → 2 → 3 funktionieren; Skip bleibt vorhanden.
3. Das Winterreifen-Beispiel kommt vollständig und ungesendet in
   `/produkte/neu?start=winterreifen` an.
4. `/willkommen` bleibt direkt erreichbar.
5. Überspringen führt zum echten leeren Dashboard; Reload bleibt dort.
6. Nach `pnpm db:seed` und gelöschtem Browser-Cookie bleibt `/` auf dem
   befüllten Dashboard und öffnet kein Onboarding.

Kein Schritt, Reload oder Prefill machte eine Modell-, Such- oder
Benachrichtigungsanfrage. Der bestehende Vorschlagsknopf im normalen
Definitionsdialog sendet weiterhin sofort; nur der Onboarding-Handoff bereitet
einen Draft vor.
