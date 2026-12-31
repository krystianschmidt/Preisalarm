## Why

Vollprüfung des gesamten Stands am 30.12.2026: Quelltext, Spezifikationen, Abhängigkeiten, Container- und CI-Dateien, dazu ein Abgleich mit dem heutigen Stand der angebundenen Dienste. Formatierung, Lint, Typen und alle 849 Tests waren grün. Trotzdem hat die Prüfung Fehler gefunden, die das Produkt in seinem Kern treffen. Sie sind unbemerkt geblieben, weil Seed und Tests die auslösenden Fälle nicht enthalten.

**„Bester Preis“ ist der zuletzt geschriebene Preis.** Ein Lauf schreibt je angenommenem Angebot einen Preispunkt, alle mit demselben Zeitstempel. Alarm, Kennzahl, Diagramm und Sparkline lesen davon den letzten in Einfügereihenfolge. Meldet ein Lauf 472 € und danach 610 €, zeigt der Screen 610 € als besten Preis, und der fällige Alarm bei 480 € bleibt aus. Umgekehrt kann derselbe gute Preis mehrfach gemeldet werden.

**Ein fehlgeschlagener Alarm verschwindet spurlos.** `runPipeline` liest nur `alert.sent`. Ist ntfy nicht erreichbar, steht das weder im Laufbericht noch in `run_failures`. Der ntfy-Titel geht außerdem als HTTP-Header hinaus: Ein Produktname mit „–“ oder „€“ lässt `fetch` werfen, und dieser Alarm kommt nie an.

**Der Definitionschat kommt nicht über die erste Rückfrage hinaus.** Auf einen `tool_use`-Zug folgt eine gewöhnliche Nutzernachricht statt eines `tool_result`; das lehnt die Anthropic-API ab. Die erzwungene Werkzeugwahl (`tool_choice: any`) beantworten die aktuellen Modelle zusätzlich mit 400.

**Eine erfolglose Suche gilt als Fehler.** SerpApi antwortet bei null Treffern mit HTTP 200 und einem `error`-Feld. Der Client macht daraus einen Fehlschlag, sodass „gesucht und nichts gefunden“ als Störung im Laufbericht steht.

**`pnpm verify` schlägt fehl.** Der Abhängigkeitsbaum trägt 41 bekannte Lücken, davon 7 kritische. Eine davon erlaubt auf unter Windows betriebenen Next.js-Servern das Ausführen fremden Codes ohne Anmeldung (GHSA-p293-qw3h-jr36), und dieses Projekt läuft unter Windows. `next dev` und `next start` lauschen zudem auf allen Netzwerkschnittstellen, obwohl die Anwendung keine Anmeldung hat.

Dazu kommen kleinere Fehler in Eingaben, Abgleich und Oberfläche. Die vollständige Liste mit dem, was daraus wurde, steht in [docs/findings/audit-2026-12-30.md](../../../docs/findings/audit-2026-12-30.md).

## What Changes

- **Ein Lauf ist eine Beobachtung.** Bester Preis, Alarmentscheidung, Diagramm und Sparkline lesen je Lauf den günstigsten vergleichbaren Preis. Das gilt ohne Migration auch für alte Daten.
- **Zustellfehler gehören zum Laufbericht**, mit Produkt und Grund. ntfy wird über die JSON-Schnittstelle angesprochen, die jeden Titel transportiert.
- **Die Suche unterscheidet „nichts gefunden“ von „fehlgeschlagen“**, bricht hängende Anfragen ab und übernimmt nur http(s)-Links.
- **Der Definitionschat hält das Werkzeugprotokoll ein** und läuft auf den aktuellen Modellen. Er kennt die prüfbaren Attributwerte, nicht nur die Schlüssel.
- **Der Worker beendet das laufende Produkt**, bevor er sich beendet, wie es die Dokumentation schon immer behauptet.
- **Eingaben und Abgleich** werden an den Stellen berichtigt, an denen gültige Eingaben verfälscht oder passende Angebote falsch beurteilt wurden.
- **Die begonnene Messungs-Korrektur** (`falsche-messung-korrigieren`) bekommt ihre Oberfläche.
- **Abhängigkeiten, Netzwerkbindung, Antwort-Header, Container und CI** werden auf einen Stand ohne bekannte Lücken gebracht.

