## Context

Preisalarm läuft heute nur als Entwicklungsumgebung: zwei Terminals, lokal installiertes Node, Corepack, pnpm, eine Build-Toolchain für `better-sqlite3`, eine handgeschriebene `.env` und eine manuell ausgeführte Migration. Ausgeliefert werden soll ein Stack, den ein Empfänger in Portainer einfügt, mit drei Werten füllt und startet.

Der Zuschnitt ist damit nicht „dasselbe in Containern“, sondern: Welche Annahmen des bestehenden Codes gelten nur, weil er bisher als Benutzerprozess auf einer Entwicklermaschine lief? Zwei gelten dort nicht mehr, und beide sind in [proposal.md](proposal.md) benannt — der PID-basierte Besitzanspruch und der Ursprungsvergleich der Server Actions. Beide sind heute nicht falsch *im Container*, sondern schon vorher auf eine Prämisse gebaut, die der Container nur endlich sichtbar macht.

Randbedingungen, die nicht zur Disposition stehen: Worker und Web-App bleiben getrennte Prozesse; die SQLite-Datei wird von beiden geöffnet und braucht dafür WAL und `busy_timeout`; der Suchverbrauch bleibt am Zeitplan hängen; Entwicklung bleibt lokal ohne Container.

## Goals / Non-Goals

**Goals:**

- Ein Empfänger kommt von „Compose eingefügt“ zu „läuft unter meiner URL“ ohne einen einzigen Befehl.
- Ein unsauberes Ende des Workers ist folgenlos — kein Handgriff an der Datenbank, keine stille Dauerpause.
- Schreiben funktioniert hinter einem Reverse Proxy, und wenn nicht, sagt etwas warum.
- Ein Update ist Tag wechseln und neu deployen; das Schema zieht sich selbst nach.
- Der Entwicklungsablauf in diesem Repository bleibt exakt wie er ist.

**Non-Goals:**

- Keine Authentifizierung. Sie fehlt, das wird dokumentiert, und sie einzubauen ist ein eigener Change mit eigenem Umfang (Sitzungen, Passwortspeicherung, Zurücksetzen).
- Keine Containerisierung der Entwicklung. `pnpm verify` soll schnell bleiben, und ein Bind-Mount unter Windows macht Watch-Betrieb langsam.
- Kein Datenbankwechsel. SQLite bleibt richtig für einen Einzelbenutzer.
- Kein Mehrbenutzerbetrieb, keine Mandantentrennung, keine horizontale Skalierung.
- Kein Kubernetes-Manifest. Ein Zielbild reicht; zwei divergieren.

## Decisions

### D1: Der Besitzanspruch wird über eine betriebssystemseitig freigegebene Sperre entschieden, nicht über eine PID

Der Worker hält für seine Lebensdauer eine exklusive SQLite-Transaktion auf einer **eigenen** Sperrdatei neben der Anwendungsdatenbank (`worker.lock` im selben Volume, `busy_timeout = 0`, **kein WAL**, `BEGIN EXCLUSIVE` ohne Commit). Ein zweiter Worker bekommt sofort `SQLITE_BUSY` und weiß damit ohne jede Interpretation, dass ein anderer lebt. Endet der Besitzer — sauber, per SIGKILL, per Stromausfall —, gibt der Kernel den Dateideskriptor und damit die Sperre frei.

Die Tabelle `worker_ownership` bleibt, aber ihre Rolle ändert sich: Sie **berichtet** wer besitzt (PID, seit wann) für die deutsche Konfliktmeldung. Sie **entscheidet** nichts mehr. Damit entfällt auch die Migration, die eine Instanzkennung gebraucht hätte.

Die Sperrdatei ist eine eigene Datei und nicht die Anwendungsdatenbank, weil letztere WAL braucht und von der App gleichzeitig geschrieben wird — eine dauerhaft gehaltene exklusive Transaktion darauf würde die App blockieren.

