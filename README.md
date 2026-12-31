# Preisalarm

> **English summary.** Preisalarm is a self-hosted, AI-assisted price tracker for
> products that are defined by their attributes instead of a single product URL
> (e.g. *"winter tyres 205/55 R16, Continental/Michelin/Goodyear, set of four,
> max. €480"*). A chat backed by the Anthropic API turns the request into a
> structured, schema-validated product spec. A separate worker searches Google
> Shopping via SerpApi, applies deterministic matching, routes uncertain offers to
> a review queue, keeps the price history and sends push alerts via ntfy.
>
> **Stack:** Next.js 16, React 19, TypeScript, SQLite/Drizzle, Zod, Vitest,
> quality gate `pnpm verify` (format, lint, typecheck, tests, dependency audit),
> Docker multi-stage image, GitHub Actions for checks, images on GHCR and
> push-to-live deployment.
>
> **How it was built:** solo project (07–08/2026). The code was written largely by
> AI coding agents, steered through specifications (about 30
> [OpenSpec](openspec/) changes), tests and the agent instructions in
> [`CLAUDE.md`](CLAUDE.md). The UI was prototyped in Claude Design first.
> The UI and the rest of this README are in German.

Lokaler, KI-gestützter Preiswächter für Produkte, die nicht über eine feste
Artikelnummer, sondern über ihre Eigenschaften definiert werden.

Statt nur eine konkrete URL zu beobachten, kann Preisalarm zum Beispiel nach
„Winterreifen 205/55 R16 von Continental, Michelin oder Goodyear, vier Stück,
höchstens 480 € pro Satz“ suchen. Ein Definitionschat erstellt daraus eine
strukturierte Produktspezifikation. Ein separater Worker sucht regelmäßig nach
passenden Angeboten, prüft sie, speichert den Preisverlauf und verschickt bei
erreichtem Preisziel eine Push-Benachrichtigung.

> **Projektstatus:** Das MVP läuft Ende-zu-Ende. Echte Suchen, ein echtes Gespräch
> mit Anthropic, eine Nachricht aufs Telefon und der Container-Stack sind seit dem
> 31.12.2026 erprobt. Jeder Push auf `main` geht auf den eigenen Server, siehe
> [deploy/README.md](deploy/README.md). Eine Version für andere ist noch nicht
> veröffentlicht. Was gemessen wurde, steht in den [Findings](docs/findings/).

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
- Abgleich nach festen Regeln, die für jedes Angebot nachvollziehbar sind
- Sichere Behandlung unklarer Angebote über eine Review-Warteschlange
- Korrekte Unterscheidung zwischen Stück-, Paket- und Gesamtpreisen
- Preisverlauf und gefundene Angebote je Produkt
- Pausieren, Fortsetzen, Bearbeiten und Löschen von Preisbeobachtungen
- Push-Benachrichtigungen über ntfy mit Schutz vor doppelten Alarmen
- Protokollierte Worker-Läufe und Fehlerauswertung pro Produkt
- „Jetzt suchen“ je Produkt oder für alle, dazu ein Suchplan mit Uhrzeiten und
  einem eigenen Abstand je Produkt
- Anzeige der übrigen Suchen und dessen, was der Worker gerade tut
- Übersicht, Produkte, offene Fragen, Alarme, Läufe und Einstellungen, auch am
  Handy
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

Benötigt werden ein Docker-Host, ein SerpApi-Schlüssel und ein
Anthropic-Schlüssel.

> **Noch gibt es keine veröffentlichte Version.** Das Image `0.1.0`, das in
> [docker-compose.yml](docker-compose.yml) steht, lässt sich deshalb nicht
> herunterladen. Bis dahin hilft der letzte Weg in Schritt 1: es selbst bauen.

Soll ein Server jeder Änderung an diesem Repository von selbst folgen, gilt statt
dieses Abschnitts [deploy/README.md](deploy/README.md).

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

### 2. Werte eintragen

| Variable | Pflicht | Bedeutung |
| --- | --- | --- |
| `SERPAPI_KEY` | ja | Ohne ihn findet kein Lauf Angebote. |
| `ANTHROPIC_API_KEY` | ja | Ohne ihn lässt sich kein Produkt anlegen. |
| `APP_ORIGINS` | für eigene Namen | Kommagetrennte Hostnamen, unter denen die App erreichbar ist, siehe Schritt 3. |
| `NTFY_TOPIC` | für Push | Langes, schwer zu erratendes Topic. Ist selbst der Zugriffsschutz. |
| `WORKER_TZ` | nein | Zeitzone des Zeitplans. Standard `Europe/Berlin`. |
| `WORKER_SCHEDULE` | nein | Cron-Ausdruck. Gilt nur, bis in den Einstellungen Uhrzeiten gespeichert sind. Standard täglich 06:00. |
| `APP_PORT` | nein | Port auf dem Host. Standard 3000. Mit `127.0.0.1:3000` nur von dort aus erreichbar. |

Der Stack startet danach von selbst: Die Migration legt das Schema an, danach
starten Web-App, Worker und Sicherung. Beim ersten Öffnen erscheint das
Onboarding.

### 3. Eigene URL vergeben

Unter der IP-Adresse des Hosts, unter seinem bloßen Rechnernamen und unter
`localhost` funktioniert die App ohne weiteres Zutun. Bekommt sie einen eigenen
Namen mit Punkt, etwa über einen Reverse Proxy, **muss dieser Name in
`APP_ORIGINS` stehen**:

```
APP_ORIGINS=preisalarm.heimnetz.lan
```

Fehlt er, lehnt die App mit „Zugriff abgelehnt“ ab und nennt den Namen, der
einzutragen ist. Das ist Absicht: Ohne Anmeldung könnte sonst eine fremde
Webseite ihren eigenen Namen auf diese Adresse zeigen lassen und über den Browser
eines Besuchers alles lesen und ändern (DNS-Rebinding).

Hinter einem Reverse Proxy kommt zweierlei dazu:

- **Der Proxy darf die App nur unter ihrem eigenen Namen ausliefern**, nicht als
  Standardseite für jeden beliebigen. Manche Proxys verschweigen der App den
  aufgerufenen Namen, und dann kann sie einen fremden nicht erkennen. Zu merken
  ist das daran, dass ohne Eintrag die Seiten laden und erst das Speichern
  abgelehnt wird. Bei einem anderen Port als 80 oder 443 gehört er in diesem Fall
  mit in den Eintrag: `preisalarm.heimnetz.lan:8443`.
- **Auch der Name, unter dem der Proxy selbst die App aufruft, kann einen Eintrag
  brauchen.** Das ist so, wenn er einen Punkt hat und der Proxy ihn weiterreicht,
  zum Beispiel `nas.fritz.box` oder `host.docker.internal`. Die Meldung nennt
  ihn.

### 4. Aktualisieren

Den Versions-Tag in der Zeile `image:` der Compose ändern und neu deployen.
Ändert die neue Version das Datenbankschema, sichert der Stack die Daten beim
Start und passt sie dann an. Kommt eine ältere Version später mit dem neuen
Schema nicht zurecht, lässt sich diese Kopie zurückspielen.

### 5. Daten sichern

Der Dienst `backup` kopiert die Datenbank bei jedem Start und jede Nacht um 2:30
Uhr in den Ordner `backup` neben ihr. Vor jeder Änderung am Schema entsteht eine
weitere Kopie, ihr Name endet auf `-vor-update`. Nach zwei Wochen werden Kopien
gelöscht.

Sie liegen im selben Docker-Volume wie die Daten. Gegen eine kaputte Festplatte
helfen sie erst, wenn sie auch woanders liegen:

```bash
docker compose cp backup:/app/data/backup ./preisalarm-kopien
```

Zurückspielen:

```bash
docker compose stop app worker
docker compose exec backup sh -c "cd data && rm -f app.db-wal app.db-shm && cp backup/<Datei> app.db"
docker compose up -d
```

Gibt es die Kopie nur noch außerhalb, kommt sie vorher so wieder hinein:

```bash
docker compose cp ./preisalarm-kopien/<Datei> backup:/app/data/backup/
```

Dass die Daten in einem Volume liegen und nicht in einem Ordner des Hosts, ist
Absicht: SQLite braucht ein Dateisystem, das Sperren zuverlässig einhält, und ein
Ordner von Windows tut das im Container nicht.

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
- **Fremde Webseiten** können die Anwendung nicht über den Browser eines
  Besuchers bedienen: Sie antwortet nur unter Adressen, die zu ihr gehören, und
  lässt sich nicht in andere Seiten einbetten. Hinter einem Reverse Proxy gilt das
  nur, wenn er sie allein unter ihrem eigenen Namen ausliefert (Schritt 3). Gegen
  jemanden, der die Adresse selbst aufruft, hilft es nicht.
- Die Einstellungsseite zeigt zwar **keine** Schlüsselwerte an, wohl aber, was
  konfiguriert ist.
- Das ntfy-Topic ist ein Geheimnis: Es ist bei ntfy die einzige Zugriffskontrolle.

## Voraussetzungen

> Ab hier geht es um die **Entwicklung**. Für den reinen Betrieb genügt der
> Abschnitt [Installation als Container-Stack](#installation-als-container-stack).

Benötigt werden:

- **Node.js ab 22.13.0** – entwickelt mit Node.js 24. Am besten die neueste
  Version davon: Sicherheitslücken in Node selbst schließt nur ein Update
- **pnpm 11.17.0** über Corepack
- Ein **SerpApi-Schlüssel** für echte Produktsuchen
- Ein **Anthropic-API-Schlüssel** für den Definitionschat
- Optional: die **ntfy-App** oder ein anderer ntfy-Client für Push-Alarme

Was der Betrieb kostet (Stand Dezember 2026):

- **SerpApi:** 250 Suchen pro Monat sind kostenlos. Das reicht für zwei Produkte
  mit je drei Suchanfragen bei täglicher Ausführung oder für ein gutes Dutzend bei
  wöchentlicher.
- **Anthropic:** Ein Produkt anzulegen kostete im ersten echten Gespräch rund
  0,10 US-Dollar. Danach fällt nichts mehr an: Suche, Prüfung und Alarm kommen
  ohne Sprachmodell aus.
- **ntfy:** kostenlos.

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

Compiler und Python werden nicht gebraucht: `better-sqlite3` bringt seine native
Bibliothek für Windows, macOS und Linux fertig mit. Fremde Pakete dürfen bei der
Installation keine eigenen Skripte ausführen, siehe `pnpm-workspace.yaml`.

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
> neue Beispieldaten. Findet der Befehl eigene Produkte, bricht er ab und nennt
> sie; erst `pnpm db:seed --force` löscht auch diese.

Die Beispiele sind gewöhnliche Produkte. Mit einem echten `SERPAPI_KEY` sucht der
Worker auch nach ihnen, und das kostet rund zehn Suchen je Lauf. Deshalb vor dem
echten Betrieb mit einer leeren Datenbank beginnen: Web-App und Worker beenden,
die Dateien `data/app.db*` löschen und `pnpm db:migrate` ausführen.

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
| `ANTHROPIC_MODEL` | Definitionschat | leer, dann `claude-opus-5-6` |
| `NTFY_TOPIC` | Push-Benachrichtigungen | Optional, aber für Alarme notwendig |
| `NTFY_SERVER` | ntfy-Endpunkt | `https://ntfy.sh` |
| `WORKER_SCHEDULE` | Zeitplan, bis in den Einstellungen einer gespeichert ist | `0 6 * * *` – täglich um 06:00 Uhr |
| `SEARCH_GL` | Suchregion | `de` |
| `SEARCH_HL` | Sprache der Suche | `de` |
| `SEARCH_GOOGLE_DOMAIN` | Google-Domain | `google.de` |
| `WORKER_TZ` | Zeitzone des Zeitplans | `Europe/Berlin`; Rückfall auf `TZ` |
| `APP_ORIGINS` | Eigene Namen, etwa hinter einem Reverse Proxy | leer; kommagetrennte Hostnamen, siehe [Eigene URL vergeben](#3-eigene-url-vergeben) |
| `MIGRATIONS_DIR` | Nur im Container gesetzt | Pfad zum Migrationsordner |

### SerpApi

1. Bei [SerpApi](https://serpapi.com/) ein Konto anlegen.
2. Den API-Schlüssel kopieren.
3. Als `SERPAPI_KEY` in `.env` eintragen.
4. Den Worker zunächst einmalig mit `pnpm worker:once` ausführen.

Jede Suchanfrage eines echten Worker-Laufs verbraucht Kontingent. Zusätzlich
verbraucht `pnpm capture:serp` eine Suche. Der Worker begrenzt einen Lauf als
Sicherheitsnetz auf insgesamt 50 Suchanfragen; so viele beantwortet SerpApi
kostenlos pro Stunde. Reicht das nicht für alle Produkte, kommen die übrigen im
nächsten Lauf zuerst dran.

### Anthropic

1. In der [Claude Console](https://platform.claude.com/) einen API-Schlüssel
   erstellen. Fragt sie zuerst, wo der Code läuft: „Woanders“. Die Anmeldung über
   die `ant`-CLI unterstützt die App nicht.
   - **Ablauf:** ein eigenes Datum, etwa in einem Jahr. Er lässt sich später nicht
     ändern, und die längste feste Vorgabe sind 30 Tage.
   - **Geltungsbereich:** ein einzelner Arbeitsbereich, nicht die Organisation. Ein
     Schlüssel für die ganze Organisation verlangt bei jeder Anfrage eine Angabe,
     die die App nicht mitschickt.
2. Guthaben aufladen, ab 5 US-Dollar (Stand Dezember 2026). Ein Claude-Abo ist
   dafür nicht nötig und ersetzt es auch nicht; nur Max, Ultra und Team enthalten
   ein monatliches API-Guthaben.
3. Den Schlüssel als `ANTHROPIC_API_KEY` in `.env` eintragen.
4. Optional das Modell über `ANTHROPIC_MODEL` ändern. Voreingestellt ist
   `claude-opus-5-6`. Es setzt die übliche Datenspeicherung von 30 Tagen
   voraus; Organisationen ohne Datenspeicherung („Zero Data Retention“) tragen
   `claude-opus-5-5` ein.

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

### Suchplan

Unter **Einstellungen** stehen ein bis vier Uhrzeiten am Tag und daneben, wie
viele Suchen das im Monat braucht. Ein Produkt kann mehrere Suchanfragen
enthalten, jede zählt bei jedem Lauf einzeln. Reicht das Kontingent nicht, lässt
sich auf der Seite eines Produkts einstellen, dass es seltener gesucht wird:
täglich, alle zwei Tage, wöchentlich oder nur von Hand.

`WORKER_SCHEDULE` gilt nur, bis dort zum ersten Mal gespeichert wurde.

## Anwendung starten

Für die lokale Entwicklung werden zwei Terminals benötigt.

### Terminal 1: Web-App

```bash
pnpm dev
```

Anschließend im Browser [http://localhost:3000](http://localhost:3000) öffnen.
Die App ist nur von diesem Rechner aus erreichbar. Wie sie ins Heimnetz kommt,
steht unter [Produktionsbetrieb](#produktionsbetrieb).

### Terminal 2: Worker

Für einen dauerhaft laufenden, geplanten Worker:

```bash
pnpm worker
```

Der Worker wartet auf die nächste Uhrzeit im Suchplan und führt aus, was in der
App mit „Jetzt suchen“ verlangt wird. Mit `Strg+C` wird er beendet. Läuft gerade eine Suche, wird das angefangene Produkt
noch fertig bearbeitet; ein zweites `Strg+C` beendet sofort.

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

Sind bestimmte Marken verlangt, gehört ihr Name in die Suchanfrage, am besten eine
Anfrage je Marke. Ohne ihn liefert Google fast nur andere Marken. Alle Preise sind
ohne Versand, denn was er kostet, nennt die Suche nicht.

### 4. Einheit und Menge auflösen

Vor einem Preisvergleich ermittelt Preisalarm, ob ein Angebot einen Stückpreis,
ein Mehrfachpack oder einen Gesamtpreis beschreibt. Ein Preis für einen Reifen
darf beispielsweise nicht direkt mit einem Zielpreis für vier Reifen verglichen
werden. Bleibt die Einheit unklar, wird keine scheinbar exakte Entscheidung
getroffen.

### 5. Angebot deterministisch prüfen

Über jedes Angebot entscheiden feste Regeln, kein Sprachmodell. Sie prüfen
Pflichtbegriffe, Attribute, Marken, Zustand, Währung und Preisplausibilität und
sortieren Monatsraten aus. Das Ergebnis lautet:

- `accept`: Das Angebot passt und kann gespeichert werden.
- `reject`: Das Angebot widerspricht der Spezifikation.
- `uncertain`: Die vorhandenen Daten reichen für eine sichere Entscheidung
  nicht aus.

Unklare Angebote werden nicht stillschweigend akzeptiert oder verworfen. Nennt
ein Angebot zum Beispiel die verlangte Reifengröße nicht, wird danach gefragt.

### 6. Unklare Fälle beantworten

Ein `uncertain`-Ergebnis erscheint unter **Fragen**. Dort kann das Angebot
bestätigt oder abgelehnt werden. Eine Bestätigung speichert auch den zuvor
zurückgehaltenen Preispunkt. Ein späterer Lauf stellt dieselbe Frage nicht
erneut. Der erste Lauf fragt deshalb am meisten: bei einer echten Reifensuche nach
14 von 40 Angeboten. Geprüft wird das Angebot trotzdem jedes Mal: Eine Ablehnung gilt immer,
eine Bestätigung nur so lange, wie das Angebot keiner Regel widerspricht.
Entscheidungen können in der Review-Historie rückgängig gemacht werden.

### 7. Preisverlauf speichern

Akzeptierte Angebote erzeugen Preispunkte. Kommt dasselbe Angebot in mehreren
Suchanfragen desselben Laufs vor, wird es nur einmal gemessen. Produktdetails,
Kennzahlen und Diagramme werden aus diesen gespeicherten Daten aufgebaut. Als
Preis eines Laufs zählt sein günstigstes vergleichbares Angebot.

Passt ein Angebot nicht, stehen in den Produktdetails unter „Passt nicht?“ zwei
Möglichkeiten:

- **Angebot ausschließen:** Es ist nicht das gesuchte Produkt. Kein Lauf zählt es
  mehr. Das hilft etwa bei gebrauchter Ware, die ihr Titel nicht verrät.
- **Nur diese Messung verwerfen:** Der eine Preis war falsch. Der nächste Lauf
  misst das Angebot neu.

Beides bleibt gespeichert und lässt sich mit „Wieder zählen“ zurücknehmen.

### 8. Preisziel prüfen und alarmieren

Erreicht ein vergleichbares Angebot das Preisziel und ist die Alarmierung für
das Produkt aktiv, sendet Preisalarm eine ntfy-Nachricht. Danach bleibt es still,
bis der Preis wieder über das Ziel gestiegen und erneut gefallen ist. Nimmt ntfy
eine Nachricht nicht an, steht das im Laufprotokoll, und der nächste Lauf
versucht es erneut.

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
| `pnpm db:migrate` | Datenbankmigrationen anwenden; vorhandene Daten werden vorher gesichert |
| `pnpm db:backup` | Kopie der Datenbank in `data/backup/` anlegen |
| `pnpm db:generate` | Migration nach Schemaänderungen erzeugen |
| `pnpm db:seed` | Tabellen leeren und Demo-Daten schreiben; eigene Produkte nur mit `--force` |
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
| `pnpm build:backup` | Sicherung bündeln (fürs Container-Image) |
| `pnpm exec tsx scripts/lock-probe.ts` | Prüft die Sperre, auf der die Worker-Einzelinstanz beruht |
| `pnpm capture:serp "<Suche>" <datei.json>` | Echte SerpApi-Antwort unter `fixtures/` speichern |
| `pnpm review:check` | Review-Zyklus prüfen; verändert Demo-Daten |

In die Datenbank hineinsehen lässt sich mit einem Desktop-Programm wie
[DB Browser for SQLite](https://sqlitebrowser.org/). Drizzle Studio ist
absichtlich nicht dabei: Solange es läuft, führt es SQL-Befehle für jede Webseite
aus, die ihm welche schickt.

Eine einzelne Testdatei kann so ausgeführt werden:

```bash
pnpm test tests/price/unit.test.ts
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

Die App ist damit nur von diesem Rechner aus erreichbar. Soll sie es auch von
anderen Geräten im Heimnetz sein:

```bash
pnpm start -H 0.0.0.0
```

Danach öffnet `http://<IP-Adresse>:3000` sie auf jedem Gerät im selben Netz, und
jedes davon darf dann alles, denn
[es gibt keine Anmeldung](#sicherheit-es-gibt-keine-anmeldung).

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

```bash
pnpm db:backup
```

legt eine geprüfte Kopie der Datenbank in `data/backup/` ab, auch während Web-App
und Worker laufen. `pnpm db:migrate` tut das von selbst, bevor es das Schema
ändert. Eigene Kopien, die älter als zwei Wochen sind, werden dabei gelöscht.

Zurückspielen: Web-App und Worker beenden, `data/app.db-wal` und
`data/app.db-shm` löschen und die Kopie an die Stelle von `data/app.db` setzen.

`.env` enthält Geheimnisse und sollte getrennt und geschützt behandelt werden.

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
Produkt anlegen oder für eine Demo `pnpm db:seed` ausführen.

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

### „Zugriff abgelehnt“

Die App wird unter einem Namen aufgerufen, den sie nicht kennt. Die Meldung nennt
ihn. Ist es der eigene oder der, unter dem ein Reverse Proxy sie aufruft, gehört er
in `APP_ORIGINS`; danach die App oder den Stack neu starten. Was dort schon steht,
verrät nur das Log der App. Warum das nötig ist, steht unter
[Eigene URL vergeben](#3-eigene-url-vergeben).

### Der Lauf startet zur falschen Uhrzeit

Im Container rechnet Node in UTC, solange nichts anderes gesetzt ist.
`WORKER_TZ` setzen. Die Startausgabe des Workers und die Einstellungsseite
nennen beide die Zone, in der der Zeitplan gelesen wird.

### `database is locked`

Alle Anwendungszugriffe öffnen SQLite mit WAL und einem Busy-Timeout. Prüfen,
ob ein externes Programm die Datei exklusiv geöffnet hat und ob App und Worker
tatsächlich dieselbe reguläre SQLite-Datei verwenden.

### Ein geplanter Lauf startet nicht

Unten links in der App, am Handy oben, steht, wann als Nächstes gesucht wird. Steht
dort „meldet sich nicht“, läuft der Worker nicht. Nach seinem Start sucht er nicht
sofort, sondern zur nächsten Uhrzeit; „Jetzt suchen“ geht jederzeit. Einen Termin,
zu dem der laufende Worker nicht drankam, holt er nach.

## Projektstruktur

```text
app/                         Next.js App Router und Seiten
  produkte/                  Produktliste, Details und Definition
  review/                    Klärung unsicherer Angebote
  alarme/                    Alarmhistorie
  laeufe/                    Worker-Läufe und Fehlerauswertung
  einstellungen/             Suchplan, übrige Suchen, Testnachricht, Zugangsdaten
  willkommen/                Onboarding
src/
  components/                Oberfläche, nach Seiten geordnet
  db/                        Schema, SQLite-Verbindung und Datenzugriff
  lib/
    alert/                   Alarmentscheidung und Deduplizierung
    llm/                     Anthropic-Client und Spec-Validierung
    match/                   Deterministisches Matching
    notify/                  ntfy-Anbindung
    pipeline/                Orchestrierung eines Suchlaufs
    price/                   Geld-, Mengen- und Einheitenlogik
    review/                  Angebotsdaten zu einer Prüffrage
    search/                  SerpApi-Client
    ui/                      Logik der Oberfläche ohne Datenbank
    view/                    Server-seitige View Models
  worker/                    Scheduler und Worker-Laufzeit
drizzle/                     Datenbankmigrationen
fixtures/                    Gespeicherte und synthetische Testdaten
scripts/                     Manuelle Prüf- und Capture-Skripte
tests/                       Vitest-Test-Suite
openspec/                    Spezifikationen und Änderungen
deploy/                      Der Weg auf den eigenen Server
.github/workflows/           Prüfung, Weg auf den Server, Veröffentlichung einer Version
docs/                        Konzeption, Implementierungsplan und Findings
Dockerfile                   Ein Image für Migration, App, Worker und Sicherung
docker-compose.yml           Der Stack, wie ihn ein Empfänger einfügt
docker-entrypoint.sh         Prüft das Datenverzeichnis, dann exec
docker-backup.sh             Sichert bei jedem Start und jede Nacht
proxy.ts                     Entscheidet, unter welchen Adressen die App antwortet (früher „middleware“)
```

## Sicherheit und Datenschutz

- **Die Anwendung hat keine Anmeldung.** Siehe
  [Sicherheit: es gibt keine Anmeldung](#sicherheit-es-gibt-keine-anmeldung).
- `.env` niemals committen oder weitergeben.
- Das ntfy-Topic wie ein Geheimnis behandeln.
- Preisalarm zeigt in der UI nur an, **ob** Zugangsdaten gesetzt sind; Werte,
  Teilwerte, Längen oder Hashes werden nicht an den Browser übertragen.
- Im Container läuft nichts als `root`. Schreiben können die Dienste nur in den
  Datenspeicher und in ein flüchtiges `/tmp`.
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
- [Betrieb auf einem Server](deploy/README.md) – wie ein Push live geht, wie der
  Server eingerichtet wird und wie eine Sicherung zurückkommt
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
