## 1. Sperrmechanismus verifizieren, bevor er gebaut wird

Die Reihenfolge ist Absicht: Hält die Annahme aus D1 nicht, ändern sich Design und `scheduling`-Delta, nicht nur der Code.

- [x] 1.1 Wegwerf-Skript unter `scripts/` (oder im Scratchpad): Prozess A öffnet `worker.lock` ohne WAL mit `busy_timeout = 0` und hält `BEGIN EXCLUSIVE`; Prozess B versucht dasselbe und muss sofort `SQLITE_BUSY` bekommen. → [scripts/lock-probe.ts](../../../scripts/lock-probe.ts), als dauerhaftes Prüfskript behalten, damit die Messung auf einer anderen Plattform wiederholbar ist.
- [x] 1.2 Denselben Test unter Windows lokal ausführen und das Ergebnis notieren. → hält.
- [x] 1.3 Kill-Fall: Prozess A hart beenden (kein Handler), Prozess B muss die Sperre danach sofort bekommen. Windows und Linux getrennt festhalten. → Hält auf beiden, Linux gemessen am 31.12.2026 im Container auf einem benannten Volume.
- [x] 1.4 Gegenprobe, dass die Annahme spezifisch ist: dieselbe Datei mit WAL — `BEGIN EXCLUSIVE` darf dort *keine* dateiweite Sperre halten. Bestätigt, dass „kein WAL“ tragend ist und nicht Zierde. → **Erwartung widerlegt:** WAL sperrt ebenfalls. Entscheidung bleibt, Begründung in D1 ausgetauscht.
- [x] 1.5 Ergebnis in `docs/findings/worker-sperre.md` festhalten, mit Datum, Betriebssystemen und den ausgeführten Befehlen. Bei Nichthalten hier stoppen und D1 in [design.md](design.md) auf den Heartbeat-Rückfall umschreiben, inklusive `scheduling`-Delta. → Die tragenden Prüfungen halten, kein Rückfall nötig.

## 2. Besitzanspruch umbauen

- [x] 2.1 `acquireWorkerOwnership` in [src/worker/ownership.ts](../../../src/worker/ownership.ts) auf die Sperrdatei umstellen: Sperre zuerst, Datensatz danach. `probeProcessLiveness` und der PID-Vergleich entfallen als Entscheidungsgrundlage.
- [x] 2.2 Sperrpfad neben `DATABASE_URL` ableiten, damit Sperre und Datenbank immer im selben Volume liegen.
- [x] 2.3 `release()` gibt Datensatz **und** Sperre frei und bleibt idempotent; der bestehende Test „alter Handle darf den Nachfolger nicht freigeben“ muss weiter gelten.
- [x] 2.4 Deutsche Konfliktmeldung aus dem Datensatz speisen (PID, seit wann) und den Fall abfangen, dass die Sperre gehalten, der Datensatz aber leer ist — die Meldung muss dann trotzdem verständlich sein.
- [x] 2.5 Fail-closed neu verorten: nur noch, wenn die Sperrdatei nicht geöffnet werden kann. Eigene, benannte Meldung.
- [x] 2.6 Tests in `tests/worker/` anpassen und erweitern — echte Zwei-Prozess-Ansprüche gegen eine temporäre Datei, Kill-Fall, wiederverwendete PID (Anspruch mit der eigenen PID im Datensatz darf den Start **nicht** verhindern). → 21 Tests. Der Test „Sperre freigeben, wenn der Datensatz nicht schreibbar ist" hat einen echten Leak im Produktionscode gefunden: Die Claim-Konstruktion lag außerhalb des try-Blocks.
- [x] 2.7 `pnpm verify`. → 804 Tests grün, Lint, Typen und Audit sauber.

## 3. Zeitzone und Startausgabe