Sie läuft ohne WAL. **Korrigiert nach Messung:** Ursprünglich stand hier, WAL nehme bei `BEGIN EXCLUSIVE` keine dateiweite Sperre und „kein WAL“ sei deshalb tragend. Das ist falsch — unter WAL wird ein zweiter Schreiber ebenso abgewiesen (siehe [docs/findings/worker-sperre.md](../../../docs/findings/worker-sperre.md)). Die Wahl bleibt trotzdem: Ohne WAL entstehen keine `-wal`- und `-shm`-Beidateien, die nach einem harten Prozesstod zurückbleiben und beim nächsten Öffnen behandelt werden müssen. Das ist eine Vereinfachung an genau der Stelle, an der es um die Erholung nach einem harten Prozesstod geht — nicht die Bedingung dafür, dass der Mechanismus funktioniert.

Schützt die Invariante „Per-Datenbank genau ein Worker“ und die Fail-closed-Regel, die dadurch erstmals eine tragfähige Grundlage bekommt: Die Sperre ist gehalten oder nicht, ein Zwischenzustand existiert nicht. Fail-closed greift nur noch, wenn die Sperrdatei selbst nicht geöffnet werden kann.

*Verworfen:*

- **Heartbeat mit Ablaufzeit.** Wäre eine Altersschwelle, und genau die ist in `scheduling` ausgeschlossen — sie ist für jeden Zeitplan außer dem einen falsch, für den sie gewählt wurde. Bei einem täglichen Lauf müsste sie großzügig sein, und dann verzögert sie jeden Neustart nach einem Absturz um genau diese Spanne.
- **Instanzkennung neben der PID, sonst unverändert.** Der ursprüngliche Vorschlag. Er erkennt den fremden Anspruch korrekt — kann ihn aber nicht beurteilen: „andere Instanz, Lebendigkeit unbekannt“ trifft auf Fail-closed und ergibt denselben Dauer-Deadlock, nur mit besserer Begründung.
- **Container-ID oder Hostname als Instanz.** `docker restart` verwendet denselben Container weiter, also dieselbe Kennung und wieder PID 1. Der Fehler bliebe für den häufigsten Neustartweg bestehen.
- **`/proc/sys/kernel/random/boot_id`.** Für alle Container eines Hosts identisch, unterscheidet also die beiden Fälle nicht, die unterschieden werden müssen.
- **Namespace-Inode aus `/proc/self/ns/pid`.** Linux-only, bricht den lokalen Windows-Betrieb, und ein gespeicherter Inode belegt ohnehin nicht, dass der Namensraum noch existiert.

### D2: Ein Image, drei Rollen über das Kommando

Multi-Stage-Build: Der Builder installiert alle Abhängigkeiten und baut; das Laufzeit-Image (`node:24-slim`, Nicht-Root) trägt nur Produktionsabhängigkeiten, den Next-Standalone-Output, den gebündelten Worker und den `drizzle/`-Ordner. Ein Image für Migration, App und Worker. Die App-Version und die Worker-Version können damit nie auseinanderlaufen — was gegen eine gemeinsame Datenbank die eigentliche Gefahr wäre.

**Vereinfacht am 30.12.2026:** Der Builder hat keinen Compiler mehr. `better-sqlite3` 13 bringt für jede Plattform eine fertige Binärdatei im Paket mit, und sein Installationsskript tut dann nichts, außer vorher Python und einen Compiler zu verlangen. Damit entsteht im Builder nur noch JavaScript, und er läuft auf dem Prozessor der bauenden Maschine statt emuliert auf dem des Ziels. Dabei ist eine Falle: Next nimmt in die Standalone-Ausgabe nur die Binärdateien des eigenen Prozessors auf, ein auf amd64 gebautes arm64-Image fände also keine. `outputFileTracingIncludes` in [next.config.ts](../../../next.config.ts) nimmt beide mit.

Am Ende des Dockerfiles starten Migration, Worker und App je einmal, als der Benutzer, als der sie später laufen, und je Prozessor. Ein Image, das nicht startet, entsteht damit gar nicht erst.

Der Worker wird mit esbuild zu einer Datei gebündelt (`better-sqlite3` extern), statt mit `tsx` aus dem Quelltext zu laufen. `tsx` ist eine Entwicklungsabhängigkeit und hätte im veröffentlichten Image nichts zu suchen; das Bündeln löst außerdem die `@/`-Aliase, die `tsc` allein nicht umschreibt. esbuild kommt über die vorhandene Vite-/Vitest-Kette bereits mit.

