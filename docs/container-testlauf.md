# Container-Testlauf

Die Schritte, mit denen sich der Stack auf einem Rechner mit Docker abnehmen
lässt. Die Nummern in Klammern sind die Aufgaben des Changes
`container-auslieferung`.

**Stand 31.12.2026:** Die Schritte 1 bis 8 sind auf Docker Desktop unter Windows
durchlaufen, die Ergebnisse stehen in
[findings/container-auslieferung.md](findings/container-auslieferung.md). Offen
sind der Neustart des Rechners (Ende von Schritt 5) und die Veröffentlichung
(Schritt 9). Auf einem anderen Zielsystem, etwa einem NAS, sind mindestens die
Schritte 1 und 5 zu wiederholen.

Nach jedem Schritt steht, **was zu sehen sein muss**. Ein Schritt, dessen
Erwartung nicht eintritt, ist ein Befund und kein Grund weiterzugehen.

> **Achtung:** Die Schritte 2 und 7 löschen das Volume `preisalarm-data`. Läuft
> auf dem Rechner schon eine echte Installation, zuerst sichern (README,
> „Daten sichern“) oder einen anderen Rechner nehmen.

Alle Befehle stehen einzeilig und ohne Shell-Tricks, damit sie in PowerShell
genauso funktionieren wie in Bash.

## Vorbereitung

Docker Engine ab Version 23, dazu Compose v2. Im Projektverzeichnis eine `.env`
mit mindestens `SERPAPI_KEY` und `ANTHROPIC_API_KEY`; die Compose liest dieselben
Namen.

Damit nicht bei jedem Befehl beide Dateien genannt werden müssen, einmal bauen:

```
docker compose -f docker-compose.yml -f docker-compose.build.yml build --progress=plain
```

**Erwartet:** Der Bau läuft durch. Gegen Ende startet das Dockerfile alle drei
Dienste einmal gegen eine Wegwerf-Datenbank. In der Ausgabe stehen „Migrations
applied to /tmp/probe/app.db“, die Zusammenfassung eines leeren Laufs und
„Ready in …“. Scheitert der Bau an dieser Stelle, startet einer der Dienste
nicht, und die Meldung sagt, welcher.

Das Image trägt danach den Namen aus `docker-compose.yml`. Alle weiteren Befehle
benutzen es und ziehen nichts aus der Registry.

## 1. Die Sperre unter Linux (Aufgabe 1.3, Linux-Hälfte)

Der Kern des ganzen Umbaus. Warum das eine eigene Messung ist: Eine Dateisperre
ist keine Funktion dieses Projekts, sondern des Betriebssystems, und Windows und
Linux benutzen dafür verschiedene Mechanismen — `LockFileEx` gegen POSIX-
Advisory-Locks über `fcntl`. Die Windows-Messung sagt über Linux nichts aus.

Das Dateisystem gehört mit dazu, deshalb läuft die Probe auf einem **benannten
Volume** und nicht im temporären Verzeichnis des Containers: Dort läge sie auf
overlayfs, und das ist nicht der Ort, an dem die echte Sperrdatei später liegt.

```
docker build --target builder -t preisalarm-probe .
docker run --rm -v preisalarm-probe:/probe preisalarm-probe pnpm exec tsx scripts/lock-probe.ts /probe
docker volume rm preisalarm-probe
docker image rm preisalarm-probe
```

**Erwartet:** Plattform `linux`, vier Zeilen `OK`, zuletzt „Die Annahme aus D1
hält auf dieser Plattform, für /probe/…“. Vor allem die zweite Zeile: Nach
`SIGKILL` des Halters ist die Sperre sofort frei.

**Wenn nicht:** Hier abbrechen. Dann trägt D1 unter Linux nicht, und der
Mechanismus muss auf einen Heartbeat umgestellt werden — mitsamt der
`scheduling`-Delta.

### Auf Windows testen, auf dem NAS betreiben

