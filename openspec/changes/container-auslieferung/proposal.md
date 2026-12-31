## Why

Preisalarm kann heute nur betreiben, wer die Entwicklungsumgebung nachbaut: Node in einer bestimmten Version, Corepack, pnpm, eine native Build-Toolchain für `better-sqlite3`, eine von Hand angelegte `.env`, eine manuell ausgeführte Migration und zwei dauerhaft offene Terminals. Für einen Empfänger, der das Werkzeug nur *benutzen* will, ist das die eigentliche Hürde — nicht die Konfiguration der Zugangsdaten.

Zwei Fehler im bestehenden Code werden dabei erst durch die Auslieferung scharf. Beide sind heute latent und beim Entwickler unwahrscheinlich, beim Empfänger dagegen erwartbar — und beide erzeugen ein Fehlerbild, das er nicht selbst auflösen kann:

- **Der Worker-Besitzanspruch verklemmt sich dauerhaft.** `probeProcessLiveness` in [src/worker/ownership.ts](../../../src/worker/ownership.ts) entscheidet allein über die PID, ob der eingetragene Besitzer noch lebt. In einem eigenen PID-Namensraum ist ein neu gestarteter Worker selbst PID 1 — er prüft also seinen eigenen verwaisten Anspruch, erhält „alive“ und verweigert den Start. Das ist die dokumentierte Fail-closed-Regel, die hier auf eine falsche Prämisse trifft: Eine PID identifiziert einen Prozess nur innerhalb ihres Namensraums. Folge: Nach jedem unsauberen Ende (OOM, Host-Neustart, SIGKILL nach Ablauf der Stop-Frist) läuft die Preisprüfung nie wieder an, während die Weboberfläche vollständig gesund aussieht. Die Reparatur wäre das Löschen einer Datenbankzeile.
- **Jeder Schreibvorgang schlägt hinter einem Reverse Proxy fehl.** Der gesamte Schreibpfad besteht aus Server Actions. Next.js verwirft eine Server Action, deren Ursprung nicht zum bekannten Host passt. Sobald der Empfänger im eigenen Netz eine URL vergibt, liest die App normal weiter und lässt nichts mehr speichern — ein Fehlerbild, das nach „Anwendung defekt“ aussieht und nicht nach „ein Header fehlt“.

## What Changes

- **Ein Container-Image** enthält Anwendung, Worker und Migrationen. Multi-Arch (`linux/amd64`, `linux/arm64`), veröffentlicht in einer Registry (GHCR), damit der Zielhost nichts kompiliert.
- **Eine `docker-compose.yml`**, die als Portainer-Stack eingefügt werden kann: Migrationsdienst, App-Dienst, Worker-Dienst, ein benanntes Volume. Web-App und Worker bleiben **getrennte Prozesse** — die bestehende Architekturentscheidung wird nicht aufgeweicht, sie werden nur zu zwei Diensten aus einem Image.
- **Das Schema wird beim Start angewendet**, nicht von Hand. Ein Empfänger führt nie einen Befehl aus, auch nicht nach einem Update.
- **Der Besitzanspruch des Workers wird nicht mehr über die PID entschieden**, sondern über eine Sperre, die das Betriebssystem beim Prozessende selbst freigibt. Der bestehende Datensatz bleibt, verliert aber seine entscheidende Rolle und berichtet nur noch, wer besitzt. Warum nicht einfach eine Instanzkennung neben der PID: siehe [design.md](design.md), D1 — sie erkennt den fremden Anspruch, kann ihn aber nicht beurteilen, und läuft damit erneut in die Fail-closed-Klemme.
- **Die eigenen Adressen der Installation werden konfigurierbar**, damit ein Betrieb hinter einem Reverse Proxy mit eigener URL funktioniert — und damit sie unter fremden Namen nicht antwortet.
- **Die Zeitzone wird konfigurierbar** (`TZ`). Ohne sie läuft ein Zeitplan von `0 6 * * *` im Container nach UTC — beim Empfänger also zu einer Uhrzeit, die er nicht eingestellt hat.
- **Die Anzeige des Zeitplans nennt die Zeitzone**, in der er ausgewertet wird. Ein nackter Cron-Ausdruck ist eine unvollständige Aussage, sobald die Zeitzone nicht mehr die des Betrachters ist.
- **Die fehlende Authentifizierung wird dokumentiert.** Die Anwendung hat keine; unter einer Netz-URL kann jeder Produkte anlegen und löschen. Das war als reines Localhost-Werkzeug vertretbar und ist es als ausgelieferter Stack nicht mehr, ohne es zu benennen.

Ausdrücklich **nicht** Teil dieses Changes: eine Authentifizierung einbauen, den Entwicklungsablauf containerisieren, oder die Datenbank wechseln. Entwicklung bleibt lokal wie bisher.

## Capabilities

### New Capabilities

- `container-deployment`: Auslieferung als Container-Stack — was das Image enthält, wie App, Worker und Migration darin zueinander stehen, welche Konfiguration von außen kommt, wie die Datenbank zwischen zwei Containern liegt, und was die Auslieferung über ihre eigenen Grenzen (keine Authentifizierung, keine Zusicherung über einen laufenden Worker) sagen muss.

### Modified Capabilities

- `scheduling`: Der Besitzanspruch eines Workers wird nicht mehr allein über die PID beurteilt. Ein Anspruch, dessen Instanz nicht die eigene ist, darf nicht als lebendig gelten, und ein Anspruch der eigenen Instanz mit verschwundenem Prozess bleibt übernehmbar. Die Fail-closed-Regel bleibt, sie bekommt eine tragfähige Grundlage.
- `settings-view`: Der angezeigte Zeitplan nennt die Zeitzone, in der er ausgewertet wird.

## Impact

- **Neu:** `Dockerfile`, `.dockerignore`, `docker-compose.yml`, ein Start-Skript für Migration und Prozessstart, ein GitHub-Actions-Workflow für den Multi-Arch-Build.
- **Geändert:** [src/worker/ownership.ts](../../../src/worker/ownership.ts) (Sperrmechanismus), [src/worker/index.ts](../../../src/worker/index.ts) (Zeitzone am Zeitplan, Startausgabe), [next.config.ts](../../../next.config.ts) (`allowedOrigins`, `output: "standalone"`), [src/db/migrate.ts](../../../src/db/migrate.ts) (Pfad zum Migrationsordner), [src/lib/config.ts](../../../src/lib/config.ts) und der Einstellungs-Screen (Zeitzone), [.env.example](../../../.env.example), [README.md](../../../README.md). **Keine Schemamigration** — der Ownership-Fix braucht keine neue Spalte.
- **Tests:** Die bestehenden Ownership-Tests decken den Namensraum-Fall nicht ab und müssen ihn abdecken. Kein Test darf einen Container starten oder einen Netzwerkaufruf machen.
- **Abhängigkeiten:** keine neuen Laufzeitabhängigkeiten. Das Laufzeit-Image trägt keine Entwicklungsabhängigkeiten; der Worker läuft dort nicht mehr über `tsx`.
- **Kontingent:** unberührt. Der Zeitplan bleibt der einzige Hebel auf den Suchverbrauch, und ein ausgelieferter Stack bringt seinen eigenen SerpApi-Schlüssel mit.
