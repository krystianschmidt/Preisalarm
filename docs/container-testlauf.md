# Container-Testlauf

Die Schritte, die auf einer Maschine mit laufendem Docker-Daemon nachzuholen
sind. Sie entsprechen den offenen Aufgaben des Changes `container-auslieferung`;
die Nummern stehen dabei.

Bis diese Liste durchlaufen ist, ist die Auslieferung geschrieben und nicht
belegt — siehe [findings/container-auslieferung.md](findings/container-auslieferung.md).

Nach jedem Schritt steht, **was zu sehen sein muss**. Ein Schritt, dessen
Erwartung nicht eintritt, ist ein Befund und kein Grund weiterzugehen.

## Vorbereitung

`.env` im Projektverzeichnis mit mindestens `SERPAPI_KEY` und
`ANTHROPIC_API_KEY`. Die Compose liest dieselben Namen.

```bash
docker compose -f docker-compose.yml -f docker-compose.build.yml build
```

**Erwartet:** Der Build läuft durch. Die Builder-Stufe installiert
`better-sqlite3`; falls kein passendes Prebuild existiert, übersetzt sie es mit
der mitgelieferten Toolchain.

## 1. Die Sperre unter Linux (Aufgabe 1.3, Linux-Hälfte)

Der Kern des ganzen Umbaus. Warum das eine eigene Messung ist: Eine Dateisperre
ist keine Funktion dieses Projekts, sondern des Betriebssystems, und Windows und
Linux benutzen dafür verschiedene Mechanismen — `LockFileEx` gegen POSIX-
Advisory-Locks über `fcntl`. Die Windows-Messung sagt über Linux nichts aus.

Das Dateisystem gehört mit dazu, deshalb läuft die Probe auf dem **benannten
Volume** und nicht im temporären Verzeichnis des Containers: Dort läge sie auf
overlayfs, und das ist nicht der Ort, an dem die echte Sperrdatei später liegt.

```bash
docker compose -f docker-compose.yml -f docker-compose.build.yml run --rm \
  --entrypoint sh worker -c "node -e \"process.exit(0)\"" && \
docker run --rm \
  -v "$PWD":/src -w /src \
  -v "$(docker volume ls -q --filter name=preisalarm-data | head -1)":/app/data \
  node:24-slim \
  sh -c "corepack enable pnpm && pnpm install --frozen-lockfile && pnpm exec tsx scripts/lock-probe.ts /app/data"
```

Existiert das Volume noch nicht, genügt vorher ein `docker compose up -d` und
`docker compose down` — oder ersatzweise `docker volume create preisalarm-probe`
und dieses einhängen.

**Erwartet:** Vier Zeilen `OK`, zuletzt „Die Annahme aus D1 hält auf dieser
Plattform, für /app/data/…". Vor allem die zweite Zeile: Nach `SIGKILL` des
Halters ist die Sperre sofort frei.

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
Sperre behaupten. Der Rest (Reihenfolge der Dienste, Ursprünge, Zeitzone) hängt
nicht am Betriebssystem und muss nicht zweimal geprüft werden.

## 2. Erststart gegen ein leeres Volume (6.4, 5.8)

```bash
docker compose down -v          # entfernt auch das Volume des Projekts
docker compose -f docker-compose.yml -f docker-compose.build.yml up -d
docker compose logs migrate
docker compose ps
```

**Erwartet:** `migrate` ist mit Code 0 beendet, `app` und `worker` laufen. Im
Log von `migrate` steht „Migrations applied to /app/data/app.db".
`http://localhost:3000` zeigt das Onboarding, nicht einen Fehler.

Dass das Image keine Geheimnisse enthält, gehört mit dazu:

```bash
# Der Tag ist der aus docker-compose.yml — beim lokalen Bauen wird er ebenso
# vergeben, auch solange OWNER noch ein Platzhalter ist.
IMAGE=$(grep -oE 'ghcr\.io/\S+' docker-compose.yml | head -1)
docker run --rm --entrypoint sh "$IMAGE" -c "ls -A /app/data; ls /app"
docker run --rm --entrypoint sh "$IMAGE" -c "find /app -name '.env' -o -name '*.db' | head"
```

**Erwartet:** `/app/data` ist leer, es liegt keine `.env` und keine `.db` im
Image.

## 3. Rechte auf dem Volume (5.6)

Bereits durch Schritt 2 belegt, wenn die App startet: Der Container läuft als
UID 10001 und muss in `/app/data` schreiben können.

**Erwartet:** Keine Meldung „ist für Benutzer 10001 nicht beschreibbar" in den
Logs von `app` oder `worker`.

## 4. Zeitzone (6.7)

```bash
docker compose logs worker | head -20
```

**Erwartet:** Eine Zeile `Zeitzone          : Europe/Berlin` direkt unter dem
Zeitplan. Gegenprobe mit einem falschen Namen:

```bash
WORKER_TZ=Europe/Berln docker compose -f docker-compose.yml -f docker-compose.build.yml up worker
```

**Erwartet:** Der Worker startet **nicht** und nennt „Europe/Berln" als
unbekannte Zeitzone. Er darf nicht auf den Standard ausweichen.

