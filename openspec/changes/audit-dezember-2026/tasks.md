> Kein Schritt braucht einen echten Schlüssel oder verbraucht SerpApi-Kontingent. Durchläufe laufen gegen eine Wegwerf-Datenbank und lokale Attrappen von ntfy, SerpApi und Anthropic; `data/app.db` bleibt unberührt.

## 1. Abhängigkeiten, zuerst und allein

- [x] 1.1 Alle 41 Befunde schließen: Next, Vite, Vitest, Zod, sharp, cross-spawn, semver, es-toolkit, source-map-js, js-yaml, brace-expansion, minimatch
- [x] 1.2 Zod 3 → 4, dabei `zod-to-json-schema` durch `z.toJSONSchema` ersetzen
- [x] 1.3 Anthropic-SDK 0.115 → 1.x
- [x] 1.4 Übrige Pakete innerhalb ihrer zulässigen Bereiche anheben; dazu ESLint 9 → 10 und TypeScript 5 → 6; begründen, was stehen bleibt (TypeScript 7, `@types/node` 24)
- [x] 1.5 Mindestalter für neue Paketversionen festlegen
- [x] 1.6 Testsuite unverändert grün, `pnpm verify` und `pnpm build` grün

## 2. Bester Preis und Alarm

- [x] 2.1 Verlauf zu Beobachtungen je Lauf zusammenfassen, je Beobachtung der günstigste vergleichbare Preis
- [x] 2.2 `decideAlert` darauf umstellen, einschließlich Rückweg durch die Historie
- [x] 2.3 Nur auswerten, was dieser Lauf gemessen hat
- [x] 2.4 Kennzahl, Produktliste, Dashboard, Sparkline und Diagramm darauf umstellen
- [x] 2.5 Bestätigtes Review-Angebot zählt zu dem Lauf, der es gefunden hat
- [x] 2.6 Alarme nach Produkt abfragen statt über eine unbegrenzte ID-Liste

## 3. Zustellung

- [x] 3.1 Zustellfehler in Laufbericht und `run_failures`
- [x] 3.2 ntfy über JSON, mit Zeitlimit; Test mit „–“, „€“ und Umlauten
- [x] 3.3 Geheimnisse auch dann schwärzen, wenn sie in `.env` Leerraum tragen

## 4. Suche

- [x] 4.1 Leeres Ergebnis ist kein Fehler
- [x] 4.2 Zeitlimit, Lesefehler der Antwort abfangen
- [x] 4.3 Nur http(s)-Links übernehmen
- [x] 4.4 Zustandsangabe gebrauchter Ware auswerten
- [x] 4.5 Kontingentangaben auf den heutigen Stand bringen
- [x] 4.6 Monatsraten und fremde Währungen sind kein vergleichbarer Preis
- [x] 4.7 Mehrere Händler unter derselben Produktseite getrennt behandeln
- [x] 4.8 Obergrenze je Lauf an das Kontingent anpassen, am längsten nicht gesuchte Produkte zuerst, nur beantwortete Suchen zählen

## 5. Definitionschat

- [x] 5.1 `tool_result` für jeden `tool_use`, auch nach einer Ablehnung durch die Prüfung
- [x] 5.2 Werkzeugwahl, Modell und Abbruchgründe an die aktuelle API anpassen
- [x] 5.3 Verlauf vom Browser prüfen und begrenzen
- [x] 5.4 Zustand der Oberfläche: Wartezustand, Fehler ohne Verlust der Eingabe

## 6. Worker

- [x] 6.1 Laufendes Produkt beenden, danach kein weiteres beginnen; zweites Signal beendet sofort
- [x] 6.2 Eine gemeinsame `.env`-Auswertung für Worker und Skripte
- [x] 6.3 `migrate` und `seed` starten auch unter Pfaden mit Leerzeichen und Umlauten

## 7. Eingaben und Abgleich

- [x] 7.1 Preiseingabe streng lesen („480.50“ ist nicht 48050)
- [x] 7.2 Listeneingaben ohne Verlust („1,5 TB“, Suchanfragen mit Komma)
- [x] 7.3 Attributwerte prüfen, nicht nur Schlüssel
- [x] 7.4 Leere Regeln und ungültige Währungen abweisen
- [x] 7.5 Zustandswörter: „wie neu“, „neuwertig“, „B-Ware“, „runderneuert“
- [x] 7.6 Lochkreis und Felgenmaß sind keine Stückzahl, ebenso Modellnamen („Insta360 X4“, „BMW 3er“), Kleidergrößen („3XL“) und Ausstattung („2x HDMI“)
- [x] 7.7 Marken und Tokens an Wortgrenzen vergleichen
- [x] 7.8 Angebote ohne Link je Lauf nur einmal fragen
- [x] 7.9 Vom Filter angenommene Angebote bei jedem Lauf neu beurteilen
- [x] 7.10 Nennt der Titel die verlangte Größe oder den Lastindex nicht, wird gefragt; „4 Stück verfügbar“ und „ab 4 Stück“ sind keine Satzgröße

## 8. Review-Warteschlange

