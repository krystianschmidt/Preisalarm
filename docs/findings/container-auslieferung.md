# Container-Auslieferung — was geprüft ist und was nicht

Stand: 2026-12-31. Erste Fassung vom 2026-08-05; was seither gemessen, widerlegt
oder geändert wurde, trägt sein Datum.

Ziel des Changes: Preisalarm als Stack ausliefern, den ein Empfänger in
Portainer einfügt, mit drei Werten füllt und startet. Diese Datei trennt, was
dabei tatsächlich gemessen wurde, von dem, was bislang nur geschrieben ist.

**Der Stack läuft.** Am 31.12.2026 ist das Image zum ersten Mal gebaut und
gestartet worden, und die Schritte 1 bis 8 des
[Testlaufs](../container-testlauf.md) sind durch. Es fehlen der Neustart des
Rechners und alles, was eine Veröffentlichung voraussetzt.

## Geprüft ✓

### Der Testlauf (2026-12-31)

Docker Desktop 29.10 unter Windows 11, Container also in einer echten Linux-VM,
Prozessor amd64.

| Schritt | Ergebnis |
| --- | --- |
| Bau | 143 Sekunden, Image 288 MB. Alle drei Rollen starten in der Probe. |
| 1. Sperre unter Linux | hält auf dem benannten Volume, siehe [worker-sperre.md](worker-sperre.md) |
| 2. Erststart mit leerem Volume | `migrate` endet mit 0, die App ist nach 6 Sekunden `healthy` und zeigt das Onboarding |
| 2. Zugangsdaten | Jeder Dienst kennt nur seine eigenen. Keine `.env` und keine Datenbank im Image. |
| 3. Rechte auf dem Volume | Benutzer 10001 kann schreiben, nichts läuft als root |
| 4. Zeitzone | `58 2 * * *` startete um 02:58:00 Ortszeit, bei 01:58 Uhr im Container. Ein falscher Name bricht den Start ab. |
| 5. Worker mit `SIGKILL` beendet | sechsmal, jedes Mal von selbst zurück, keine Konfliktmeldung |
| 6. Zweiter Worker | abgewiesen, Status 1 |
| Geordnetes Anhalten | eine Sekunde, Worker endet mit 0 |
| 7. Kaputte Datenbank | `migrate` scheitert, App und Worker starten nicht |
| 8. nginx davor | Ohne Eintrag in `APP_ORIGINS` abgelehnt, mit Eintrag lässt sich speichern, auch wenn der Proxy den Namen verschweigt |

### Rechte im Container (2026-12-31)

Der Testlauf zeigte eine Lücke: Das Programm gehörte dem Benutzer, unter dem es
läuft. Wer in die Anwendung eindringt, hätte sie umschreiben und bleiben können.
Jetzt gehören die Dateien root, und das Dateisystem ist schreibgeschützt bis auf
das Volume und ein flüchtiges `/tmp`.

Dagegen stand bisher, dass Next zur Laufzeit in sein Verzeichnis schreibt.
Nachgesehen mit `docker diff`: Es war allein die zwischengespeicherte Kopie des
Seitensymbols. Der Schreibversuch hätte nun jedes Mal eine Fehlerzeile ins Log
gesetzt, deshalb behält Next sie im Arbeitsspeicher (`isrFlushToDisk` in
`next.config.ts`). Danach geprüft: alle Seiten, Speichern im Browser, ein
harter Abbruch und ein zweiter Worker. Das Log bleibt leer, und `docker diff`
zeigt keine Änderung mehr.

### Die Sperre, auf der die Worker-Einzelinstanz beruht

Eigene Datei: [worker-sperre.md](worker-sperre.md). Kurz: Unter Windows und Linux
hält sie, auch nach `SIGKILL`. Die ursprüngliche Begründung für „ohne WAL“ wurde
dabei widerlegt und ausgetauscht.

### Der Container-Regressionsfall im Test

`tests/worker/ownership.test.ts` enthält den Fall, der den ganzen Umbau
ausgelöst hat: Ein Besitzeintrag, der **die eigene PID des startenden Prozesses
nennt**, verhindert den Start nicht mehr. Genau das tat die alte
PID-Lebendigkeitsprüfung, und in einem PID-Namensraum wäre es der Normalfall
nach jedem unsauberen Ende gewesen.

Der Test stellt nur die Bedingung her, die ein Container erzeugt. Im echten
Container ist sie seit dem Testlauf belegt.

### Ein echter Leak, gefunden statt vermutet

