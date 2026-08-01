# Ladefehler sind kein Leerzustand

Stand 2026-08-01. Vier Übersichtsseiten fingen einen Datenbankfehler ab, ließen
aber ihre vor dem Lesen gesetzten Ersatzdaten stehen. Der Inline-Fehler war
korrekt; alles daneben war es nicht.

| Screen | Ersatzwert nach Fehler | daraus abgeleitete Falschbehauptung |
|---|---|---|
| `/produkte` | `[]` | „0 überwacht“ und „Noch keine Produkte“ |
| `/review` | vollständiges `EMPTY`-Objekt | „0 offen“ und „Alles geprüft“ |
| `/alarme` | `[]` | „0 gemeldet“ und „Noch keine Alarme ausgelöst“ |
| `/laeufe` | `null` | „Nichts aufgezeichnet“ |

Ein Fehler und ein Leerzustand sind nicht zwei Darstellungen derselben Sache.
„Leer“ ist ein erfolgreiches Abfrageergebnis; beim Fehler ist die Zahl
unbekannt. Besonders „Alles geprüft“ beruhigte genau dann, wenn die Anwendung
nicht feststellen konnte, ob etwas offen war.

## Die Zustände sind jetzt im Typ getrennt

`captureLoad` in `src/lib/view/load.ts` liefert eine diskriminierte Union:

- `ready` trägt ausschließlich die tatsächlich gelesenen Daten;
- `error` trägt ausschließlich die Fehlermeldung und hat kein `data`-Feld.

Die vier Seiten verzweigen einmal am Rand. Im Fehlerzweig bleiben Header,
Seitenrahmen und Inline-Fehler erhalten; der Header sagt „Daten nicht geladen“.
Zähler, Filter, Leerzustände, deren Aktionen und weitere Sammlungsinhalte sind
nicht erreichbar. Nur der `ready`-Zweig darf daraus Aussagen ableiten.

Ein zusätzliches `error === null` an jeder einzelnen JSX-Bedingung wurde
bewusst nicht gewählt. Damit blieben weiterhin zwei unabhängig veränderbare
Variablen und damit die ungültige Kombination „Fehler plus leere Daten“
darstellbar. Die nächste neue Sektion könnte dieselbe Prüfung wieder vergessen.

## Was unverändert bleibt

Nach einem **erfolgreichen** Lesen sind die bisherigen Leerzustände weiterhin
richtig und nützlich:

- keine Produkte führt zur ersten Produktanlage;
- keine offenen Reviews heißt „Alles geprüft“;
- kein Alarm erklärt, wann hier etwas erscheinen wird;
- kein Lauf erklärt, dass erst der Worker einen Eintrag erzeugt.

Zwölf fokussierte Tests sichern den Helfer sowie beide gerenderten Varianten
aller vier Seiten. Die Fehlerfälle prüfen positiv Header und Inline-Fehler und
negativ genau die ehemaligen Null-/Leeraussagen und Sammlungssteuerungen. Die
Tests verwenden einen festen lokalen Fehler und keinen Netzwerkzugriff.

## Produktionsnachweis

`pnpm build` war grün. Derselbe Build wurde danach zweimal gestartet und über
HTTP abgerufen:

| Screen | Seed-Datenbank | nicht öffenbares DB-Ziel |
|---|---|---|
| `/produkte` | 200, „6 überwacht“ | 200, Fehler; weder Zähler noch „Noch keine Produkte“ |
| `/review` | 200, „4 offen“ | 200, Fehler; weder Zähler noch „Alles geprüft“ |
| `/alarme` | 200, „2 gemeldet“ | 200, Fehler; weder Zähler noch „Noch keine Alarme“ |
| `/laeufe` | 200, „2 aufgezeichnet“ | 200, Fehler; weder Zähler noch „Nichts aufgezeichnet“ |

Für den Fehlerlauf zeigte `DATABASE_URL` auf ein eigens angelegtes leeres
Verzeichnis unter `.next/` statt auf eine Datei. SQLite konnte es nicht als
Datenbank öffnen; es wurde nichts gelöscht oder überschrieben. Jede Antwort
enthielt „Daten nicht geladen“ und den Inline-Fehler. Server und temporäres
Verzeichnis wurden im `finally` beendet beziehungsweise entfernt.