- [x] 3.1 `WORKER_TZ` einlesen (Rückfall `TZ`, dann `Europe/Berlin`) und validieren; ein unbekannter Zonenname ist beim Start laut, nicht stillschweigend ersetzt.
- [x] 3.2 Zone als `timezone`-Option an `cron.schedule` in [src/worker/index.ts](../../../src/worker/index.ts) übergeben.
- [x] 3.3 `describeStartup` in [src/worker/runtime.ts](../../../src/worker/runtime.ts) nennt Zeitplan und Zone gemeinsam; Tests dort ergänzen.
- [x] 3.4 Zone in [src/lib/config.ts](../../../src/lib/config.ts) aufnehmen und im Einstellungs-Screen neben dem Zeitplan anzeigen — ohne Umrechnung in die Zeit des Betrachters. → Zeitplan und Zone stehen in **einem** Wert, damit kein späteres Layout sie trennt.
- [x] 3.5 `.env.example` ergänzen.

## 4. Ursprünge für Server Actions

- [x] 4.1 `APP_ORIGINS` (kommagetrennt) in [next.config.ts](../../../next.config.ts) auf `serverActions.allowedOrigins` legen; leer bedeutet unverändertes Verhalten. → **Am 30.12.2026 ersetzt:** Im Standalone-Server war das wirkungslos, weil die Konfiguration beim Bau eingefroren wird. Die Entscheidung fällt jetzt in [proxy.ts](../../../proxy.ts), je Anfrage; siehe D5.
- [x] 4.2 Middleware, die bei schreibenden Anfragen den weitergereichten Host gegen die Liste hält und bei Abweichung eine benannte Zeile mit dem empfangenen Host protokolliert. → Erklärte zunächst nur und blockierte nicht; genau diese zwei Instanzen derselben Entscheidung waren da schon auseinandergelaufen. Seit dem 30.12.2026 entscheidet `proxy.ts`, und Next prüft gegen den Namen, den es von dort bekommt.
- [x] 4.3 Konfigurierte Ursprünge einmal beim Start protokollieren. → Am 30.12.2026 entfallen: Jede Ablehnung nennt jetzt den empfangenen Namen und die eingetragenen. Seit dem 31.12.2026 stehen die eingetragenen nur noch im Log.
- [x] 4.4 Tests für die Auswertung der Variablen (Trimmen, leere Einträge, Groß-/Kleinschreibung des Hosts).
- [x] 4.5 `.env.example` ergänzen.
- [x] 4.6 Jeden Namen einer Anfrage prüfen statt nur des ersten weitergereichten, und keine Adresse mehr ausnehmen. → 31.12.2026, nach einer Sicherheitsprüfung; vorher und nachher gemessen, siehe [docs/findings/container-auslieferung.md](../../../docs/findings/container-auslieferung.md). Hinter einem Proxy, der den aufgerufenen Namen verschweigt, bleibt es bei der Anweisung im README.

## 5. Image