Nicht enthalten: neue Funktionen, eine Anmeldung, ein Wechsel des Suchanbieters und alles, was echte Schlüssel, ein Telefon oder einen Docker-Host braucht.

## Capabilities

### Modified Capabilities

- `alerting`: Entscheidungsgrundlage ist der günstigste Preis des aktuellen Laufs; die Zustellung transportiert jeden Titel und meldet jeden Fehlschlag.
- `search-pipeline`: jedes Angebot wird bei jedem Lauf neu beurteilt; Zustellfehler im Laufbericht; Rückfragen zu Angeboten ohne Link nur einmal je Lauf; Obergrenze je Lauf, am längsten nicht gesuchte Produkte zuerst.
- `offer-search`: ein leeres Ergebnis ist ein Ergebnis; Zeitlimit; nur http(s)-Links; Währung, Gebrauchtangabe und Monatsrate gehören zum Angebot.
- `offer-matching`: unklare Angebote entscheidet der Nutzer und kein Sprachmodell; Wortgrenzen bei Tokens und Marken, vollständigere Zustandserkennung, Rückfrage bei nicht genannter Größe, kein Vergleich über Währungen oder Raten hinweg.
- `price-unit-resolution`: eine Zahl im Titel teilt den Preis nur, wo sie eine Stückzahl ist.
- `product-spec`: keine wirkungslosen Regeln, gültige Währung, Ablehnungen auf Deutsch.
- `product-definition`: Gesprächsprotokoll, prüfbare Attributwerte, und nur eine gelieferte Spezifikation beendet das Gespräch.
- `spec-amendment`: dieselben Regeln für Formular und Chat; eine Änderung verwirft überholte Entscheidungen.
- `product-mutation`: strenge Zahlen- und Nummernauswertung an der Servergrenze.
- `product-detail-view`: Darstellung der Regeln und der Alarmeinstellung, Aktionen, unbekannte Produkte.
- `product-list-view`: Dashboard-Zahlen, Filter in der Adresse, Zeilenaktionen, Löschbestätigung.
- `price-presentation`: kein „Prüfung nötig“ ohne offene Frage.
- `review-queue`: eine Rücknahme entfernt nur, was die Antwort selbst angelegt hat.
- `scheduling`: geordnetes Ende.
- `run-history`: ein geordnet beendeter Lauf wird sofort als unterbrochen abgeschlossen.
- `ui-shell`: deutsche Fehlerseiten, eigener Titel je Seite, Zahl der offenen Fragen in der Seitenleiste, Schutz vor Einbettung und fremden Adressen.
- `engineering-standards`: Prüfung ohne Zutun, keine fremden Installationsskripte, gleiche Arbeitskopie auf jedem System.

„Bester aktueller Preis“, ein Diagrammpunkt je Lauf und die Bedeutung der Angebotsliste stehen in `falsche-messung-korrigieren`, weil jene offene Änderung dieselben Anforderungen bereits umschreibt. Aus demselben Grund stehen Netzwerkbindung, Adressliste und Gesundheitsprüfung in `container-auslieferung`. Keine Anforderung steht in zwei Änderungen, die Reihenfolge beim Archivieren ist deshalb frei.

## Impact

- **Reihenfolge:** Abhängigkeiten zuerst und allein, damit die unveränderte Testsuite belegt, dass die Aktualisierung nichts bricht. Danach jede Korrektur mit einem Test, der vorher fehlschlägt.
- **Datenbank:** keine Schemaänderung für die Preisauswertung.
- **Verhalten:** Der angezeigte beste Preis kann nach der Aktualisierung niedriger sein als vorher. Das ist die Korrektur.
- **Kontingent:** Kein Schritt stellt eine Anfrage an SerpApi oder Anthropic und keiner sendet eine echte Push-Nachricht.