Der Test „Sperre freigeben, wenn der Datensatz nicht schreibbar ist“ hat einen
Fehler im neuen Code aufgedeckt: Die Konstruktion des Anspruchs lag außerhalb
des `try`-Blocks, der die Sperre im Fehlerfall freigibt. Ein Wurf an dieser
Stelle hätte die Datenbank dauerhaft gesperrt — dieselbe Klasse Fehler, die
dieser Change beseitigen soll, eine Ebene höher wieder eingebaut.

### Zeitzone

Mit Tests belegt (`tests/lib/config.test.ts`, `tests/view/settings.test.ts`) und
nicht bloß implementiert:

- Ein unbekannter Zonenname wird beim Start abgelehnt und nicht stillschweigend
  durch `Europe/Berlin` ersetzt.
- Der Einstellungs-Screen zeigt Zeitplan und Zone in **einem** Wert, damit kein
  späteres Layout sie trennen kann, und rechnet nicht in die Zeit des Betrachters
  um.

### Betrieb hinter einem Reverse Proxy (2026-12-30)

Gemessen am gebauten Standalone-Server, also an dem, was im Image steckt, mit elf
Kombinationen aus `Host`, `X-Forwarded-Host` und `Origin`, und danach im Browser
hinter zwei nachgestellten Proxys. Jeder Schreibvorgang wurde in der Datenbank
nachgesehen, nicht am Statuscode abgelesen.

**Die erste Fassung fiel dabei durch.** Bis dahin stand hier „implementiert und
als Zeichenkette getestet“; tatsächlich

- war `APP_ORIGINS` im Container **wirkungslos**. Die Variable füllte eine Option
  in `next.config.ts`, und der Standalone-Server trägt diese Datei so, wie sie
  beim Bau war. Hinter einem Proxy, der den aufgerufenen Namen verschweigt, blieb
  jedes Speichern abgelehnt, obwohl der Name eingetragen war;
- meldete die Protokollzeile „abgelehnt“ für Schreibvorgänge, die angenommen
  worden waren;
- durfte eine fremde Webseite, die ihren Namen auf die Installation zeigen lässt,
  alles lesen und schreiben (DNS-Rebinding).

Jetzt entscheidet `proxy.ts` je Anfrage, und die Messung sieht so aus:

| Anfrage | Lesen | Schreiben |
| --- | --- | --- |
| über `localhost`, IP-Adresse oder Rechnernamen | ja | ja |
| über den eingetragenen Namen; Proxy reicht ihn durch, meldet ihn weiter oder verschweigt ihn | ja | ja |
| über einen nicht eingetragenen Namen | nein | nein |
| fremde Seite schickt ein Formular (CSRF) | – | nein |
| fremder Name zeigt auf die Installation, auch mit gefälschtem `X-Forwarded-Host` | nein | nein |

Die Ablehnung nennt den Namen und die Variable, im Log und auf dem Bildschirm.

### Die drei Rollen starten aus dem Laufzeit-Verzeichnis (2026-12-30)

Alles, was die zweite Stufe des Dockerfiles kopiert, in einem leeren Verzeichnis
außerhalb des Projekts nachgestellt; darin die Startprobe ausgeführt, wie sie im
Dockerfile steht. Migration, Worker und App starten, die App liest die Datenbank.
Ohne das herausgehobene Datenbankmodul scheitert sie, wie sie soll.

### Ohne Compiler (2026-12-30)

`pnpm install --frozen-lockfile` in einer frischen Kopie, ohne ein einziges
Installationsskript: `pnpm verify`, der Bau und beide Bündel laufen durch. Die
Standalone-Ausgabe enthält die Linux-Binärdateien für x64 **und** arm64; ohne
`outputFileTracingIncludes` war es nur x64, und ein auf amd64 gebautes
arm64-Image hätte kein Datenbankmodul gefunden.

### Die Compose-Datei (2026-12-30)

Mit `docker compose config` aufgelöst, das keinen laufenden Docker braucht. Drei
Fehler, die beim Empfänger aufgeschlagen wären:

- **Die Sicherung aus dem README hätte ein leeres Volume gesichert.** Compose
  setzt den Namen des Stacks vor den des Volumes; das README griff auf den bloßen
  Namen zu, und Docker legt ein fehlendes Volume wortlos an. Der Name steht jetzt
  fest.
- **`ghcr.io/OWNER/…` ist kein gültiger Imagename**, weil Docker nur
  Kleinbuchstaben erlaubt. Schon der erste Befehl des Testlaufs wäre gescheitert.
- **Alle drei Dienste bekamen alle Schlüssel**, auch die Migration, und der
  `HEALTHCHECK` aus dem Image galt auch für den Worker, der keine Adresse hat.

### Die Bündelung

`pnpm build:worker` und `pnpm build:migrate` erzeugen lauffähige Dateien; der
gebündelte Migrationslauf wurde gegen eine temporäre Datenbank ausgeführt und
hat das Schema angelegt. `pnpm build` läuft mit `output: "standalone"` durch.