Docker Desktop unter Windows führt Container in einer echten Linux-VM (WSL2)
aus. Dieser Schritt ist dort also bereits ein echter Linux-Test und muss nicht
aufs Zielsystem warten.

Was er **nicht** vorwegnimmt: Das NAS hat einen anderen Kernel, ein anderes
Dateisystem unter dem Volume und andere Last. Beim Umzug dorthin sind deshalb
**Schritt 1 und Schritt 5 zu wiederholen** — die beiden, die etwas über die
Sperre behaupten. Der Rest (Reihenfolge der Dienste, Adressen, Zeitzone) hängt
nicht am Betriebssystem und muss nicht zweimal geprüft werden.

## 2. Erststart gegen ein leeres Volume (5.8, 6.4)

```
docker compose down -v
docker compose up -d
docker compose logs migrate
docker compose ps -a
```

**Erwartet:** `migrate` ist mit Code 0 beendet, `app` und `worker` laufen, und
`app` steht nach spätestens einer Minute auf `healthy`. Beim `worker` steht keine
Gesundheitsangabe: Er hat keine Adresse, die man fragen könnte. Im Log von
`migrate` steht „Migrations applied to /app/data/app.db“.
`http://localhost:3000` zeigt das Onboarding, nicht einen Fehler.

Jeder Dienst kennt nur die Zugangsdaten, die er benutzt:

```
docker compose exec app printenv SERPAPI_KEY
docker compose exec worker printenv ANTHROPIC_API_KEY
```

**Erwartet:** Beim ersten „liegt beim Worker“ statt des Schlüssels, beim zweiten
gar nichts.

Dass das Image keine Geheimnisse enthält, gehört mit dazu:

```
docker compose run --rm --no-deps --entrypoint sh worker -c "find /app -xdev -name '.env*' -o -name '*.db'"
```

**Erwartet:** Keine Ausgabe.

## 3. Rechte auf dem Volume (5.6)

Bereits durch Schritt 2 belegt, wenn die App startet: Der Container läuft als
UID 10001 und muss in `/app/data` schreiben können.

**Erwartet:** Keine Meldung „ist für Benutzer 10001 nicht beschreibbar“ in den
Logs von `migrate`, `app` oder `worker`.

Umgekehrt darf nichts darin sein eigenes Programm ändern können:

```
docker compose exec app sh -c "touch /app/server.js"
```

**Erwartet:** „Permission denied“.

## 4. Zeitzone (6.7)

```
docker compose logs worker
```

**Erwartet:** Eine Zeile `Zeitzone          : Europe/Berlin` direkt unter dem
Zeitplan. Gegenprobe mit einem falschen Namen:

```
docker compose run --rm --no-deps -e WORKER_TZ=Europe/Berln worker
```

**Erwartet:** „Europe/Berln“ wird als unbekannte Zeitzone genannt, und der Worker
startet **nicht**. Er darf nicht auf den Standard ausweichen.

## 5. Der eigentliche Abnahmetest (6.6)

Der Fall, für den der Sperrumbau existiert. Kein Ersatz, kein Äquivalent.

```
docker compose exec worker sh -c "kill -9 -1"
docker compose ps -a worker
docker compose logs worker --tail 25
```

Der Befehl tötet den Prozess **im** Container, wie es ein Speichermangel täte.
`docker kill` wäre hier das falsche Mittel: Docker hält das für ein Anhalten von
Hand, und `restart: unless-stopped` startet den Container dann absichtlich nicht
wieder.

**Erwartet:** Der Container kommt von selbst zurück und wartet auf den Zeitplan.
Es darf **keine** Meldung „Ein anderer Worker … verwendet bereits diese
Datenbank“ erscheinen — und kein Eingriff in die Datenbank nötig sein.

Das ist der Punkt, an dem die alte PID-Prüfung dauerhaft steckengeblieben wäre:
Der neue Worker hat wieder dieselbe Prozessnummer und hätte seinen eigenen
verwaisten Eintrag als lebendigen Besitzer gelesen.