*Verworfen:* **Drei getrennte Images.** Dreifache Build-Zeit, dreifacher Registry-Platz, und die Versionsgleichheit von App und Worker wäre wieder eine Betriebsdisziplin statt einer Eigenschaft. **`tsx` im Laufzeit-Image** — kleinerer Aufwand jetzt, Entwicklungsabhängigkeiten in der Auslieferung dauerhaft. **`tsc` plus Alias-Auflösung zur Laufzeit** — zusätzliche Laufzeitabhängigkeit für ein reines Build-Problem.

### D3: Migration als eigener, einmaliger Dienst

Ein Dienst `migrate` läuft das Schema hoch und endet; `app` und `worker` starten über `depends_on: service_completed_successfully`. Damit ist die Reihenfolge eine Eigenschaft des Stacks und nicht ein Rennen zweier Entrypoints, und eine fehlgeschlagene Migration hält beide Prozesse an, statt sie gegen ein unvollständiges Schema laufen zu lassen.

*Verworfen:* **Migration im Entrypoint beider Dienste.** Zwei gleichzeitige Migrationsläufe auf einer SQLite-Datei; dass das gut geht, wäre eine Wette auf Drizzles Migrationstabelle unter Nebenläufigkeit — eine Zusicherung, die niemand gibt. **Migration nur im App-Entrypoint.** Der Worker startet dann eventuell zuerst und trifft auf ein fehlendes Schema.

`src/db/migrate.ts` leitet den `drizzle/`-Pfad heute aus `import.meta.url` ab. Nach dem Bündeln stimmt diese Ableitung nicht mehr — der Ordner wird an einen festen Ort im Image kopiert und der Pfad überschreibbar gemacht.

### D4: Benanntes Volume, kein Bind-Mount

Die Datenbank liegt in einem benannten Volume. WAL und dessen Shared-Memory-Sperren setzen ein Dateisystem voraus, das Sperren einhält; die Brücke ins Windows-Dateisystem (9p/virtiofs) tut das nicht verlässlich, und der Ausfall sieht aus wie sporadisches „database is locked“ statt wie ein Konfigurationsfehler. Die Sperrdatei aus D1 liegt aus demselben Grund im selben Volume.

Preis: `data/app.db` ist für den Empfänger keine Datei im Explorer mehr. Deshalb liefert die Dokumentation je einen Befehl für Sicherung und Wiederherstellung des Volumes — die Sicherung mit gestopptem Stack, damit WAL konsistent mitkommt.

*Verworfen:* **Bind-Mount auf ein Host-Verzeichnis.** Bequemer für Sicherungen, aber genau der Fall, für den WAL keine Garantie gibt. Ein sporadischer Sperrfehler beim Empfänger ist nicht diagnostizierbar.

**Ergänzt am 31.12.2026:** Gesichert wird jetzt von selbst und ohne den Stack anzuhalten. Auf dem eigenen Server liegen die Daten in einem Ordner; warum das dort geht, steht in [push-geht-live D8](../push-geht-live/design.md).

### D5: Unter welchen Adressen die App antwortet, entscheidet eine Stelle, je Anfrage

[proxy.ts](../../../proxy.ts) hält jede Anfrage gegen `APP_ORIGINS`; die Regeln stehen als reine Funktion in [src/lib/origins.ts](../../../src/lib/origins.ts). IP-Adressen, Rechnernamen ohne Punkt und `.local`-Namen gelten ohne Eintrag, jeder andere Name muss eingetragen sein — auch fürs Lesen. Ein Schreibvorgang muss zusätzlich von der Adresse kommen, an die er geht, oder von einer eingetragenen. Verschweigt der Proxy den aufgerufenen Namen, reicht `proxy.ts` ihn an Next weiter, damit dessen eigene Prüfung zum selben Ergebnis kommt.

**Ergänzt am 31.12.2026 nach einer Sicherheitsprüfung.** Geprüft wird jeder Name, den eine Anfrage trägt: `Host` und jeder Eintrag von `X-Forwarded-Host`. Vorher ersetzte der weitergereichte Name den `Host`. Eine Webseite darf diesen Header aber selbst setzen, und mit einem eingetragenen Namen darin war sie an der Prüfung vorbei. Ausnahmen für einzelne Adressen gibt es nicht mehr, weil die für Nexts eigene Dateien auch auf `/icon.svgx` passte. Die eingetragenen Namen nennt nur noch das Log: Die Ablehnung liest auch die Seite, gegen die sie sich richtet.