- [x] 5.1 `output: "standalone"` in [next.config.ts](../../../next.config.ts); `pnpm build` muss weiterhin durchlaufen.
- [x] 5.2 esbuild-Bündelung des Workers als Skript in `package.json` (`better-sqlite3` extern), Ausgabe nach `dist/`. → esbuild als ausdrückliche devDependency ergänzt. Dabei zwei Pfadfehler gefunden, die erst nach dem Bündeln auftreten: Migrationsordner und `.env`-Suche zeigten eine Ebene über das Projekt hinaus.
- [x] 5.3 Migrationsordner-Pfad in [src/db/migrate.ts](../../../src/db/migrate.ts) überschreibbar machen, damit er nach dem Bündeln nicht aus `import.meta.url` geraten wird.
- [x] 5.4 Mehrstufiges `Dockerfile`: Builder mit Build-Toolchain, Laufzeit auf `node:24-slim` mit festem Nicht-Root-UID, Standalone-Output, gebündeltem Worker und `drizzle/`. → Seit dem 30.12.2026 ohne Toolchain und mit einer Startprobe aller drei Rollen, siehe D2.
- [x] 5.5 `.dockerignore` — mindestens `.env`, `data/`, `node_modules`, `.next`, `.git`.
- [x] 5.6 Entrypoint: Volume-Besitz beim ersten Start korrigieren, dann Rechte abgeben. Signale müssen den Zielprozess erreichen (kein Shell-Wrapper zwischen PID 1 und Node). → **Anders gelöst als geplant:** Der Container läuft nie als Root. Das Image legt `/app/data` mit UID 10001 an, ein frisches benanntes Volume übernimmt die Rechte. Der Entrypoint prüft nur noch Beschreibbarkeit und endet auf `exec`.
- [x] 5.7 Health-Route ohne Datenbankzugriff, plus `HEALTHCHECK` für den App-Dienst. → Stand im Dockerfile und galt damit auch für den Worker; seit dem 30.12.2026 in der Compose beim App-Dienst.
- [x] 5.8 Image lokal bauen und starten; prüfen, dass kein Zugangsdatenwert und keine Datenbankdatei enthalten ist. → 31.12.2026, Schritt 2 in [docs/container-testlauf.md](../../../docs/container-testlauf.md).
- [x] 5.9 Programmdateien gehören root, Dateisystem schreibgeschützt bis auf Volume und `/tmp` (D10). → 31.12.2026, nachdem der Testlauf gezeigt hatte, dass der laufende Prozess sein eigenes Programm überschreiben konnte.
- [x] 5.10 Die Kennung des Baus im Image unbrauchbar machen und das bei jedem Bau prüfen (D11). → 31.12.2026. Gegenprobe ohne den Eingriff: Der Bau bricht ab, wie er soll.
- [x] 5.11 `npm`, `npx`, `yarn` und `corepack` aus dem Laufzeit-Image entfernen. → 31.12.2026: Dort benutzt sie nichts, und `npm` brachte alle 42 bekannten Lücken mit, die Trivy in den Node-Paketen fand.

## 6. Compose-Stack

- [x] 6.1 `docker-compose.yml` mit den Diensten `migrate`, `app`, `worker`, benanntem Volume und `depends_on: service_completed_successfully` für die Migration.
- [x] 6.2 Konfiguration ausschließlich als `${VAR}` unter `environment:` — kein `env_file:`, damit ein im Portainer-Webeditor angelegter Stack funktioniert.
- [x] 6.3 `restart: unless-stopped` für App und Worker; Stop-Frist so setzen, dass der laufende Shutdown-Handler des Workers Zeit hat.
- [x] 6.4 Erststart gegen ein leeres Volume: Schema wird angelegt, die App zeigt das Onboarding. → 31.12.2026.
- [x] 6.5 Migrationsfehler künstlich herbeiführen und prüfen, dass App und Worker dann nicht starten. → 31.12.2026.
- [x] 6.6 **Der eigentliche Test:** Der Worker wird im Container hart beendet und muss ohne Handgriff an der Datenbank wieder Besitz nehmen. → 31.12.2026: sechsmal hintereinander, ohne Konfliktmeldung.
- [ ] 6.6a Dasselbe nach einem Neustart des Rechners. → **Übergeben:** Ende von Schritt 5 des Testlaufs.
- [x] 6.7 Zeitzone im Container überprüfen: Startausgabe nennt die konfigurierte Zone, und ein Testzeitplan feuert zur erwarteten Ortszeit. → 31.12.2026: um 02:58:00, bei 01:58 Uhr im Container.
- [x] 6.8 Betrieb hinter einem Reverse Proxy mit abweichendem Hostnamen: Speichern muss funktionieren; ohne konfigurierten Ursprung muss die benannte Zeile im Log stehen. → 31.12.2026 mit nginx, das den Namen einmal weitergibt und einmal verschweigt.

## 7. Veröffentlichung

