# Container-Auslieferung — was geprüft ist und was nicht

Stand: 2027-01-01. Erste Fassung vom 2026-08-05; was seither gemessen, widerlegt
oder geändert wurde, trägt sein Datum.

Ziel des Changes: Preisalarm als Stack ausliefern, den ein Empfänger in
Portainer einfügt, mit drei Werten füllt und startet. Diese Datei trennt, was
dabei tatsächlich gemessen wurde, von dem, was bislang nur geschrieben ist.

**Der Stack läuft.** Am 31.12.2026 ist das Image zum ersten Mal gebaut und
gestartet worden, und die Schritte 1 bis 8 des
[Testlaufs](../container-testlauf.md) sind durch. Seit dem 01.01.2027 gibt es die
Version 0.1.0. Es fehlen der Neustart des Rechners und ein arm64-Gerät.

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

### Updates und Sicherung (2026-12-31)

Für den eigenen Server ([deploy/README.md](../../deploy/README.md)) lief der Stack
auf demselben Docker Desktop so, wie der Server ihn bekommt. Als Update dienten zwei
eigens gebaute Fassungen: eine, deren Schemaänderung scheitert, und eine, die die
Tabelle `products` neu aufbaut.

| Fall | Ergebnis |
| --- | --- |
| Schemaänderung scheitert | App, Worker und Sicherung starten nicht, die Datenbank ist unverändert, die Kopie von davor liegt bereit. Das nächste Update startet alles wieder. |
| `products` wird neu aufgebaut | Alle drei Preise bleiben. **Vorher blieb keiner**, und das Update meldete Erfolg. |
| Ältere Fassung auf dem neueren Schema | läuft |
| Kopie von vor dem Update zurückgespielt | Die Schemaänderung läuft noch einmal darüber, alle Preise sind da |
| Kopie, während ein anderer schreibt | vollständig, auf dem Stand davor |
| Uhrzeit der nächtlichen Kopie | 2:30 Uhr, auch am Ende der Sommerzeit. In der Nacht, in der es 2:30 Uhr nicht gibt, 1:30 Uhr. |
| Worker über einen Termin hinweg angehalten | Der Lauf beginnt beim Weiterlaufen, als „nachgeholt“. **Vorher fiel er aus.** Von vier verpassten Terminen wird nur der letzte nachgeholt. |
| Ende ohne `init` | App, Worker und Sicherung in jeweils unter einer halben Sekunde |
| Arbeitsspeicher | App 43 MB, nach 400 Seitenaufrufen 88 MB; Worker 23 MB; Sicherung unter 1 MB |

**Die Prüfung vor jeder Freigabe** ([test.sh](../../deploy/test.sh)) ist selbst
geprüft. Sie bricht ab, wenn die Schemaänderung scheitert, wenn eine Kopie sich nicht
zurückspielen lässt und wenn die App unter einem fremden Namen antwortet. Startet nur
die bisherige Fassung nicht, prüft sie die neue allein.

**Welche Dateien zum Image gehören**, liest die Pipeline aus `.dockerignore`.
Verglichen mit dem, was Docker wirklich einpackt, sind es dieselben.