**Ersetzt am 30.12.2026 nach Messung.** Ursprünglich füllte `APP_ORIGINS` die Option `serverActions.allowedOrigins` in `next.config.ts`, und eine Middleware protokollierte Abweichungen, ohne zu entscheiden. Am echten Standalone-Server zeigte sich:

- **Die Einstellung war im Container wirkungslos.** Der Standalone-Server trägt die Konfiguration, wie sie beim *Bau* war; dort gibt es kein `APP_ORIGINS`. Hinter einem Proxy, der den Namen verschweigt, blieb jedes Speichern abgelehnt, obwohl er eingetragen war.
- **Die Protokollzeile war in beide Richtungen falsch.** Sie meldete „abgelehnt“ für Schreibvorgänge, die Next angenommen hatte.
- **Ein fremder Name, der auf die Installation zeigt, durfte lesen und schreiben** (DNS-Rebinding). Ursprung und Host stimmen dabei überein, mehr prüft Next nicht.

Dass der Eintrag nun auch zum Lesen nötig ist, macht den Fehler zugleich auffindbar: Statt einer scheinbar gesunden App, in der nichts zu speichern ist, erscheint sofort der Name, der fehlt.

*Verworfen:* **Den weitergereichten Host ungeprüft übernehmen.** Das ist der Angriff, gegen den die Prüfung existiert — der Header ist frei setzbar. **Nur dokumentieren, dass der Proxy `X-Forwarded-Host` setzen muss.** Verlagert einen unvermeidbaren Fehlerfall in eine Anleitung und lässt sein Symptom unerklärt. **`allowedOrigins` beim Start in die gebaute Konfiguration schreiben.** Griffe in Next' Bauergebnis ein und ließe das Rebinding offen.

### D6: Die Zeitzone wird explizit an den Zeitplan übergeben

`WORKER_TZ` (Rückfall auf `TZ`, dann `Europe/Berlin`) wird als `timezone`-Option an `cron.schedule` übergeben und in der Startausgabe genannt. Explizit statt implizit, weil eine aus der Prozessumgebung geerbte Zone nicht zuverlässig benennbar ist — und eine Ausgabe, die den Zeitplan nennt, aber die Zone rät, wäre genau die Sorte Systemaussage, die dieses Projekt nicht macht.

*Verworfen:* **Nur `TZ` im Container setzen und darauf vertrauen.** Funktioniert meistens und ist nicht überprüfbar; die Abweichung zeigt sich nur als „läuft zur falschen Zeit“.

### D7: Multi-Arch-Build in GitHub Actions, veröffentlicht in GHCR

`docker/build-push-action` mit buildx, Ziele `linux/amd64` und `linux/arm64`, ausgelöst über einen Versions-Tag. Die Compose zeigt auf einen **festen Versions-Tag**, nicht auf `latest`: Der Empfänger soll durch ein Redeploy nicht ungefragt eine neue Version bekommen, und ein Update soll eine Zeile sein, die er bewusst ändert.

*Verworfen:* **Bau auf dem Zielhost aus dem Git-Repo.** Portainer kann es, aber dann kompiliert der Empfänger `better-sqlite3` — der erste Deploy dauert Minuten und scheitert im Fehlerfall mit einer Compiler-Ausgabe, die niemand sieht außer ihm.

**Ergänzt am 31.12.2026:** Der Versions-Tag bleibt der Weg für andere. Der eigene Server folgt jedem Push auf `main`, siehe [push-geht-live](../push-geht-live/design.md).

### D8: Portainer bekommt Werte über Stack-Variablen, nicht über eine `.env`-Datei

Die Compose referenziert Konfiguration als `${VAR}` unter `environment:` statt über `env_file:`. Ein im Portainer-Webeditor angelegter Stack hat keine Datei neben sich; `env_file:` würde dort schlicht fehlschlagen. Über `${VAR}` füllt Portainer seine Stack-Variablenmaske — was auch die Bedienung ist, die der Empfänger erwartet.

`.env` bleibt für den lokalen Betrieb unverändert gültig, weil `docker compose` im Verzeichnis dieselben Variablen von dort interpoliert.

### D9: Der Healthcheck fragt den Prozess, nicht die Daten