- [x] 7.1 GitHub-Actions-Workflow: buildx, `linux/amd64` und `linux/arm64`, Push nach GHCR, ausgelöst über einen Versions-Tag. → Am 30.12.2026 überarbeitet: Aktionen auf Commits festgelegt, Rechte nur für den veröffentlichenden Job, und `latest` wird nun wirklich nicht erzeugt (die Metadata-Aktion legte es von selbst an).
- [x] 7.2 Die Bauzeit des arm64-Ziels notieren (einen Build-Cache braucht es nicht mehr, seit nichts mehr emuliert übersetzt wird); wenn sie stört, in [design.md](design.md) unter „Risks“ vermerken statt still hinnehmen. → **Übergeben:** Schritt 9 des Testlaufs. Auf dem eigenen Rechner waren es am 31.12.2026 203 Sekunden, davon 46 für die emulierte Startprobe; auf GitHub am 01.01.2027 78 Sekunden für beide Architekturen zusammen. Das stört nicht.
- [x] 7.3 Compose zeigt auf einen festen Versions-Tag, nicht auf `latest`. → Fester Tag. Der Platzhalter `OWNER` ist seit dem 30.12.2026 ersetzt: Docker erlaubt in Imagenamen keine Großbuchstaben, auch der lokale Bau scheiterte daran.
- [x] 7.4 Veröffentlichtes Image auf einem zweiten Rechner pullen und starten. Falls kein arm64-Gerät verfügbar ist, ausdrücklich als ungetestet festhalten statt als geprüft zu führen. → Am 01.01.2027 wurde 0.1.0 geladen und nach der README gestartet, auf dem Entwicklungsrechner (amd64). Auf einem zweiten Rechner läuft das Image, das derselbe Bau für den eigenen Server veröffentlicht, nicht dieser Tag. **Ein arm64-Gerät ist ungetestet.**

## 8. Dokumentation

- [x] 8.1 Abschnitt „Installation als Container-Stack“ in [README.md](../../../README.md): Compose einfügen, Variablen füllen, starten, URL vergeben.
- [x] 8.2 **Deutlicher Hinweis, dass die Anwendung keine Authentifizierung hat**, was das unter einer Netz-URL bedeutet, und dass Schutz an den Reverse Proxy gehört. Nichts formulieren, was einen nicht vorhandenen Schutz nahelegt.
- [x] 8.3 Sicherung und Wiederherstellung des Volumes je als ein Befehl, mit dem Hinweis, den Stack vorher zu stoppen. → Seit dem 31.12.2026 sichert der Stack sich selbst, siehe `push-geht-live`.
- [x] 8.4 Update-Weg: Tag ändern, neu deployen, Schema zieht selbst nach.
- [x] 8.5 Bestehende „Voraussetzungen“ und „Produktionsbetrieb“ so trennen, dass Entwickler- und Empfängerpfad nicht ineinanderlaufen.
- [x] 8.6 `docs/findings/container-auslieferung.md`: was real geprüft wurde (Kill-Fall, Proxy, Zeitzone) und was nicht (etwa arm64, falls ungetestet). Nichts als verifiziert führen, das nur einmal gedanklich durchgegangen wurde.
- [x] 8.7 [CLAUDE.md](../../../CLAUDE.md) um den Sperrmechanismus und die Auslieferung ergänzen; die alte PID-Aussage entfernen, damit nicht zwei Erklärungen nebeneinanderstehen.

## 9. Abschluss

Die neun Aufgaben oben ohne Haken sind nicht offen geblieben, sondern an den Betreiber übergeben: Sie brauchen einen laufenden Docker-Host, den diese Maschine nicht hatte. [docs/container-testlauf.md](../../../docs/container-testlauf.md) führt sie in ausführbarer Reihenfolge, mit der erwarteten Ausgabe je Schritt und dem Abbruchkriterium bei Schritt 1. Keine davon ist abgehakt, solange sie nicht gelaufen ist.

- [x] 9.1 `pnpm verify`.
- [x] 9.2 `pnpm build`.
- [x] 9.3 Offene Punkte aus [design.md](design.md) beantworten oder als offen stehen lassen — nicht stillschweigend fallen lassen. → Zwei beantwortet (keine dev-Compose, kein Seed in der Auslieferung), die Registry-Sichtbarkeit ist am 08.08.2026 entschieden: privat, Zugang über ein Leser-Konto des Empfängers mit eigenem `read:packages`-Token. Am 31.12.2026 geändert: öffentlich.
