# Container-Auslieferung — was geprüft ist und was nicht

Stand: 2026-08-05.

Ziel des Changes: Preisalarm als Stack ausliefern, den ein Empfänger in
Portainer einfügt, mit drei Werten füllt und startet. Diese Datei trennt, was
dabei tatsächlich gemessen wurde, von dem, was bislang nur geschrieben ist.

**Der wichtigste Satz zuerst: Auf dieser Maschine lief zu keinem Zeitpunkt ein
Docker-Daemon. Kein Image wurde gebaut, kein Container gestartet.** Alles unter
„Nicht geprüft“ ist damit nicht bloß unvollständig, sondern unbelegt.

Die offenen Punkte liegen als ausführbare Schritte bereit:
[../container-testlauf.md](../container-testlauf.md). Jeder Schritt nennt, was
zu sehen sein muss; die Ergebnisse gehören danach hierher zurück.

## Geprüft ✓

### Die Sperre, auf der die Worker-Einzelinstanz beruht

Eigene Datei: [worker-sperre.md](worker-sperre.md). Kurz: Unter Windows hält
sie, auch nach `SIGKILL`. Die ursprüngliche Begründung für „ohne WAL“ wurde
dabei widerlegt und ausgetauscht.

### Der Container-Regressionsfall im Test

`tests/worker/ownership.test.ts` enthält den Fall, der den ganzen Umbau
ausgelöst hat: Ein Besitzeintrag, der **die eigene PID des startenden Prozesses
nennt**, verhindert den Start nicht mehr. Genau das tat die alte
PID-Lebendigkeitsprüfung, und in einem PID-Namensraum wäre es der Normalfall
nach jedem unsauberen Ende gewesen.

Was der Test nicht ist: ein Beleg, dass es im Container funktioniert. Er stellt
die Bedingung her, die ein Container erzeugt; er ist kein Container.

### Ein echter Leak, gefunden statt vermutet

Der Test „Sperre freigeben, wenn der Datensatz nicht schreibbar ist“ hat einen
Fehler im neuen Code aufgedeckt: Die Konstruktion des Anspruchs lag außerhalb
des `try`-Blocks, der die Sperre im Fehlerfall freigibt. Ein Wurf an dieser
Stelle hätte die Datenbank dauerhaft gesperrt — dieselbe Klasse Fehler, die
dieser Change beseitigen soll, eine Ebene höher wieder eingebaut.

### Zeitzone und Ursprünge

Beides ist mit Tests belegt (`tests/lib/config.test.ts`,
`tests/lib/origins.test.ts`, `tests/view/settings.test.ts`) und nicht bloß
implementiert:

- Ein unbekannter Zonenname wird beim Start abgelehnt und nicht stillschweigend
  durch `Europe/Berlin` ersetzt.
- Der Einstellungs-Screen zeigt Zeitplan und Zone in **einem** Wert, damit kein
  späteres Layout sie trennen kann, und rechnet nicht in die Zeit des Betrachters
  um.
- `APP_ORIGINS` verträgt die Schreibweisen, die Menschen tatsächlich eintippen
  (Schema, Schrägstrich, Groß-/Kleinschreibung), unterscheidet aber Ports.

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

## Nicht geprüft ✗

- **Das Image ist nie gebaut worden.** Weder amd64 noch arm64. Ob die
  Builder-Stufe `better-sqlite3` übersetzt, ob die Standalone-Ausgabe an der
  erwarteten Stelle liegt und ob der gebündelte Worker das native Modul aus
  `/app/node_modules` auflöst, ist begründete Erwartung und kein Ergebnis.
- **Der Stack ist nie gestartet worden.** Reihenfolge der Dienste, das Verhalten
  von `service_completed_successfully`, der Erststart gegen ein leeres Volume.
- **Der eigentliche Abnahmetest fehlt:** `docker kill` auf den Worker-Container,
  danach Neustart. Das ist der Fall, für den der gesamte Sperrumbau existiert.
  Alles andere in diesem Change ist Verpackung; dieser eine Punkt ist die
  Behauptung.
- **Der Rechteübergang aufs Volume.** Die Annahme ist, dass ein frisch
  angelegtes benanntes Volume die Rechte von `/app/data` aus dem Image
  übernimmt, sodass der Container nie als Root laufen muss. Dokumentiertes
  Docker-Verhalten, hier ungemessen. Der Entrypoint bricht mit einer eigenen
  Meldung ab, falls es nicht so ist.
- **Betrieb hinter einem Reverse Proxy.** `APP_ORIGINS` ist als Zeichenkette
  getestet; dass Next die Liste unter `serverActions.allowedOrigins`
  entgegennimmt und ein Speichern unter fremdem Hostnamen danach funktioniert,
  ist nicht gemessen.
- **Die Zeitzone im laufenden Container.** Dass `WORKER_TZ` an `cron.schedule`
  übergeben wird, ist Code; dass ein Lauf zur erwarteten Ortszeit feuert, wurde
  nicht abgewartet.
- **Die Veröffentlichung.** Der Workflow ist geschrieben und nie gelaufen. Die
  Bauzeit des emulierten arm64-Ziels ist unbekannt, und es steht kein
  arm64-Gerät für einen Test zur Verfügung.
- **`OWNER` in der Compose** ist ein Platzhalter. Solange er nicht ersetzt ist,
  zieht der Stack kein Image.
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
  eigenem Umfang.
- **Die Entwicklung bleibt außerhalb des Containers.** `pnpm dev` und
  `pnpm worker` sind unverändert die lokalen Wege.
- **Kein `latest`-Tag.** Ein Redeploy soll dem Empfänger keine Version bringen,
  die er nicht angefordert hat.