Eine minimale Route antwortet ohne Datenbankzugriff. Ein Healthcheck, der die Datenbank liest, macht eine vorübergehende Sperrkonkurrenz zu einem Container-Neustart — und Neustarts sind das Letzte, was ein Sperrproblem braucht. Der Worker bekommt keinen HTTP-Healthcheck; ob er arbeitet, beantwortet das Laufprotokoll, und das ist bereits die dokumentierte Antwort auf diese Frage.

Deshalb steht die Prüfung in der Compose beim App-Dienst und nicht im Dockerfile: Was das Image vorgibt, gilt für alle drei Rollen, und der Worker stünde dauerhaft auf „unhealthy“.

### D10: Jeder Dienst bekommt nur, was er benutzt

Die Migration keine Zugangsdaten, der Worker den Such- und den Benachrichtigungsschlüssel, die App nur den des Definitionschats. Die Einstellungen und das Onboarding zeigen an, ob die anderen beiden hinterlegt sind; genau das erfährt die App, als `${SERPAPI_KEY:+…}`, und nicht den Wert. Sie ist der Prozess, der im Netz antwortet. Alle drei laufen ohne Linux-Capabilities und mit `no-new-privileges`.

Ihr Dateisystem ist schreibgeschützt bis auf das Volume und ein flüchtiges `/tmp`, und die Programmdateien gehören root. Zunächst war das verworfen, weil Next zur Laufzeit in sein eigenes Verzeichnis schreibt (`.next/server/route-cache`) und sich die Folge ohne Docker nicht ansehen ließ. Am 31.12.2026 ausprobiert: Es war nur die zwischengespeicherte Kopie des Seitensymbols. Sie bleibt jetzt im Arbeitsspeicher (`isrFlushToDisk: false`), sonst stünde bei jedem Aufruf ein Schreibfehler im Log.

### D11: Die Kennung des Baus ist im Image unbrauchbar

Next lässt eine Anfrage an `proxy.ts` vorbei, deren Header `x-prerender-revalidate` die Kennung des Baus trägt; so erneuert es sonst vorab erzeugte Seiten, die es hier nicht gibt. Die Kennung steht in `.next/server/preview-props.json` und damit im Image. Wer es ziehen kann, hätte mit ihr unter jedem Namen lesen und schreiben können (gemessen am 31.12.2026).

Das Dockerfile hängt ihr einen Zeilenumbruch an. Den kann kein Header enthalten, also kann keine Anfrage sie mehr nennen. Das greift in Nexts Bauergebnis ein, was D5 für `allowedOrigins` verworfen hat. Hier führt kein anderer Weg zum Ziel, und ein Fehlschlag bleibt nicht unbemerkt: Die Startprobe schickt bei jedem Bau eine Anfrage mit der Kennung und bricht ihn ab, sobald sie beantwortet wird.

*Verworfen:* **Den Header in `next.config.ts` mit einer Umleitungsregel abfangen.** Solche Regeln gelten nicht für Adressen unter `/_next`, und darüber ließ sich weiter schreiben (gemessen). **Bei jedem Start eine neue Kennung erzeugen.** Dafür müsste das Programm sein eigenes Verzeichnis beschreiben können, und D10 verbietet genau das. **Den Header im laufenden Server entfernen.** Der Eingriff stünde erst nach den ersten Anfragen bereit und fiele nicht auf, wenn er ausbliebe. **Das dem Reverse Proxy überlassen.** Nicht jede Installation hat einen, und niemand würde bemerken, dass die Regel fehlt.

## Risks / Trade-offs

