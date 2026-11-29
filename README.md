# Preisalarm

> **English summary.** Preisalarm is a self-hosted, AI-assisted price tracker for
> products that are defined by their attributes instead of a single product URL
> (e.g. *"winter tyres 205/55 R16, Continental/Michelin/Goodyear, set of four,
> max. €480"*). A chat backed by the Anthropic API turns the request into a
> structured, schema-validated product spec. A separate worker searches Google
> Shopping via SerpApi, applies deterministic matching, routes uncertain offers to
> a review queue, keeps the price history and sends push alerts via ntfy.
>
> **Stack:** Next.js 16, React 19, TypeScript, SQLite/Drizzle, Zod, Vitest
> (45 test files), quality gate `pnpm verify` (format, lint, typecheck, tests,
> dependency audit), Docker multi-stage image published to GHCR via GitHub Actions.
>
> **How it was built:** solo project (07–08/2026). The code was written largely by
> AI coding agents, steered through specifications (about 30
> [OpenSpec](openspec/) changes), tests and the agent instructions in
> [`AGENTS.md`](AGENTS.md). The UI was prototyped in Claude Design first.
> The UI and the rest of this README are in German.

Lokaler, KI-gestützter Preiswächter für Produkte, die nicht über eine feste
Artikelnummer, sondern über ihre Eigenschaften definiert werden.

Statt nur eine konkrete URL zu beobachten, kann Preisalarm zum Beispiel nach
„Winterreifen 205/55 R16 von Continental, Michelin oder Goodyear, vier Stück,
höchstens 480 € pro Satz“ suchen. Ein Definitionschat erstellt daraus eine
strukturierte Produktspezifikation. Ein separater Worker sucht regelmäßig nach
passenden Angeboten, prüft sie, speichert den Preisverlauf und verschickt bei
erreichtem Preisziel eine Push-Benachrichtigung.

> **Projektstatus:** Das MVP läuft lokal Ende-zu-Ende. Echte SerpApi-Antworten
> und die Zustellung einer echten ntfy-Benachrichtigung müssen für die jeweilige
> Installation noch mit den mitgelieferten Testskripten verifiziert werden.

## Inhalt

- [Funktionen](#funktionen)
- [Technischer Überblick](#technischer-überblick)
- [Installation als Container-Stack](#installation-als-container-stack) — **für den Betrieb**
- [Sicherheit: es gibt keine Anmeldung](#sicherheit-es-gibt-keine-anmeldung)
- [Voraussetzungen](#voraussetzungen) — ab hier: **für die Entwicklung**
- [Einrichtung Schritt für Schritt](#einrichtung-schritt-für-schritt)
- [Konfiguration](#konfiguration)
- [Anwendung starten](#anwendung-starten)
- [So funktioniert Preisalarm](#so-funktioniert-preisalarm)
- [Wichtige Befehle](#wichtige-befehle)
- [Produktionsbetrieb](#produktionsbetrieb)
- [Fehlerbehebung](#fehlerbehebung)
- [Projektstruktur](#projektstruktur)
- [Weiterführende Dokumentation](#weiterführende-dokumentation)

## Funktionen

- KI-gestützter Dialog zum Definieren eines gesuchten Produkts
- Strukturierte Produktspezifikationen mit Kategorie, Attributen, Marken,
  Menge, Zustand und Preisziel
- Google-Shopping-Suche über SerpApi – kein direktes Shop-Scraping
- Deterministisches Matching vor jeder weiteren Entscheidung
- Sichere Behandlung unklarer Angebote über eine Review-Warteschlange
- Korrekte Unterscheidung zwischen Stück-, Paket- und Gesamtpreisen
- Preisverlauf und gefundene Angebote je Produkt
- Pausieren, Fortsetzen, Bearbeiten und Löschen von Preisbeobachtungen
- Push-Benachrichtigungen über ntfy mit Schutz vor doppelten Alarmen
- Protokollierte Worker-Läufe und Fehlerauswertung pro Produkt
- Dashboard, Produkte, Produktdetails, Review, Alarme, Läufe und Einstellungen
- Onboarding für eine neue, leere Installation

Die Oberfläche ist deutschsprachig und für eine lokale Einzelbenutzer-
Installation ausgelegt.

## Technischer Überblick

Preisalarm besteht aus zwei Prozessen, die dieselbe SQLite-Datenbank verwenden:

```text
Browser
  │
  ▼
Next.js App ───────────────┐
  │ Produktverwaltung      │
  │ Definitionschat        ▼
  │ UI und Server Actions  SQLite (WAL)
  │                        ▲
  ▼                        │
Anthropic API              │
                           │
Worker ────────────────────┘
  │
  ├─ SerpApi / Google Shopping
  ├─ deterministisches Matching
  ├─ Review-Warteschlange
  └─ ntfy Push-Benachrichtigungen
```

Die Web-App und der Worker müssen parallel laufen. Der Worker ist absichtlich
nicht Teil des Next.js-Prozesses: Preisprüfungen sollen unabhängig von
Webanfragen und Browser-Sitzungen ausgeführt werden.

### Tech-Stack

- Next.js 16 und React 19
- TypeScript
- SQLite mit `better-sqlite3`
- Drizzle ORM und Drizzle Kit
- Zod für Produktspezifikationen und Eingabevalidierung
- Anthropic SDK für den Definitionschat
- SerpApi für Google-Shopping-Ergebnisse
- `node-cron` für geplante Preisprüfungen
- ntfy für Push-Benachrichtigungen
- Vitest, ESLint und Prettier

## Installation als Container-Stack

Das ist der Weg, wenn Preisalarm **benutzt** und nicht entwickelt werden soll.
Auf dem Zielrechner werden weder Node.js noch pnpm noch ein Compiler gebraucht,
und es muss kein einziger Befehl im Projekt ausgeführt werden — auch nicht nach
einem Update.

Benötigt werden ein Docker-Host, ein SerpApi-Schlüssel, ein Anthropic-Schlüssel
und ein Lesezugriff auf die Registry (Schritt 0).

### 0. Zugang zur Registry einrichten

Das Image liegt **privat** in der GitHub Container Registry. Ohne Anmeldung
scheitert der Stack beim Pull mit `denied` — einer Meldung, die nicht verrät,
dass schlicht die Anmeldung fehlt. Deshalb steht dieser Schritt vor allen
anderen.

Der Empfänger braucht dafür **sein eigenes GitHub-Konto**, nicht das des
Betreibers:

1. Der Betreiber lädt ihn unter *Package → Package settings → Manage access* als
   Leser ein. Zugriff auf das Repository ist dafür nicht nötig.
2. Der Empfänger legt sich ein Personal Access Token (classic) mit dem einen
   Recht `read:packages` an.
3. In Portainer: *Registries → Add registry → Custom registry*, URL `ghcr.io`,
   Benutzername = sein GitHub-Name, Passwort = das Token.

   Ohne Portainer genügt einmalig:

   ```bash
   echo "<TOKEN>" | docker login ghcr.io -u <GITHUB-NAME> --password-stdin
   ```

Ein Token des Betreibers weiterzugeben wäre der kürzere Weg und der falsche: Es
gilt für mehr als dieses eine Paket und ließe sich nur zurücknehmen, indem man
es allen gleichzeitig entzieht.

### 1. Stack anlegen

**Mit Portainer:** *Stacks → Add stack → Web editor*, den Inhalt von
[docker-compose.yml](docker-compose.yml) einfügen, unten unter *Environment
variables* die Werte aus der Tabelle eintragen, *Deploy the stack*.

**Ohne Portainer:** `docker-compose.yml` und eine `.env` mit denselben Werten in
ein Verzeichnis legen, dann:

```bash
docker compose up -d
```

**Aus diesem Repository heraus bauen** statt ein veröffentlichtes Image zu
ziehen — dasselbe Image, nur lokal erzeugt:

```bash
docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build
```

In beiden Fällen muss `OWNER` in der Zeile `x-image:` durch den GitHub-Benutzer
ersetzt werden, unter dem das Image veröffentlicht ist.

### 2. Werte eintragen

| Variable | Pflicht | Bedeutung |
| --- | --- | --- |
| `SERPAPI_KEY` | ja | Ohne ihn findet kein Lauf Angebote. |
| `ANTHROPIC_API_KEY` | ja | Ohne ihn lässt sich kein Produkt anlegen. |
| `APP_ORIGINS` | hinter Reverse Proxy | Kommagetrennte Hostnamen, unter denen die App erreichbar ist. |
| `NTFY_TOPIC` | für Push | Langes, schwer zu erratendes Topic. Ist selbst der Zugriffsschutz. |
| `WORKER_TZ` | nein | Zeitzone des Zeitplans. Standard `Europe/Berlin`. |
| `WORKER_SCHEDULE` | nein | Cron-Ausdruck. Standard täglich 06:00. |
| `APP_PORT` | nein | Port auf dem Host. Standard 3000. |

Der Stack startet danach von selbst: Die Migration legt das Schema an, danach
starten Web-App und Worker. Beim ersten Öffnen erscheint das Onboarding.

### 3. Eigene URL vergeben

Wird die App über einen Reverse Proxy unter einem eigenen Namen erreichbar
gemacht, **muss dieser Name in `APP_ORIGINS` stehen**:

```
APP_ORIGINS=preisalarm.heimnetz.lan
```

Fehlt er, ist das Fehlerbild besonders irreführend: Jede Seite lädt normal, aber
**nichts lässt sich speichern**. Next.js verwirft Schreibvorgänge, deren
Ursprung nicht zum bekannten Host passt. Im Log des `app`-Dienstes steht dann
eine Zeile, die den empfangenen Host nennt.

### 4. Aktualisieren

Den Versions-Tag in der Compose ändern und neu deployen. Notwendige
Schemaänderungen wendet der Stack beim Start selbst an.

### 5. Daten sichern

Die Daten liegen in einem benannten Docker-Volume, nicht als Datei im
Dateisystem des Hosts — das ist Absicht: SQLite braucht ein Dateisystem, das
Sperren zuverlässig einhält, und ein Bind-Mount auf ein Windows-Verzeichnis tut
das nicht.

Sichern (Stack vorher stoppen, damit WAL konsistent mitkommt):

```bash
docker compose stop
docker run --rm -v preisalarm-data:/data -v "$PWD":/backup alpine \
  tar czf /backup/preisalarm-backup.tar.gz -C /data .
docker compose start
```

Zurückspielen:

```bash
docker compose down
docker run --rm -v preisalarm-data:/data -v "$PWD":/backup alpine \
  sh -c "rm -rf /data/* && tar xzf /backup/preisalarm-backup.tar.gz -C /data"
docker compose up -d
```

## Sicherheit: es gibt keine Anmeldung

**Preisalarm hat keine Benutzerverwaltung, keine Passwörter und keine
Zugriffskontrolle.** Wer die Adresse erreicht, kann alle Daten lesen sowie
Produkte anlegen, ändern und löschen. Das war für ein Werkzeug auf dem eigenen
Rechner vertretbar; sobald es eine Adresse im Netz bekommt, ändert sich, wer es
erreichen kann, ohne dass sich in der Oberfläche etwas ändert.

Konkret:

- **Im Heimnetz** kann jedes Gerät im selben Netz die Anwendung vollständig
  bedienen.
- **Im Internet** gehört ein Reverse Proxy mit Zugriffsschutz davor — Basic Auth
  ist das Minimum. Nginx Proxy Manager, Traefik und Caddy können das alle.
- Die Einstellungsseite zeigt zwar **keine** Schlüsselwerte an, wohl aber, was
  konfiguriert ist.
- Das ntfy-Topic ist ein Geheimnis: Es ist bei ntfy die einzige Zugriffskontrolle.

## Voraussetzungen

> Ab hier geht es um die **Entwicklung**. Für den reinen Betrieb genügt der
> Abschnitt [Installation als Container-Stack](#installation-als-container-stack).

Benötigt werden:

- **Node.js ab 22.13.0** – entwickelt mit Node.js 24.18.0
- **pnpm 11.17.0** über Corepack
- Ein **SerpApi-Schlüssel** für echte Produktsuchen
- Ein **Anthropic-API-Schlüssel** für den Definitionschat
- Optional: die **ntfy-App** oder ein anderer ntfy-Client für Push-Alarme

Für SerpApi und Anthropic können nutzungsabhängige Kosten entstehen. Der
Zeitplan des Workers und die Anzahl aktiver Produkte bestimmen den
Suchverbrauch. Ein SerpApi-Konto mit ungefähr 100 kostenlosen Suchen pro Monat
reicht beispielsweise nicht für viele Produkte mit täglicher Ausführung.

## Einrichtung Schritt für Schritt

### 1. Repository klonen und öffnen

```bash
git clone <REPOSITORY-URL>
cd Preisalarm
```

Wenn das Repository bereits lokal vorhanden ist, genügt es, in das
Projektverzeichnis zu wechseln.

### 2. Node.js und pnpm prüfen

```bash
node --version
corepack enable pnpm
pnpm --version
```

Erwartet werden mindestens Node.js 22.13.0 und pnpm 11.17.0. Nach einem Wechsel
der Node-Version muss `corepack enable pnpm` eventuell erneut ausgeführt werden.
Unter Windows kann dafür ein Terminal mit Administratorrechten erforderlich
sein.

### 3. Abhängigkeiten installieren

```bash
pnpm install
```

`better-sqlite3` enthält native Bestandteile. Die dafür notwendigen
Installationsskripte sind in `pnpm-workspace.yaml` freigegeben.

### 4. Umgebungsdatei anlegen

Unter PowerShell:

```powershell
Copy-Item .env.example .env
```

Unter macOS oder Linux:

```bash
cp .env.example .env
```

Danach `.env` bearbeiten und mindestens diese Werte setzen:

```dotenv
DATABASE_URL=./data/app.db
SERPAPI_KEY=dein-serpapi-schluessel
ANTHROPIC_API_KEY=dein-anthropic-schluessel

# Optional für Push-Benachrichtigungen
NTFY_TOPIC=ein-langes-zufaelliges-topic
NTFY_SERVER=https://ntfy.sh
```

Die Datei `.env` ist von Git ausgeschlossen und darf niemals committed werden.

### 5. Datenbank migrieren

```bash
pnpm db:migrate
```

Dadurch werden die SQLite-Datei und alle benötigten Tabellen angelegt. Der
Standardpfad ist `data/app.db`.

### 6. Startzustand auswählen

Für eine **echte, leere Installation** ist keine weitere Aktion nötig. Beim
ersten Öffnen startet das Onboarding.

Für eine **lokale Demo mit Beispieldaten**:

```bash
pnpm db:seed
```

> **Achtung:** `pnpm db:seed` leert die Anwendungstabellen und schreibt danach
> neue Beispieldaten. Den Befehl nicht auf einer Datenbank mit eigenen
> Produkten oder Preisverläufen ausführen.

### 7. Installation prüfen

```bash
pnpm verify
```

Der Befehl prüft Formatierung, Lint-Regeln, TypeScript, Tests und bekannte
Sicherheitslücken. Die Tests blockieren echte Netzwerkzugriffe und verbrauchen
weder SerpApi-Kontingent noch Anthropic-Tokens.

## Konfiguration

Alle Laufzeitwerte stehen in `.env`:

| Variable | Erforderlich für | Standard / Hinweis |
| --- | --- | --- |
| `DATABASE_URL` | App und Worker | `./data/app.db` |
| `SERPAPI_KEY` | Echte Produktsuche | SerpApi-API-Schlüssel |
| `ANTHROPIC_API_KEY` | KI-Definitionschat | Anthropic-API-Schlüssel |
| `ANTHROPIC_MODEL` | Definitionschat | `claude-opus-5` |
| `NTFY_TOPIC` | Push-Benachrichtigungen | Optional, aber für Alarme notwendig |
| `NTFY_SERVER` | ntfy-Endpunkt | `https://ntfy.sh` |
| `WORKER_SCHEDULE` | Ausführungszeitplan | `0 6 * * *` – täglich um 06:00 Uhr |
| `SEARCH_GL` | Suchregion | `de` |
| `SEARCH_HL` | Sprache der Suche | `de` |
| `SEARCH_GOOGLE_DOMAIN` | Google-Domain | `google.de` |
| `WORKER_TZ` | Zeitzone des Zeitplans | `Europe/Berlin`; Rückfall auf `TZ` |
| `APP_ORIGINS` | Betrieb hinter Reverse Proxy | leer; kommagetrennte Hostnamen |
| `MIGRATIONS_DIR` | Nur im Container gesetzt | Pfad zum Migrationsordner |

### SerpApi

1. Bei [SerpApi](https://serpapi.com/) ein Konto anlegen.
2. Den API-Schlüssel kopieren.
3. Als `SERPAPI_KEY` in `.env` eintragen.
4. Den Worker zunächst einmalig mit `pnpm worker:once` ausführen.

Jede Suchanfrage eines echten Worker-Laufs verbraucht Kontingent. Zusätzlich
verbraucht `pnpm capture:serp` eine Suche. Der Worker begrenzt einen Lauf als
Sicherheitsnetz auf insgesamt 20 Suchanfragen.

### Anthropic

1. In der [Anthropic Console](https://console.anthropic.com/) einen API-Schlüssel
   erstellen.
2. Den Schlüssel als `ANTHROPIC_API_KEY` in `.env` eintragen.
3. Optional das Modell über `ANTHROPIC_MODEL` ändern.

Anthropic wird beim Anlegen eines Produkts über den Definitionschat verwendet.
Die fertige Produktspezifikation wird validiert, bevor sie gespeichert wird.

### ntfy

1. Die ntfy-App installieren oder die ntfy-Weboberfläche verwenden.
2. Ein langes, schwer zu erratendes Topic wählen, zum Beispiel
   `preisalarm-7f3k9x2q`.
3. Dieses Topic im Client abonnieren.
4. Den Namen als `NTFY_TOPIC` in `.env` eintragen.
5. Eine echte Testnachricht senden:

```bash
pnpm alert:test
```

Das Topic ist beim öffentlichen Dienst `ntfy.sh` standardmäßig zugleich der
Zugriffsschutz. Ein Topic wie `preisalarm` ist deshalb ungeeignet. Der
Testbefehl sendet genau eine echte Benachrichtigung.

### Worker-Zeitplan

`WORKER_SCHEDULE` ist ein Cron-Ausdruck mit fünf Feldern:

```dotenv
# Täglich um 06:00 Uhr
WORKER_SCHEDULE=0 6 * * *

# Jeden Montag um 06:00 Uhr
WORKER_SCHEDULE=0 6 * * 1
```

Für mehrere Produkte ist ein wöchentlicher Lauf häufig sinnvoller, wenn nur
ein kleines monatliches SerpApi-Kontingent verfügbar ist. Ein Produkt kann
mehrere Suchanfragen enthalten; jede davon zählt in jedem Lauf separat.

## Anwendung starten

Für die lokale Entwicklung werden zwei Terminals benötigt.

### Terminal 1: Web-App

```bash
pnpm dev
```

Anschließend im Browser [http://localhost:3000](http://localhost:3000) öffnen.

### Terminal 2: Worker

Für einen dauerhaft laufenden, geplanten Worker:

```bash
pnpm worker
```

Der Worker wartet auf den in `WORKER_SCHEDULE` konfigurierten Zeitpunkt. Mit
`Strg+C` wird er beendet.

Für einen unmittelbaren einzelnen Testlauf:

```bash
pnpm worker:once
```

Der einmalige Worker beendet sich nach dem Lauf. Ein Exit-Code ungleich null
bedeutet, dass der Lauf abgebrochen wurde oder mindestens einen Fehler
protokolliert hat. Die detaillierte Zusammenfassung erscheint im Terminal und
später in der Oberfläche unter „Läufe“.

## So funktioniert Preisalarm

### 1. Ersteinrichtung

Eine leere Installation öffnet das Onboarding. Dort wird angezeigt, welche
Zugangsdaten konfiguriert sind. Danach kann direkt das erste Produkt angelegt
oder das Onboarding übersprungen werden.

### 2. Produkt definieren

Unter **Produkte → Neues Produkt** beschreibt der Benutzer das gewünschte
Produkt in natürlicher Sprache. Der KI-Dialog stellt Rückfragen, bis eine
vollständige Spezifikation vorliegt. Darin können unter anderem enthalten sein:

- Kategorie und Produkttyp
- erforderliche Eigenschaften
- erlaubte Marken
- gewünschte Menge
- Neu- oder Gebrauchtzustand
- maximales Preisziel und dessen Einheit
- mehrere konkrete Suchanfragen

Die Spezifikation ist die zentrale Datenquelle für Suche, Matching, Anzeige und
Alarmierung.

### 3. Suche ausführen

Der Worker lädt alle aktiven Produkte und führt deren Suchanfragen über SerpApi
in Google Shopping aus. Fehler werden pro Produkt und pro Suchanfrage isoliert:
Eine fehlgeschlagene Suche beendet nicht den gesamten Lauf.

### 4. Einheit und Menge auflösen

Vor einem Preisvergleich ermittelt Preisalarm, ob ein Angebot einen Stückpreis,
ein Mehrfachpack oder einen Gesamtpreis beschreibt. Ein Preis für einen Reifen
darf beispielsweise nicht direkt mit einem Zielpreis für vier Reifen verglichen
werden. Bleibt die Einheit unklar, wird keine scheinbar exakte Entscheidung
getroffen.

### 5. Angebot deterministisch prüfen

Jedes Angebot durchläuft zuerst feste Regeln. Sie prüfen unter anderem
Attribute, Marken, Pflichtbegriffe, Ausschlussbegriffe, Zustand und
Preisplausibilität. Das Ergebnis lautet:

- `accept`: Das Angebot passt und kann gespeichert werden.
- `reject`: Das Angebot widerspricht der Spezifikation.
- `uncertain`: Die vorhandenen Daten reichen für eine sichere Entscheidung
  nicht aus.

Unklare Angebote werden nicht stillschweigend akzeptiert oder verworfen.

### 6. Unklare Fälle beantworten

Ein `uncertain`-Ergebnis erscheint unter **Review**. Dort kann das Angebot
bestätigt oder abgelehnt werden. Eine Bestätigung speichert auch den zuvor
zurückgehaltenen Preispunkt. Beantwortete Fälle bleiben entschieden; ein
späterer Lauf stellt dieselbe Frage nicht erneut. Entscheidungen können in der
Review-Historie rückgängig gemacht werden.

### 7. Preisverlauf speichern

Akzeptierte Angebote erzeugen Preispunkte. Kommt dasselbe Angebot in mehreren
Suchanfragen desselben Laufs vor, wird es nur einmal gemessen. Produktdetails,
Kennzahlen und Diagramme werden aus diesen gespeicherten Daten aufgebaut.

### 8. Preisziel prüfen und alarmieren

Erreicht ein vergleichbares Angebot das Preisziel und ist die Alarmierung für
das Produkt aktiv, sendet Preisalarm eine ntfy-Nachricht. Bereits gesendete
Alarme werden in der Datenbank geprüft, damit derselbe Fund nicht bei jedem
Lauf erneut gemeldet wird.

### 9. Lauf auswerten

Jeder Worker-Lauf wird bereits beim Start in der Datenbank vermerkt. Erfasst
werden unter anderem verbrauchte Suchen, gefundene Angebote, neue Preispunkte,
Review-Fälle, Alarme und einzelne Fehler. Ein beim Neustart noch offener Lauf
wird als unterbrochen markiert.

## Wichtige Befehle

| Befehl | Zweck |
| --- | --- |
| `pnpm dev` | Next.js-Entwicklungsserver starten |
| `pnpm build` | Produktions-Build erzeugen |
| `pnpm start` | gebaute Next.js-App starten |
| `pnpm worker` | Worker dauerhaft nach Zeitplan starten |
| `pnpm worker:once` | Einen Worker-Lauf sofort ausführen |
| `pnpm db:migrate` | Vorhandene Datenbankmigrationen anwenden |
| `pnpm db:generate` | Migration nach Schemaänderungen erzeugen |
| `pnpm db:seed` | Tabellen leeren und Demo-Daten schreiben |
| `pnpm db:studio` | Drizzle Studio für die Datenbank öffnen |
| `pnpm test` | Tests einmalig ausführen |
| `pnpm test:watch` | Tests im Watch-Modus ausführen |
| `pnpm coverage` | Testabdeckung messen |
| `pnpm lint` | ESLint ausführen |
| `pnpm typecheck` | TypeScript ohne Build prüfen |
| `pnpm format` | Dateien mit Prettier formatieren |
| `pnpm verify` | Format, Lint, Typen, Tests und Audit prüfen |
| `pnpm alert:test` | Genau eine echte ntfy-Testnachricht senden |
| `pnpm build:worker` | Worker zu einer Datei bündeln (fürs Container-Image) |
| `pnpm build:migrate` | Migrationslauf bündeln (fürs Container-Image) |
| `pnpm exec tsx scripts/lock-probe.ts` | Prüft die Sperre, auf der die Worker-Einzelinstanz beruht |
| `pnpm capture:serp "<Suche>" <datei.json>` | Echte SerpApi-Antwort unter `fixtures/` speichern |
| `pnpm review:check` | Review-Zyklus prüfen; verändert Demo-Daten |

Eine einzelne Testdatei kann so ausgeführt werden:

```bash
pnpm vitest run tests/price/unit.test.ts
```

## Produktionsbetrieb

### 1. Anwendung bauen

```bash
pnpm verify
pnpm build
```

### 2. Web-App starten

```bash
pnpm start
```

### 3. Worker separat starten

```bash
pnpm worker
```

Beide Prozesse benötigen dieselbe `.env` und müssen auf dieselbe
`DATABASE_URL` zeigen. Für einen dauerhaften Betrieb sollten Web-App und Worker
jeweils von einem Prozessmanager oder Systemdienst überwacht werden.

Die Anwendung behauptet bewusst nicht, dass ein Worker aktiv ist: Die
Datenbank kennt vergangene Läufe, aber nicht den aktuellen Zustand eines
separaten Betriebssystemprozesses. Ob der Worker läuft, muss deshalb zusätzlich
über den verwendeten Prozessmanager kontrolliert werden.

### Daten sichern

Die lokalen Daten liegen standardmäßig in `data/app.db`. Vor einer einfachen
Dateikopie sollten Web-App und Worker beendet werden, damit die SQLite-Datei
einschließlich WAL konsistent gesichert wird. `.env` enthält Geheimnisse und
sollte getrennt und geschützt behandelt werden.

## Fehlerbehebung

### `pnpm` wurde nicht gefunden

```bash
corepack enable pnpm
pnpm --version
```

Nach jedem Wechsel der Node-Version können die Corepack-Shims erneut aktiviert
werden müssen.

### Die App zeigt nur leere Zustände

Eine neue Datenbank ist absichtlich leer. Entweder über das Onboarding ein
Produkt anlegen oder für eine Demo `pnpm db:seed` ausführen. Der Seed-Befehl
löscht vorhandene Anwendungsdaten.

### Der Definitionschat ist nicht verfügbar

Prüfen, ob `ANTHROPIC_API_KEY` in `.env` gesetzt ist, und den Next.js-Prozess
nach einer Änderung der Datei neu starten.

### Der Worker meldet einen fehlenden `SERPAPI_KEY`

Den Schlüssel in `.env` eintragen und den Worker neu starten. Ohne Schlüssel
startet der Worker zwar, aber jede echte Produktsuche schlägt fehl und wird im
Laufprotokoll erfasst.

### Es kommt keine Push-Benachrichtigung an

- Ist `NTFY_TOPIC` in `.env` gesetzt?
- Ist genau dieses Topic im ntfy-Client abonniert?
- Zeigt `NTFY_SERVER` auf denselben Server wie der Client?
- Kommt `pnpm alert:test` auf dem Gerät an?
- Ist die Alarmierung am Produkt aktiviert und das Preisziel tatsächlich
  erreicht?

### Der Worker startet nicht ein zweites Mal

Pro Datenbank darf nur ein Worker gleichzeitig aktiv sein. Ein zweiter Prozess
beendet sich, bevor er Suchkontingent verbraucht oder Laufdaten verändert.

Maßgeblich ist eine Sperrdatei `worker.lock` neben der Datenbank, die das
Betriebssystem freigibt, sobald der Prozess endet — auch nach einem harten
Abbruch. Ein Neustart nach einem Absturz braucht deshalb keinen Eingriff in die
Datenbank. Meldet der Worker trotzdem einen anderen Besitzer, läuft tatsächlich
noch ein Prozess.

### „Speichern" tut nichts, obwohl alle Seiten laden

Das ist fast immer `APP_ORIGINS`. Der komplette Schreibpfad besteht aus Server
Actions, und Next.js verwirft eine Server Action, deren Ursprung nicht zum
bekannten Host passt — ohne Fehlerseite. Den Hostnamen eintragen, unter dem die
App aufgerufen wird, und den Stack neu starten. Das Log des `app`-Dienstes nennt
den empfangenen Host.

### Der Lauf startet zur falschen Uhrzeit

Im Container rechnet Node in UTC, solange nichts anderes gesetzt ist.
`WORKER_TZ` setzen. Die Startausgabe des Workers und die Einstellungsseite
nennen beide die Zone, in der der Zeitplan gelesen wird.

### `database is locked`

Alle Anwendungszugriffe öffnen SQLite mit WAL und einem Busy-Timeout. Prüfen,
ob ein externes Programm die Datei exklusiv geöffnet hat und ob App und Worker
tatsächlich dieselbe reguläre SQLite-Datei verwenden.

### Ein geplanter Lauf startet nicht

Der Worker führt nach dem Start nicht automatisch sofort eine Suche aus,
sondern wartet auf `WORKER_SCHEDULE`. Für einen sofortigen Lauf
`pnpm worker:once` verwenden. Außerdem den Cron-Ausdruck in der Startausgabe
prüfen.

## Projektstruktur

```text
app/                         Next.js App Router und Seiten
  produkte/                  Produktliste, Details und Definition
  review/                    Klärung unsicherer Angebote
  alarme/                    Alarmhistorie
  laeufe/                    Worker-Läufe und Fehlerauswertung
  einstellungen/             Read-only-Konfigurationsübersicht
  willkommen/                Onboarding
src/
  db/                        Schema, SQLite-Verbindung und Datenzugriff
  lib/
    alert/                   Alarmentscheidung und Deduplizierung
    llm/                     Anthropic-Client und Spec-Validierung
    match/                   Deterministisches Matching
    notify/                  ntfy-Anbindung
    pipeline/                Orchestrierung eines Suchlaufs
    price/                   Geld-, Mengen- und Einheitenlogik
    search/                  SerpApi-Client
    view/                    Server-seitige View Models
  worker/                    Scheduler und Worker-Laufzeit
drizzle/                     Datenbankmigrationen
fixtures/                    Gespeicherte und synthetische Testdaten
scripts/                     Manuelle Prüf- und Capture-Skripte
tests/                       Vitest-Test-Suite
docs/                        Konzeption, Implementierungsplan und Findings
Dockerfile                   Ein Image für Migration, App und Worker
docker-compose.yml           Der Stack, wie ihn ein Empfänger einfügt
docker-entrypoint.sh         Prüft das Datenverzeichnis, dann exec
proxy.ts                     Erklärt abgelehnte Schreibvorgänge (Next 16: proxy, nicht middleware)
```

## Sicherheit und Datenschutz

- **Die Anwendung hat keine Anmeldung.** Siehe
  [Sicherheit: es gibt keine Anmeldung](#sicherheit-es-gibt-keine-anmeldung).
- `.env` niemals committen oder weitergeben.
- Das ntfy-Topic wie ein Geheimnis behandeln.
- Preisalarm zeigt in der UI nur an, **ob** Zugangsdaten gesetzt sind; Werte,
  Teilwerte, Längen oder Hashes werden nicht an den Browser übertragen.
- Tests blockieren ausgehende Netzwerkanfragen.
- Produktsuchen laufen ausschließlich über die konfigurierte SERP-API. Shops
  und Preisvergleichsseiten werden nicht direkt gescrapt.
- Vor Änderungen am Abhängigkeitsbaum `pnpm verify` ausführen.

## Weiterführende Dokumentation

- [Konzeption](docs/preisalarm-tool-konzeption.md) – Produktidee, Architektur und
  fachliche Entscheidungen
- [Implementierungsplan](docs/preisalarm-tool-implementierungsplan.md) – Phasen,
  Datenmodell und technische Umsetzung
- [UI- und Mockup-Spezifikation](docs/projektbeschreibung-preisalarm-mockups.md)
- [Container-Testlauf](docs/container-testlauf.md) – die Schritte, mit denen
  die Auslieferung auf einem Docker-Host nachgewiesen wird, samt erwarteter
  Ausgabe je Schritt
- [Technische Findings](docs/findings/) – verifizierte Annahmen, offene
  Integrationspunkte und Entscheidungen aus der Umsetzung
- [Security Advisories](docs/security-advisories.md) – dokumentierte
  Abhängigkeits- und Sicherheitsentscheidungen

## Lizenz

Aktuell ist keine Lizenzdatei hinterlegt. Ohne ausdrückliche Lizenz bleiben
alle Rechte beim Urheber.