Dabei aufgefallen und behoben: Nach dem Bündeln zeigt die aus `import.meta.url`
abgeleitete Projektwurzel eine Ebene über das Projekt hinaus. Betroffen waren
der Migrationsordner (jetzt über `MIGRATIONS_DIR` setzbar) und die Suche nach
`.env` (jetzt zuerst im Arbeitsverzeichnis).

### Ein zweiter Fehler, der sonst erst im Container aufgefallen wäre

Der Standalone-Output enthält `better-sqlite3` **nicht** unter
`node_modules/better-sqlite3`, sondern nur innerhalb von pnpms `.pnpm`-Struktur.
Next' eigene, verfolgte Requires finden es dort; gewöhnliche Modulauflösung
nicht. Der gebündelte Worker unter `/app/dist/worker.mjs` hätte beim ersten
Start also kein Datenbankmodul gefunden — die App dagegen schon. Das Fehlerbild
wäre „der Worker tut nichts“ gewesen und kein Startfehler.

Gefunden ohne Docker, durch Nachsehen im gebauten `.next/standalone`. Behoben,
indem die aufgelöste Kopie in der Builder-Stufe herausgehoben und im
Laufzeit-Image nach `/app/node_modules/better-sqlite3` gelegt wird.

Dass das reicht, ist ebenfalls geprüft und nicht angenommen: Beide Bundles
importieren von außen ausschließlich `better-sqlite3` und Node-Builtins, und
better-sqlite3 13 lädt seine Binärdatei relativ zum eigenen Verzeichnis — seine
einzige Abhängigkeit `node-addon-api` sind Header zur Bauzeit.

### Next 16 heißt es nicht mehr „middleware“

Der erste Build meldete die Datei als veraltet. Die Konvention heißt jetzt
`proxy.ts` mit einer Funktion `proxy`. Umbenannt statt die veraltete Variante
stehen zu lassen.

## Widerlegt ✗ — der Neustart nach `docker kill` (2026-12-30)

Der Testlauf behauptete, `restart: unless-stopped` bringe den Worker nach
`docker kill` von selbst zurück. Laut
[Dockers Quelltext](https://github.com/moby/moby/blob/master/daemon/kill.go) gilt
ein so beendeter Container als von Hand angehalten, und genau dann startet diese
Regel ihn nicht. Der Testlauf tötet den Prozess jetzt im Container; das ist auch
der Fall, der wirklich eintritt.

## Nicht geprüft ✗

- **Der Neustart des Rechners.** Dass App und Worker danach von selbst laufen,
  sagt die Startregel; gesehen hat es niemand.
- **Ein anderes Zielsystem.** Ein NAS hat einen anderen Kernel und ein anderes
  Dateisystem unter dem Volume. Dort sind die Schritte 1 und 5 zu wiederholen.
- **Die Veröffentlichung.** Die Prüfung auf GitHub läuft bei jedem Push und ist
  beim ersten Mal durchgelaufen, samt Bau des Images. Der Workflow, der ein Image
  veröffentlicht, ist nie gelaufen.
- **arm64.** Es steht kein Gerät zur Verfügung. Es wird bei der Veröffentlichung
  nur die Startprobe unter Emulation geben.
- **Solange kein Image veröffentlicht ist, zieht der Stack keines.** Bis dahin
  geht nur der lokale Bau.
- **Der Zugang zur privaten Registry.** Am 08.08.2026 entschieden: Das Paket
  bleibt privat, der Empfänger bekommt Lesezugriff über sein eigenes Konto und
  legt sich ein Token mit `read:packages` an. Damit ist „Compose einfügen, drei
  Werte, deploy“ nicht mehr die ganze Anleitung — die Registry muss vorher in
  Portainer hinterlegt sein. Ungeprüft ist beides: dass ein Pull **ohne**
  Anmeldung wirklich scheitert (sonst wäre das Paket unbemerkt öffentlich) und
  dass er mit einem Token, das nur diese eine Berechtigung trägt, gelingt.

## Bewusst nicht getan

- **Keine Authentifizierung eingebaut.** Sie fehlt und ist jetzt an zwei Stellen
  ausdrücklich dokumentiert statt implizit vorhanden. Ein eigener Change mit
  eigenem Umfang. Die Prüfung der Adresse ersetzt sie nicht: Sie hält fremde
  Webseiten fern, nicht jemanden, der die Adresse selbst aufruft.
- **Die Entwicklung bleibt außerhalb des Containers.** `pnpm dev` und
  `pnpm worker` sind unverändert die lokalen Wege.
- **Kein `latest`-Tag.** Ein Redeploy soll dem Empfänger keine Version bringen,
  die er nicht angefordert hat.