- **[D1 gilt nur, wo es gemessen ist]** → Der Zwei-Prozess-Test inklusive `SIGKILL` hält unter Windows und seit dem 31.12.2026 unter Linux, dort auch mit zwei Containern an einem Volume (siehe [docs/findings/worker-sperre.md](../../../docs/findings/worker-sperre.md)). Die Gegenprobe hat dabei die ursprüngliche WAL-Begründung widerlegt, ohne die Entscheidung zu kippen. Auf einem NAS mit anderem Kernel und Dateisystem ist er zu wiederholen.
- **[arm64 läuft beim Bau unter QEMU]** → Seit der Builder nichts mehr übersetzt, betrifft das nur noch die zweite Stufe des Dockerfiles samt ihrer Startprobe. Scheitert Node dort an der Emulation, arm64 auf einen nativen Runner legen. Auf dem eigenen Rechner lief sie am 31.12.2026 durch.
- **[Nicht-Root-Prozess trifft auf ein Volume mit fremden Besitzverhältnissen]** → Klassischer „permission denied“ beim ersten Start. **Umgesetzt anders als hier zunächst geplant:** Der Entrypoint korrigiert nichts, weil er dafür als Root starten müsste. Stattdessen legt das Image `/app/data` mit festem UID/GID 10001 an, und ein *frisch angelegtes* benanntes Volume übernimmt diese Rechte — der Container läuft dadurch zu keinem Zeitpunkt als Root. Der Entrypoint prüft nur noch, ob das Verzeichnis beschreibbar ist, und bricht mit eigener Meldung ab. Das deckt den Rest ab: ein weiterverwendetes Volume oder ein Bind-Mount, wo die Übernahme nicht greift. Am 31.12.2026 bestätigt.
- **[Die Auslieferung hat keine Authentifizierung]** → Wird dokumentiert statt behoben, und die Dokumentation nennt den Reverse Proxy als den Ort, an dem sie hinzukommt. Das ist ehrlich, aber es bleibt ein Werkzeug, das jeder im Netz leeren kann.
- **[Standalone-Output und Server Actions gehören zum Teil unverifizierten Next-Verhalten]** → Berechtigt: Die Messung am 30.12.2026 hat die erste Fassung von D5 widerlegt. Seither am Standalone-Server mit nachgestellten Proxys belegt, siehe [docs/findings/container-auslieferung.md](../../../docs/findings/container-auslieferung.md).
- **[Der Empfänger kann eine kaputte Konfiguration nicht von einem kaputten Programm unterscheiden]** → Deshalb ist die Startausgabe (Ursprünge, Zeitzone, Zeitplan, fehlende Zugangsdaten) Teil des Umfangs und nicht Beiwerk. Sie ist das Einzige, was er zurückmelden kann.

## Migration Plan

1. D1 zuerst, allein, mit echtem Zwei-Prozess- und Kill-Test — lokal, ohne Container. Er ist auch ohne Auslieferung eine Korrektur und darf nicht mit der Verpackung zusammen scheitern.
2. Zeitzone und Ursprünge, weiterhin lokal überprüfbar.
3. Dockerfile und Compose, lokal mit `docker compose up` gegen dasselbe Repository.
4. Kill- und Neustart-Szenarien im Container.
5. Erst danach der Veröffentlichungs-Workflow und die Empfänger-Dokumentation.

Rückfall: Der Stack ist additiv. Nichts am lokalen Ablauf hängt vom Image ab, und der Ownership-Fix ist für den lokalen Betrieb ebenfalls eine Verbesserung. Wird die Auslieferung verworfen, bleiben die Schritte 1 und 2 sinnvoll bestehen.

## Open Questions

- **Sichtbarkeit des GHCR-Pakets** → **Öffentlich, entschieden am 31.12.2026.** Bis dahin galt: privat, und jeder Empfänger meldet sich mit einem eigenen Token an. Das Image enthält aber weder Daten noch Schlüssel, und sein Quelltext ist ohnehin öffentlich. Ohne die Anmeldung fällt auch die Hürde weg, an der ein Stack mit `denied` scheitert, ohne dass jemand erfährt, was fehlt. Umzustellen war nichts: Vom ersten Push an ließ es sich ohne Anmeldung laden.
- **Wird eine `docker-compose.dev.yml` mitgeliefert?** → **Nein, entschieden.** Entwicklung bleibt `pnpm dev` und `pnpm worker`. Ein zweiter Compose-Pfad wäre ein zweiter Weg, denselben Stack zu starten, und die beiden würden auseinanderlaufen — ausgerechnet an der Konfiguration, deren Auseinanderlaufen dieser Change beheben soll.
- **Bekommt der Empfänger den Seed-Befehl zu Gesicht?** → **Nein, entschieden.** `db:seed` leert die Anwendungstabellen. In einer Auslieferung ist er ein Knopf, der die Daten löscht, ohne dass die Benennung das nahelegt. Er bleibt ein Entwicklungsbefehl und ist im Image nicht erreichbar — dort liegt kein `tsx` und kein Quelltext.