- [x] 8.1 Rücknahme entfernt nur eine Regel, die diese Antwort angelegt hat
- [x] 8.2 Rücknahme löscht keinen Alarmeintrag
- [x] 8.3 Eine gelernte Regel verhindert die Frage auch wirklich
- [x] 8.4 Kein „Rückgängig“ für Fragen, die eine Änderung am Produkt erledigt hat

## 9. Oberfläche

- [x] 9.1 `falsche-messung-korrigieren` Gruppen 6 bis 8 umsetzen
- [x] 9.2 Angebotsliste: was aktuell ist, und kein „Prüfung nötig“ ohne offene Frage
- [x] 9.3 Sortierung „Zuletzt gemessen“ nach Zeit, wiederholte Suchparameter
- [x] 9.4 Formularzustände: Preisziel, Filterleiste, Wartezustände, Fehlermeldungen
- [x] 9.5 Dashboard: Ersparnis über die ganze Menge und in einer Währung, „Preis gestiegen“ gegenüber der Messung davor
- [x] 9.6 Preisverlauf: Ziellinie immer im Bild, echte Zeitachse, Einheit und Währung am Messpunkt
- [x] 9.7 Zeilenmenü und Löschdialog: nicht abgeschnitten, mit Tastatur bedienbar, Produktnummern streng gelesen
- [x] 9.8 `pnpm db:seed` löscht keine eigenen Produkte mehr ungefragt
- [x] 9.9 Eigener Titel je Seite, Favicon, keine Entwicklerhinweise in der Oberfläche
- [x] 9.10 Seitenleiste: Zahl der offenen Fragen am Eintrag „Review“, und nach jedem Seitenwechsel auf dem Stand der Seite
- [x] 9.11 Alarm-Karte: sagt, dass nur einmal gemeldet wird, bis der Preis wieder über das Ziel steigt

## 10. Betrieb und Sicherheit

- [x] 10.1 `dev` und `start` nur auf 127.0.0.1
- [x] 10.2 Antwort-Header, Bildoptimierung aus, `X-Powered-By` aus
- [x] 10.3 Adressprüfung in `proxy.ts`: wirksam auch im Standalone-Server, gegen fremde Seiten und fremde Namen, mit einer Meldung, die die Abhilfe nennt
- [x] 10.4 Container: Gesundheitsprüfung nur für die App, Rechte entziehen, Geheimnisse nur dort, wo sie gebraucht werden; ohne Compiler und Installationsskripte, Startprobe im Bau, fester Volume-Name
- [x] 10.5 CI: Prüfung bei jedem Push und wöchentlich, Aktionen auf Commit festgelegt, minimale Rechte, kein `latest`

## 11. Dokumentation

- [x] 11.1 `docs/findings/audit-2026-12-30.md` mit allen Befunden und dem Ergebnis je Befund
- [x] 11.2 CLAUDE.md, README, `.env.example`, `docs/security-advisories.md` und betroffene Findings
- [x] 11.3 `AGENTS.md`: Verweis statt veralteter Kopie

## 12. Abschluss

- [x] 12.1 `pnpm verify` und `pnpm build` grün, Worker- und Migrationsbündel laufen
- [x] 12.2 App und Worker gegen Wegwerf-Datenbank und Attrappen im Browser durchspielen
- [x] 12.3 `openspec validate audit-dezember-2026 --strict` und `falsche-messung-korrigieren --strict`

## 13. Nach dem ersten echten Einsatz (31.12.2026)

Vier echte Suchen, ein echtes Gespräch und der Container haben gezeigt, was an Beispieldaten nicht zu sehen war.

- [x] 13.1 Stückzahl: „2-er Satz“, „Doppelpack“ und „4 Winterreifen …“ gelesen, „BMW 5er Radsatz“ nicht mehr als fünf
- [x] 13.2 Ein Gebinde, das größer ist als gewünscht, kostet das ganze Gebinde
- [x] 13.3 Eine Profiltiefe im Titel heißt gebraucht, und „ContinentalWinter Contact“ nennt die Marke
- [x] 13.4 Angebote an ihrer Nummer erkennen statt an der Adresse
- [x] 13.5 Nachricht: Adresse nur noch zum Antippen, dafür Menge und Preis des Angebots, wenn es eine andere Menge verkauft
- [x] 13.6 Lange Titel, Namen und Links sprengen keine Seite mehr
- [x] 13.7 Händler in fremder Währung: ihr eigener Preis zählt, nicht Googles Umrechnung
- [x] 13.8 In der Angebotsliste steht, dass die Preise keinen Versand enthalten
- [x] 13.9 Dem Modell sagen, dass eine verlangte Marke in die Suchanfrage gehört
- [x] 13.10 Die echten Antworten als Fixtures, mit dem Urteil über jedes der 120 Angebote als Test
- [x] 13.11 Container: Programm gehört root, Dateisystem nur lesbar bis auf Datenspeicher und `/tmp` (Anforderung in `container-auslieferung`)
- [x] 13.12 Seitenleiste bleibt beim Scrollen stehen
- [x] 13.13 Messergebnisse in `docs/findings/`, CLAUDE.md und README