## 5. Der eigentliche Abnahmetest (6.6)

Der Fall, für den der Sperrumbau existiert. Kein Ersatz, kein Äquivalent.

```bash
docker compose kill -s SIGKILL worker
sleep 10
docker compose ps worker
docker compose logs worker --tail 25
```

Ein zusätzlicher Startbefehl ist meist nicht nötig: `restart: unless-stopped`
bringt den Container nach dem Kill von selbst zurück — genau der Ablauf, der
beim Empfänger eintritt. Bleibt er unten, von Hand nachhelfen:

```bash
docker compose start worker && sleep 5 && docker compose logs worker --tail 25
```

**Erwartet:** Der Worker läuft wieder und wartet auf den Zeitplan. Es darf
**keine** Meldung „Ein anderer Worker verwendet bereits diese Datenbank"
erscheinen — und kein Eingriff in die Datenbank nötig sein.

Das ist der Punkt, an dem die alte PID-Prüfung dauerhaft steckengeblieben wäre:
Der neue Worker ist wieder PID 1 und hätte seinen eigenen verwaisten Eintrag als
lebendigen Besitzer gelesen.

Dasselbe für den Host-Neustart:

```bash
sudo reboot        # oder Docker Desktop neu starten
docker compose ps
```

**Erwartet:** Beide Dienste laufen wieder (`restart: unless-stopped`), der
Worker hat Besitz genommen.

## 6. Zweiter Worker wird abgewiesen

Die Gegenprobe zu Schritt 5 — die Sperre muss ja auch greifen:

```bash
docker compose -f docker-compose.yml -f docker-compose.build.yml run --rm worker
```

**Erwartet:** Beendet sich sofort mit „Ein anderer Worker (Prozess …, seit …)
verwendet bereits diese Datenbank." und Status 1. Kein Suchkontingent verbraucht.

## 7. Fehlgeschlagene Migration hält den Stack an (6.5)

```bash
docker compose down
docker run --rm -v "$(docker volume ls -q --filter name=preisalarm-data | head -1)":/data alpine \
  sh -c "echo kaputt > /data/app.db"
docker compose -f docker-compose.yml -f docker-compose.build.yml up -d
docker compose ps
```

**Erwartet:** `migrate` scheitert, `app` und `worker` starten **nicht**.
Danach aufräumen: `docker compose down -v`.

## 8. Betrieb hinter einem Reverse Proxy (6.8)

Mit Nginx Proxy Manager, Traefik, Caddy — oder einem `/etc/hosts`-Eintrag plus
beliebigem Proxy. Zwei Durchgänge:

**Ohne `APP_ORIGINS`:** Seiten laden, aber ein Speichern (Produkt pausieren,
Preisziel ändern) schlägt fehl.
**Erwartet:** Im Log von `app` steht eine Zeile, die den empfangenen Host nennt
und `APP_ORIGINS` benennt.

**Mit `APP_ORIGINS=<hostname>`:** Dasselbe Speichern funktioniert.
**Erwartet:** Beim Start protokolliert die App „Erlaubte Hosts für Server
Actions: …".

## 9. Veröffentlichung (7.1, 7.2, 7.4)

Erst wenn 1–8 durch sind:

```bash
git tag v0.1.0 && git push origin v0.1.0
```

**Erwartet:** Der Workflow läuft `pnpm verify` und `pnpm build`, baut danach
amd64 und arm64 und pusht nach GHCR.

**Zu notieren:** die Bauzeit des arm64-Ziels. Sie wird emuliert erzeugt und ist
unbekannt. Ist sie unzumutbar, gehört das als Risiko in `design.md` — nicht
stillschweigend hingenommen.

Danach `OWNER` in `docker-compose.yml` ersetzen.

Das Paket **bleibt privat** — das ist GHCRs Vorgabe, es ist also nichts zu tun
außer sie nicht zu ändern. Zu prüfen ist stattdessen der Zugang, und zwar aus
der Rolle des Empfängers:

```bash
docker logout ghcr.io
docker pull ghcr.io/<OWNER>/preisalarm:0.1.0     # muss mit denied scheitern
echo "<TOKEN>" | docker login ghcr.io -u <NAME> --password-stdin
docker pull ghcr.io/<OWNER>/preisalarm:0.1.0     # muss jetzt gelingen
```

**Erwartet:** Genau dieser Unterschied. Der erste Pull muss scheitern — gelänge
er, wäre das Paket öffentlich und die Entscheidung wäre unbemerkt gekippt.

Das Token dafür ist das des Empfängers mit `read:packages`, nicht deines. Prüfe
es mit einem Token, das genau diese eine Berechtigung hat; sonst prüfst du deinen
eigenen Vollzugriff und nicht den Weg, den er gehen wird.

**Steht kein arm64-Gerät zur Verfügung, bleibt arm64 ausdrücklich ungetestet**
und wird auch so festgehalten, statt als geprüft zu gelten.

## Nach dem Durchlauf

Ergebnisse in [findings/container-auslieferung.md](findings/container-auslieferung.md)
eintragen: Was gemessen wurde, wandert von „Nicht geprüft" nach „Geprüft", mit
Datum. Was nicht lief, bleibt stehen, wo es steht.
