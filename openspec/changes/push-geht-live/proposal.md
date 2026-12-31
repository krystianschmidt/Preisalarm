## Why

Der Stack ist gebaut und erprobt ([container-auslieferung](../container-auslieferung/proposal.md)). Für den eigenen Betrieb auf einem Server fehlt der Weg dorthin, und beim Ausprobieren dieses Wegs sind drei Fehler aufgefallen, die erst bei Updates und im Dauerbetrieb zuschlagen.

**Eine Korrektur kommt nicht von selbst an.** Jede neue Fassung bräuchte einen Versions-Tag und eine von Hand geänderte Zeile auf dem Server. Bis jemand daran denkt, läuft dort der alte Fehler weiter. Und ob die neue Fassung mit den vorhandenen Daten zurechtkommt, zeigt sich erst an den echten.

**Eine Schemaänderung kann den Preisverlauf löschen und dabei Erfolg melden.** Für manche Änderungen baut drizzle-kit eine Tabelle neu auf und löscht die alte. Ist es `products`, nimmt SQLite über die Fremdschlüssel jede abhängige Zeile mit. Die erzeugte Datei schaltet die Fremdschlüssel vorher zwar ab, Drizzle führt sie aber in einer Transaktion aus, und dort wirkt diese Anweisung nicht. In der Probe blieb von drei Preispunkten keiner.

**Gesichert wird nur, wenn jemand daran denkt.** Der dokumentierte Weg verlangt, den Stack anzuhalten. Vor einem Update, das von selbst kommt, tut das niemand.

**Ein verspäteter Termin fällt aus.** node-cron verwirft einen Termin, der mehr als eine Sekunde zu spät dran ist, mit einer Zeile auf der Konsole und ohne Eintrag im Laufprotokoll. Eine nachgestellte Uhr oder ein kurz ausgelasteter Rechner genügt, und der Tag hat keinen Preis.

## What Changes

- **Jeder Push auf `main` geht live.** Die Pipeline prüft den Stand, baut das Image, probiert den ganzen Stack aus und legt die fertige Compose-Datei auf den Zweig `deploy`. Der Server fragt dort nach und aktualisiert sich. Er muss dafür nicht von außen erreichbar sein.
- **Vor der Freigabe steht ein Probelauf über vorhandenen Daten.** Zuerst startet die bisherige Fassung, dann über deren Daten die neue.
- **Die Datenbank wird von selbst gesichert**, bei jedem Start, jede Nacht und vor jeder Schemaänderung. Kopien bleiben zwei Wochen.
- **Eine Schemaänderung behält abhängige Zeilen**, und bleibt doch ein Verweis ins Leere, scheitert sie laut.
- **Ein verspäteter Lauf wird nachgeholt** und sagt im Bericht, wann er geplant war.
- **Das Image ist öffentlich.** Es enthält weder Daten noch Schlüssel, und der Server braucht keine Anmeldung an der Registry.

Nicht enthalten: eine Anmeldung in der App, ein Zugang von außen und die Veröffentlichung einer Version für andere. Dafür bleibt der Versions-Tag, und dieser Weg ist weiterhin nicht erprobt.

## Capabilities

### New Capabilities

- `continuous-deployment`: der Weg von einem Push bis auf den Server und was davor geprüft wird.
- `database-backup`: wann eine Kopie entsteht, wann sie als gut gilt und wie sie zurückkommt.

### Modified Capabilities

- `data-persistence`: eine Schemaänderung verliert keine abhängigen Zeilen.
- `scheduling`: ein verspäteter Termin geht nicht verloren.

## Impact

- **Image:** eine vierte Rolle, `backup`, im selben Image.
- **Compose-Datei:** ein Dienst mehr. `init: true` entfällt.
- **Entwicklung:** `pnpm db:migrate` geht denselben Weg wie der Container und sichert vorher. Neu ist `pnpm db:backup`.
- **Kontingent:** Kein Schritt der Pipeline stellt eine Anfrage an SerpApi, Anthropic oder ntfy. Der Probelauf bekommt erfundene Schlüssel und einen Zeitplan, der in ihm nicht fällig wird.