Dasselbe für den Neustart des Rechners (oder von Docker Desktop), danach:

```
docker compose ps -a
```

**Erwartet:** `app` und `worker` laufen wieder, der Worker hat Besitz genommen.

## 6. Zweiter Worker wird abgewiesen

Die Gegenprobe zu Schritt 5 — die Sperre muss ja auch greifen:

```
docker compose run --rm --no-deps worker
```

**Erwartet:** Beendet sich sofort mit „Ein anderer Worker (Prozess …, seit …)
verwendet bereits diese Datenbank.“ und Status 1. Kein Suchkontingent verbraucht.

## 7. Fehlgeschlagene Migration hält den Stack an (6.5)

```
docker compose down
docker compose run --rm --no-deps --entrypoint sh worker -c "echo kaputt > /app/data/app.db"
docker compose up -d
docker compose ps -a
```

**Erwartet:** `migrate` scheitert mit „file is not a database“, `app` und
`worker` starten **nicht**. Danach aufräumen: `docker compose down -v`.

## 8. Eigene Namen und Reverse Proxy (6.8)

**Ohne `APP_ORIGINS`** den Stack starten und die App über den Proxy unter ihrem
eigenen Namen öffnen.
**Erwartet:** „Zugriff abgelehnt“, mit dem Namen, der in `APP_ORIGINS` gehört.
Verschweigt der Proxy der App den Namen, laden die Seiten, und die Meldung
erscheint beim ersten Speichern. In beiden Fällen steht sie auch im Log von
`app`.

**Mit `APP_ORIGINS=<name>` in der `.env`**, danach `docker compose up -d`.
**Erwartet:** Die Seiten laden, und ein Speichern (Produkt pausieren, Preisziel
ändern) funktioniert.

## 9. Veröffentlichung (7.2, 7.4)

Erst wenn 1–8 durch sind:

```
git tag v0.1.0
git push origin v0.1.0
```

**Erwartet:** Der Workflow prüft, baut amd64 und arm64 und legt genau einen Tag
in der Registry ab: `0.1.0`, kein `latest`.

**Zu notieren:** die Bauzeit. Emuliert wird für arm64 nur noch die zweite Stufe
samt der Startprobe; gebaut wird auf dem Prozessor des Runners. Bricht die Probe
für arm64 ab, während sie für amd64 durchläuft, ist das ein echter Befund: Das
Image würde dort nicht starten.

Das Paket **bleibt privat** — das ist GHCRs Vorgabe, es ist also nichts zu tun
außer sie nicht zu ändern. Zu prüfen ist stattdessen der Zugang, und zwar aus
der Rolle des Empfängers:

```
docker logout ghcr.io
docker pull ghcr.io/krystianschmidt/preisalarm:0.1.0
docker login ghcr.io -u <NAME>
docker pull ghcr.io/krystianschmidt/preisalarm:0.1.0
```

**Erwartet:** Der erste Pull muss mit `denied` scheitern — gelänge er, wäre das
Paket öffentlich und die Entscheidung unbemerkt gekippt. Der zweite muss
gelingen. (`docker login` fragt nach dem Token; so landet es nicht in der
Befehlshistorie.)

Das Token dafür ist das des Empfängers mit `read:packages`, nicht deines. Prüfe
es mit einem Token, das genau diese eine Berechtigung hat; sonst prüfst du deinen
eigenen Vollzugriff und nicht den Weg, den er gehen wird.

**Steht kein arm64-Gerät zur Verfügung, bleibt arm64 bis auf die Startprobe
ungetestet** und wird auch so festgehalten, statt als geprüft zu gelten.

## Nach dem Durchlauf

Ergebnisse in [findings/container-auslieferung.md](findings/container-auslieferung.md)
eintragen: Was gemessen wurde, wandert von „Nicht geprüft“ nach „Geprüft“, mit
Datum. Was nicht lief, bleibt stehen, wo es steht.