**Der erste Push über die Pipeline** war nach 162 Sekunden freigegeben: 65 für die
Prüfung, 53 für Bau und Veröffentlichung, 33 für die Probe. Das Image ließ sich
danach ohne Anmeldung laden, ohne dass in GitHub etwas umzustellen war. Mit ihm und
mit der Datei vom Zweig `deploy` lief dieselbe Probe auch auf dem eigenen Rechner
durch.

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
| fremder Name zeigt auf die Installation | nein | nein |
| derselbe mit gefälschtem `X-Forwarded-Host` | „nein“, einen Tag später [widerlegt](#die-adressprüfung-ließ-sich-umgehen-2026-12-31) | nein |

Die Ablehnung nennt den Namen und die Variable, im Log und auf dem Bildschirm.

### Die Adressprüfung ließ sich umgehen (2026-12-31)

Eine Sicherheitsprüfung des ganzen Projekts fand drei Wege an der Prüfung von
eben vorbei. Alle beginnen mit einer fremden Webseite, die ihren eigenen Namen auf
die Installation zeigen lässt und von jemandem besucht wird, der sie erreicht.

1. **Ein gefälschter `X-Forwarded-Host`.** Gab es einen weitergereichten Namen,
   wurde nur er geprüft, und davon nur der erste. Diesen Header darf jede
   Webseite selbst setzen, `Host` dagegen keine. Stand ein eingetragener Name
   darin, kam die Anfrage durch. Apache hängt den wirklich aufgerufenen Namen nur
   hinten an; dahinter genügte schon `localhost`.
2. **Die Kennung des Baus.** Next lässt eine Anfrage an `proxy.ts` vorbei, wenn sie
   diese Kennung im Header `x-prerender-revalidate` mitbringt. Sie steht im Image,
   und wer es ziehen kann, kennt sie.
3. **Die Ausnahme für Nexts eigene Dateien** galt auch für Adressen, die nur so
   anfangen. `/icon.svgx` lieferte die Seite „nicht gefunden“ samt Seitenleiste.

| Anfrage unter fremdem Namen | vorher lesen | vorher schreiben | jetzt |
| --- | --- | --- | --- |
| ohne Zusatz | nein | nein | nein |
| `X-Forwarded-Host` nennt den eingetragenen Namen | **ja** | nein | nein |
| hinter Apache mit `X-Forwarded-Host: localhost` | **ja** | nein | nein |
| mit der Kennung des Baus | **ja** | **ja** | nein |
| `/icon.svgx`, `/_next/staticx` | Seitenleiste | nein | nein |

Jetzt muss jeder Name in der Anfrage zur Installation gehören, und `proxy.ts` kennt
keine Ausnahme mehr. Die Kennung endet im Image auf einen Zeilenumbruch, und den
kann kein Header tragen. Die Startprobe im Dockerfile versucht es bei jedem Bau;
ohne den Zeilenumbruch bricht er ab, auch das ist nachgesehen. Die Ablehnung nennt
nur noch den empfangenen Namen: Was eingetragen ist, steht allein im Log, denn die
Antwort liest auch die Seite, die gerade abgewiesen wird.

**Gemessen** wurde am gebauten Server, danach am Container mit allen Diensten hinter
nginx und Apache; jedes Schreiben ist in der Datenbank nachgesehen. Unter dem
eigenen Namen lässt sich überall lesen und speichern. Ruft der Proxy die App selbst
unter einem Namen wie `nas.fritz.box` auf, muss auch der eingetragen sein. Unter
einem fremden Namen geht nichts, bis auf einen Fall: **Verschweigt der Proxy den
aufgerufenen Namen, kann die App einen fremden nicht erkennen, und Lesen gelingt.**
Das lässt sich nur am Proxy abstellen. Beides steht im README, Schritt 3.

**Im echten Browser** (Edge 159) dasselbe Bild, mit einer Einschränkung: In der
Voreinstellung hält Edge solche Anfragen an den eigenen Rechner schon selbst auf
(`InsecureLocalNetwork`). Die Angriffe gelangen erst mit abgeschaltetem Schutz.
Welche anderen Browser einen solchen haben, ist nicht geprüft.

Außerhalb des Containers behält `pnpm start` die Kennung, wie sie ist. Dort kennt sie
nur, wer die Dateien des Rechners ohnehin lesen kann.

### Bekannte Lücken im Image (2026-12-31)

Trivy fand keine Zugangsdaten und in den Paketen der Anwendung keine Lücke, in
`npm` dagegen 42, davon 23 hoch eingestuft. `npm` gehört zum Grundimage, und zur
Laufzeit braucht es niemand. Es ist entfernt, ebenso `npx`, `yarn` und `corepack`.

Es bleiben 215 Meldungen zu den Debian-Paketen des Grundimages. Für keine davon
gibt es bisher eine Korrektur; gibt es eine, kommt sie über ein neues Grundimage
mit dem nächsten Bau.

### arm64 unter Emulation (2026-12-31)

Auf diesem amd64-Rechner entstand auch das arm64-Image, in 203 Sekunden, davon 46
für die Startprobe, die dabei emuliert wird. Das fertige Image lief danach mit den
Einschränkungen des Stacks: schreibgeschützt, ohne Sonderrechte. Nach etwa zehn
Sekunden antwortete die App unter der eigenen Adresse und lehnte eine fremde ab.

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

### Die Version 0.1.0 (2027-01-01)

Der Tag `v0.1.0` hat den Workflow zum ersten Mal ausgelöst. Auf GitHub dauerte er
knapp vier Minuten, davon 78 Sekunden für den Bau beider Architekturen samt der
emulierten Startprobe für arm64. Die Version lässt sich ohne Anmeldung laden.

Danach die Installation nach der README, auf demselben Docker Desktop (amd64): ein
leerer Ordner, `docker-compose.yml` von GitHub, eine `.env` mit erfundenem Schlüssel,
dazu ein eigener Port und ein eigenes Volume. Nach `docker compose up -d` endete
`migrate` mit 0, App und Sicherung waren bei der Kontrolle nach 40 Sekunden
`healthy`, die Startseite führte zum Willkommen, und sechs weitere Seiten antworteten
mit 200. Der Worker lief und meldete, dass SerpApi den Schlüssel ablehnt. Gesucht
wurde dabei nicht.

Seit 0.1.1 (am selben Tag) zeigt die Seite, welche Version läuft.

## Nicht geprüft ✗

- **Der Neustart des Rechners.** Dass App und Worker danach von selbst laufen,
  sagt die Startregel; gesehen hat es niemand.
- **Ein anderes Zielsystem.** Ein NAS hat einen anderen Kernel und ein anderes
  Dateisystem. Dort ist die Sperre nachzuprüfen, siehe
  [deploy/README.md](../../deploy/README.md).
- **Ein echtes arm64-Gerät.** Es steht keines zur Verfügung. Gelaufen ist das
  Image nur [unter Emulation](#arm64-unter-emulation-2026-12-31).

## Bewusst nicht getan

- **Keine Authentifizierung eingebaut.** Sie fehlt und ist jetzt an zwei Stellen
  ausdrücklich dokumentiert statt implizit vorhanden. Ein eigener Change mit
  eigenem Umfang. Die Prüfung der Adresse ersetzt sie nicht: Sie hält fremde
  Webseiten fern, nicht jemanden, der die Adresse selbst aufruft.
- **Die Entwicklung bleibt außerhalb des Containers.** `pnpm dev` und
  `pnpm worker` sind unverändert die lokalen Wege.
- **Kein `latest`-Tag.** Ein Redeploy soll dem Empfänger keine Version bringen,
  die er nicht angefordert hat.
