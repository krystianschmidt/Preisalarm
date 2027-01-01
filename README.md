# Preisalarm

> **English summary.** Preisalarm is a self-hosted price tracker for products that
> are defined by their attributes instead of a single product URL (e.g. *"winter
> tyres 205/55 R16, Continental/Michelin/Goodyear, set of four, max. €480"*). A
> form, or a chat backed by the Anthropic API, turns the request into a
> structured, schema-validated product spec. A separate worker searches Google
> Shopping, eBay and classified ads via SerpApi and judges every offer by
> deterministic rules. An optional small model reads each new title once, to tell
> a device from its accessories and to group offers by model. What a title leaves
> open is looked up on the offer's product page, again through SerpApi, and only
> what stays uncertain goes to a review queue. Offers are weighed by price, brand,
> ratings and seller, the price history is kept and push alerts are sent via ntfy.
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

Lokaler Preiswächter für Produkte, die nicht über eine feste Artikelnummer,
sondern über ihre Eigenschaften definiert werden.

Statt nur eine konkrete URL zu beobachten, kann Preisalarm zum Beispiel nach
„Winterreifen 205/55 R16 von Continental, Michelin oder Goodyear, vier Stück,
höchstens 480 € pro Satz“ suchen. Beschrieben wird das Gesuchte in einem Formular
oder im Gespräch mit einer KI. Ein separater Worker sucht dann regelmäßig bei
Google Shopping, auf Wunsch auch bei eBay und in Kleinanzeigen. Er fasst die
Treffer nach Modellen zusammen, wägt Preis und Qualität ab, speichert den
Preisverlauf und meldet sich auf dem Handy, sobald etwas dabei ist.

> **Projektstatus:** Das MVP läuft Ende-zu-Ende. Echte Suchen, ein echtes Gespräch
> mit Anthropic, eine Nachricht aufs Telefon und der Container-Stack sind seit dem
> 31.12.2026 erprobt, die weiteren Quellen und die KI-Hilfe seit dem 01.01.2027.
> Jeder Push auf `main` geht auf den eigenen Server, siehe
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

- Produkte beschreiben, im Formular oder im Gespräch mit einer KI: eine
  Produktart oder ein bestimmtes Modell, mit Maßen, Marken, Menge, Zustand und
  Preisziel
- Suche bei Google Shopping, auf Wunsch auch bei eBay, in Kleinanzeigen und bei
  allen Händlern des besten Treffers. Alles über SerpApi, kein direktes
  Shop-Scraping
- Feste Regeln, die für jedes Angebot nachvollziehbar sind. Auf Wunsch liest eine
  KI die Titel mit und erkennt Zubehör und falsche Modelle
- Ein Eintrag je Modell statt einer langen Liste, auf Wunsch nur neu oder
  gebraucht, nur eine Variante oder nur eine Marke
- Empfehlung nach Preis, Marke, Bewertungen und Verkäufer, mit einstellbarem
  Gewicht
- Tests, Bewertungen und Meinungen zu einem Modell auf Knopfdruck
- Lässt ein Titel etwas offen, sieht die App auf der Seite des Angebots nach.
  Bleibt es unklar, fragt sie, statt zu raten
- Aussortiertes steht mit dem Grund da und lässt sich zurückholen
- Korrekte Unterscheidung zwischen Stück-, Paket- und Gesamtpreisen
- Preisverlauf je Produkt, auch als Tabelle für Excel. Falsche Messungen lassen
  sich verwerfen
- Nachrichten aufs Handy über ntfy, je Produkt wählbar: beim Preisziel, bei jedem
  neuen Angebot, bei einem Tiefstpreis oder Preissturz. Nichts kommt doppelt, und
  nachts ist auf Wunsch Ruhe
- Startseite mit dem, was seit gestern günstiger wurde oder dazukam
- „Gekauft“ schließt ein Produkt ab, „Kopieren“ beginnt das nächste mit seinen
  Angaben
- „Jetzt suchen“ je Produkt oder für alle, dazu ein Suchplan mit Uhrzeiten und
  einem eigenen Abstand je Produkt
- Anzeige der übrigen Suchen, und eine Nachricht, wenn nicht mehr gesucht werden
  kann
- Alles auch am Handy bedienbar und auf dessen Startbildschirm legbar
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
  ▼                        ▲
Anthropic API (optional)   │
  ▲                        │
  │ KI-Hilfe               │
  │                        │
Worker ────────────────────┘
  │
  ├─ SerpApi: Google Shopping, eBay, Kleinanzeigen, Händler
  ├─ feste Regeln, dann KI-Hilfe, dann Rückfrage
  └─ ntfy Push-Benachrichtigungen
```

Die Web-App und der Worker müssen parallel laufen. Der Worker ist absichtlich
nicht Teil des Next.js-Prozesses: Preisprüfungen sollen unabhängig von
Webanfragen und Browser-Sitzungen ausgeführt werden. In der Oberfläche heißt er
„Suchdienst“.

### Tech-Stack

- Next.js 16 und React 19
- TypeScript
- SQLite mit `better-sqlite3`
- Drizzle ORM und Drizzle Kit
- Zod für Produktspezifikationen und Eingabevalidierung
- Anthropic SDK für den Definitionschat und die KI-Hilfe, beides optional
- SerpApi für alle Suchen
- `node-cron` für geplante Preisprüfungen
- ntfy für Push-Benachrichtigungen
- Vitest, ESLint und Prettier

## Installation als Container-Stack

Das ist der Weg, wenn Preisalarm **benutzt** und nicht entwickelt werden soll.
Auf dem Zielrechner werden weder Node.js noch pnpm noch ein Compiler gebraucht,
und es muss kein einziger Befehl im Projekt ausgeführt werden — auch nicht nach
einem Update.

Benötigt werden ein Docker-Host und ein SerpApi-Schlüssel. Ein
Anthropic-Schlüssel kommt dazu, wenn eine KI beim Beschreiben und beim Lesen der
Angebote helfen soll.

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
| `ANTHROPIC_API_KEY` | für die KI | Ohne ihn wird ein Produkt im Formular beschrieben, und über Angebote entscheiden nur die Regeln. |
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
- Optional: ein **Anthropic-API-Schlüssel** für das Gespräch beim Anlegen und für
  die KI-Hilfe
- Optional: die **ntfy-App** oder ein anderer ntfy-Client für Push-Alarme

Was der Betrieb kostet (Stand Januar 2027):

- **SerpApi:** 250 Suchen pro Monat sind kostenlos. Je Lauf kostet jede
  Suchanfrage eine, jede zusätzliche Quelle eine weitere. Ein Produkt mit einer
  Anfrage und allen Quellen braucht täglich gesucht rund 120 im Monat, wöchentlich
  gesucht reicht es für ein gutes Dutzend davon. Das Nachsehen auf den Seiten der
  Angebote nimmt nur, was die geplanten Suchen übrig lassen.
- **Anthropic, freiwillig:** Ein Produkt im Gespräch anzulegen kostete beim ersten
  Mal rund 0,10 US-Dollar. Die KI-Hilfe kostete im ersten Lauf eines Produkts rund
  einen US-Cent, danach liest sie nur noch neue Titel und Seiten. Sie ist aus, bis
  sie in den Einstellungen eingeschaltet wird, und pausiert am eingestellten
  Monatslimit.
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

# Optional für das Gespräch beim Anlegen und die KI-Hilfe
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
| `ANTHROPIC_API_KEY` | Definitionschat und KI-Hilfe | Optional, Anthropic-API-Schlüssel |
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

Jede Suchanfrage, jede zusätzliche Quelle und jede geöffnete Angebotsseite
verbraucht in einem echten Lauf eine Suche, ebenso `pnpm capture:serp`. Der Worker
begrenzt einen Lauf als Sicherheitsnetz auf insgesamt 50 Suchanfragen; so viele
beantwortet SerpApi kostenlos pro Stunde. Reicht das nicht für alle Produkte,
kommen die übrigen im nächsten Lauf zuerst dran.

### Anthropic (optional)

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

Mit dem Schlüssel steht das Gespräch beim Anlegen sofort bereit. `ANTHROPIC_MODEL`
gilt nur dafür.

Die **KI-Hilfe** im Worker wird unter **Einstellungen** eingeschaltet. Dort steht
auch, was sie diesen Monat gekostet hat:

- **Sparsam** liest mit Claude Haiku und reicht meistens.
- **Gründlich** liest mit Claude Opus und kostet rund das Vierzigfache.
- Am eingestellten Monatslimit pausiert sie. Gesucht wird weiter, dann entscheiden
  nur die Regeln.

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
Testbefehl sendet genau eine echte Benachrichtigung, ebenso der Knopf unter
**Einstellungen → Benachrichtigung**.

Dort lässt sich auch einstellen, **wie** Nachrichten kommen:

- **Ruhezeit:** Gesucht wird trotzdem, die Nachricht kommt an ihrem Ende.
- **Knopf zu dieser Seite:** Eine Nachricht führt dann auch zum Produkt in
  Preisalarm und nicht nur zum Angebot. Übernommen wird die Adresse, unter der die
  Einstellungen gerade offen sind, also am besten auf dem Handy einschalten. Sie
  geht mit jeder Nachricht über den Server von ntfy, deshalb ist der Knopf aus.

### Suchplan

Unter **Einstellungen** stehen ein bis vier Uhrzeiten am Tag und daneben, wie
viele Suchen das im Monat braucht. Jede Suchanfrage und jede zusätzliche Quelle
eines Produkts zählt bei jedem Lauf einzeln. Reicht das Kontingent nicht, lässt
sich auf der Seite eines Produkts einstellen, dass es seltener gesucht wird:
täglich, alle zwei Tage, wöchentlich oder nur von Hand.

Der Schalter **Auf den Seiten nachsehen** legt fest, ob der Worker die Seite eines
Angebots öffnet, bevor er fragt. Das kostet eine Suche je Seite. Jede wird nur
einmal geöffnet, höchstens zehn je Produkt und Lauf, und die geplanten Suchen gehen
vor: Wird das Kontingent knapp, öffnet er weniger oder keine.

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
App mit „Jetzt suchen“ verlangt wird. Mit `Strg+C` wird er beendet. Läuft gerade
eine Suche, wird das angefangene Produkt noch fertig bearbeitet; ein zweites
`Strg+C` beendet sofort.

Für einen unmittelbaren einzelnen Testlauf:

```bash
pnpm worker:once
```

Der einmalige Worker beendet sich nach dem Lauf. Ein Exit-Code ungleich null
bedeutet, dass der Lauf abgebrochen wurde oder mindestens einen Fehler
protokolliert hat. Die detaillierte Zusammenfassung erscheint im Terminal und
später in der Oberfläche unter „Suchläufe“.

## So funktioniert Preisalarm

### 1. Ersteinrichtung

Eine leere Installation öffnet das Onboarding. Dort wird angezeigt, welche
Zugangsdaten konfiguriert sind. Danach kann direkt das erste Produkt angelegt
oder das Onboarding übersprungen werden.

### 2. Produkt beschreiben

Unter **Produkte → Neues Produkt** führen zwei Wege zum selben Ergebnis:

- **Beschreiben**, mit Anthropic-Schlüssel: das Gesuchte in eigenen Worten. Die KI
  fragt nach, bis alles beisammen ist, und macht einen Vorschlag, der sich vor dem
  Anlegen anpassen lässt.
- **Selbst ausfüllen:** dasselbe als Formular.

Gesucht wird entweder eine **Produktart**, zu der die App passende Modelle findet
und vergleicht, oder ein **bestimmtes Modell**, für das sie den besten Preis sucht.
Dazu gehören:

- Preisziel und Menge, und ob es für alle zusammen oder pro Stück gilt
- neu, gebraucht oder beides, mit eigener Obergrenze für Gebrauchtes
- Wörter, die im Titel stehen müssen oder nicht dürfen, Maße und Marken
- in eigenen Worten, worauf es ankommt; das liest die KI-Hilfe
- die Suchanfragen und die Quellen
- ob bei der Empfehlung der Preis oder die Qualität mehr zählt

Alles davon lässt sich später ändern, nur nicht, ob es eine Produktart oder ein
bestimmtes Modell ist. Neue Regeln gelten sofort, auch für schon Gefundenes.

### 3. Suche ausführen

Der Worker sucht für jedes aktive Produkt bei Google Shopping und in den
eingeschalteten weiteren Quellen:

| Quelle | Was sie bringt |
| --- | --- |
| Google Shopping | Angebote von Shops, meistens mit Sternen. Eine Suche je Suchanfrage |
| eBay | Neues und Gebrauchtes mit Zustand, Verkäufer und Versand, ohne Auktionen |
| Kleinanzeigen | Anzeigen mit Ort und Link, etwa jede zweite mit Preis. In den Preisverlauf kommen sie nicht: Sie können längst verkauft sein |
| Alle Händler zum besten Treffer | Versandkosten und Links direkt in die Shops |

Fehler werden pro Produkt und pro Suchanfrage isoliert: Eine fehlgeschlagene Suche
beendet nicht den gesamten Lauf.

Sind bestimmte Marken verlangt, gehört ihr Name in die Suchanfrage, am besten eine
Anfrage je Marke. Ohne ihn liefert Google fast nur andere Marken.

Nennt ein Angebot seinen Versand, ist er im Preis enthalten. Sonst steht „Versand
nicht genannt“ dabei, so ist es bei Google Shopping fast immer.

### 4. Einheit und Menge auflösen

Vor einem Preisvergleich ermittelt Preisalarm, ob ein Angebot einen Stückpreis,
ein Mehrfachpack oder einen Gesamtpreis beschreibt. Ein Preis für einen Reifen
darf beispielsweise nicht direkt mit einem Zielpreis für vier Reifen verglichen
werden. Bleibt die Einheit unklar, wird keine scheinbar exakte Entscheidung
getroffen.

### 5. Angebote beurteilen

Drei entscheiden mit:

1. **Feste Regeln** klären alles, was eine Tatsache ist: verlangte und
   ausgeschlossene Wörter, Maße, Marken, Zustand, Währung, Monatsraten und ob der
   Preis glaubhaft ist. Auch Zubehör, Ersatzteile und Defektes fallen hier weg,
   ebenso Handys, deren Preis nur mit Vertrag gilt, und bei einem bestimmten
   Modell seine Geschwister: „Pro Max“, wenn „Pro“ gesucht ist. Kommt mit einem
   Update eine Regel dazu, gilt sie beim Start des Suchdienstes auch für das, was
   schon gefunden ist.
2. **Die KI-Hilfe**, falls eingeschaltet, liest jeden neuen Titel einmal: Ist es
   das Gesuchte, und welches Modell ist es? Was eine Regel aussortiert hat, holt
   sie nicht zurück.
3. **Der Mensch** wird gefragt, wenn danach noch etwas offen ist. Seine Antwort
   geht vor.

Vor der Rückfrage sieht der Worker selbst nach. Oft steht die fehlende Angabe auf
der Seite des Angebots, beim Händler im Titel, in den Merkmalen oder in der
Beschreibung. Regeln und KI-Hilfe urteilen dann noch einmal. Verkaufen dort mehrere
Händler verschiedene Ausführungen, gilt nur, was dieser eine dazuschreibt.

Auch der **günstigste Treffer** wird so geprüft, bevor sein Preis zählt: An ihm
hängen das Preisziel und die Nachricht.

Glaubhaft ist ein Preis nicht, wenn er unter 15 Prozent des Preisziels liegt oder
unter einem Fünftel dessen, was dasselbe Modell oder dieselbe Variante sonst kostet.
Unter der Hälfte des Üblichen bleibt das Angebot stehen, mit dem Hinweis
„Auffallend günstig“, auch in der Nachricht aufs Handy. Was üblich ist, sagen die
Angebote der letzten zwei Monate, sobald es fünf davon gibt. Bei einem bestimmten
Modell steht dieser Betrag auch neben dem Preisziel: Liegt das Ziel weit darunter,
kommt lange keine Nachricht.

Was weggefallen ist, steht auf der Produktseite unter „Aussortiert“, nach Gründen
geordnet. „Passt doch“ holt ein Angebot zurück.

### 6. Unklare Fälle beantworten

Nennt ein Angebot zum Beispiel die verlangte Reifengröße nicht, und steht sie auch
auf seiner Seite nicht, erscheint es unter **Fragen** und wird dort bestätigt oder
abgelehnt. Eine Bestätigung speichert auch den zurückgehaltenen Preis. Der erste
Lauf fragt am meisten: bei einer echten Reifensuche, noch ohne Nachsehen, nach 14
von 40 Angeboten. Was unklar ist und weit über dem Preisziel liegt, wird ohne
Rückfrage aussortiert.

Sind Seiten noch nicht angesehen, steht über den Fragen der Knopf **„Auf den Seiten
nachsehen“** und daneben, wie viele Suchen das kostet. Was sich dabei klärt,
verschwindet von selbst. Bei den übrigen steht, was auf der Seite zu finden war.

Ein späterer Lauf fragt dasselbe nicht noch einmal, auch nicht, nachdem das Produkt
bearbeitet wurde. Eine Ablehnung gilt immer. Eine Bestätigung gilt für das, wonach
gefragt war: Widerspricht das Angebot später einer anderen Regel, fällt es
trotzdem weg. Jede Antwort lässt sich unter „Bereits beantwortet“ zurücknehmen.

### 7. Vergleichen und abwägen

Was passt, steht auf der Produktseite nach Modellen geordnet: ein Eintrag je
Modell, darunter alle, die es verkaufen. Ganz oben stehen bis zu vier Vorschläge
mit ihren Gründen:

- die **Empfehlung**
- das günstigste Angebot
- das beste neue, wenn das empfohlene gebraucht ist, und umgekehrt
- das am besten bewertete

Über der Liste steht, was jede Variante mindestens kostet, etwa „3060 ab 325 €“ und
„5060 Ti ab 590 €“. Ein Tipp darauf zeigt nur sie. Varianten sind die Einträge mit
einer Zahl unter „Eins davon im Titel“. Gibt es keine, stehen dort die Marken.

In die Empfehlung gehen Preis, Marke, Sterne und ihre Anzahl, der Zustand und der
Verkäufer ein, dazu Testberichte, sobald sie geladen sind. Wie viel Qualität kosten
darf, ist umschaltbar: „Nur der Preis“, „Ausgewogen“ oder „Qualität zuerst“.
Gemeldet wird immer nach dem Preis.

„Tests und Bewertungen“ holt zu einem Modell Sterne, Meinungen, Testberichte,
Videos und alle Händler. Das kostet zwei Suchen. Die KI-Hilfe fasst es zusammen.

### 8. Preisverlauf

Jedes passende Angebot mit einem Preis wird bei jedem Lauf gemessen, und zwar
einmal, auch wenn mehrere Suchanfragen es finden. Als Preis eines Laufs zählt sein
günstigstes vergleichbares Angebot.

- **Ein Angebot ist nicht das Gesuchte:** „Passt nicht“ schließt es aus, „Modell
  ausschließen“ alle mit demselben Modell. Kein Lauf zählt sie mehr.
- **Nur ein einzelner Preis war falsch:** Unter „Messungen hinter den Zahlen“
  lässt sich die eine Messung verwerfen. Der nächste Lauf misst neu.

Beides bleibt gespeichert und lässt sich zurücknehmen.

„Als Tabelle laden“ gibt alle Messungen als Datei für Excel oder ein anderes
Tabellenprogramm heraus, auch die verworfenen, mit dem Grund.

### 9. Nachrichten

Was ein Produkt meldet, steht auf seiner Seite unter **Alarm**:

| Anlass | Wann |
| --- | --- |
| Preisziel erreicht | Einmal, bis der Preis wieder über das Ziel gestiegen ist. Das ist voreingestellt |
| Anzeige im Preisziel | Ohne Zutun, wenn in Kleinanzeigen gesucht wird: jede neue einmal, solange kein Händler so günstig ist |
| Jedes neue Angebot | Statt „einmal“: alles, was neu passt und höchstens das Ziel kostet, auch neue Kleinanzeigen, selbst ohne Preis |
| Neuer Tiefstpreis | Mindestens zwei Prozent günstiger als je zuvor |
| Preissturz | Ab 10, 15, 20 oder 30 Prozent unter dem üblichen Preis der letzten 30 Tage |

- Die letzten beiden gehen auch ohne Preisziel. Sie beginnen nach fünf Tagen und
  fünf Suchen, vorher fehlt der Vergleich.
- Zu einem Produkt kommt je Lauf höchstens eine Nachricht. Gibt es mehrere Anlässe,
  steht der wichtigste vorn.
- Nimmt ntfy eine Nachricht nicht an, steht das bei den Suchläufen, und der nächste
  Lauf versucht es erneut.
- Kann nicht mehr gesucht werden, kommt ebenfalls eine Nachricht, einmal je
  Ursache: Die Suchen sind aufgebraucht, der Schlüssel wird abgelehnt, oder zwei
  Läufe hintereinander blieben ohne Antwort. Dasselbe steht auf der Startseite.

Was verschickt wurde, steht unter **Alarme**.

### 10. Abschließen oder neu beginnen

- **„Gekauft“** beendet die Suche nach einem Produkt und hält fest, was es wo
  gekostet hat. Der Verlauf bleibt. „Weiter beobachten“ nimmt es zurück.
- **„Kopieren“** öffnet das Formular mit denselben Angaben, etwa für eine zweite
  Größe.
- **„Pausieren“** hält die Suche an, **„Löschen“** entfernt das Produkt samt
  Verlauf.

### 11. Lauf auswerten

Jeder Worker-Lauf wird bereits beim Start in der Datenbank vermerkt. Erfasst
werden unter anderem verbrauchte Suchen, gefundene Angebote, neue Messungen,
offene Fragen, Alarme und einzelne Fehler. Ein beim Neustart noch offener Lauf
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
| `pnpm capture:serp "<Suche>" <datei.json> [ebay]` | Echte SerpApi-Antwort unter `fixtures/` speichern |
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

Der Worker meldet sich jede Minute. Die App zeigt das unten links an, am Handy
oben, und sagt nach drei stillen Minuten, dass er sich nicht meldet. Neu starten
muss ihn der Prozessmanager.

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

### Beim Anlegen erscheint nur das Formular

Das Gespräch braucht einen Anthropic-Schlüssel. Prüfen, ob `ANTHROPIC_API_KEY` in
`.env` gesetzt ist, und die Web-App nach einer Änderung der Datei neu starten.

### Die KI-Hilfe tut nichts

Unter **Einstellungen** steht, warum: ausgeschaltet, ohne Schlüssel oder am
Monatslimit. Den Schlüssel braucht der Worker genauso wie die Web-App.

### Alle Angebote werden gefragt oder aussortiert

Unter „Aussortiert“ steht auf der Produktseite, welche Regel greift. Häufig ist es
ein Pflichtwort, das so in kaum einem Titel steht. Umgekehrt braucht die App
mindestens ein Wort, ein Maß, feste Marken oder die KI-Hilfe, um überhaupt
unterscheiden zu können.

### Der Worker meldet einen fehlenden `SERPAPI_KEY`

Den Schlüssel in `.env` eintragen und den Worker neu starten. Ohne Schlüssel
startet der Worker zwar, aber jede echte Produktsuche schlägt fehl und wird im
Laufprotokoll erfasst.

### Es kommt keine Push-Benachrichtigung an

- Ist `NTFY_TOPIC` in `.env` gesetzt?
- Ist genau dieses Topic im ntfy-Client abonniert?
- Zeigt `NTFY_SERVER` auf denselben Server wie der Client?
- Kommt `pnpm alert:test` auf dem Gerät an?
- Sind am Produkt Nachrichten eingeschaltet, und ist einer der gewählten Anlässe
  eingetreten? Führt die Auswahl zu gar keiner Nachricht, sagt es die Seite.
- Steht unter **Alarme** „kommt nach der Ruhezeit“? Dann ist sie noch unterwegs.
- Steht auf der Startseite ein roter Hinweis? Dann wird gerade nicht gesucht.

### Der Knopf in der Nachricht führt ins Leere

Er führt zu der Adresse, unter der die App beim Einschalten offen war. Die
Einstellungen auf dem Handy öffnen und dort „Stattdessen … verwenden“ wählen.
Unterwegs erreicht das Handy eine App im Heimnetz nur über ein VPN.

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
  produkte/                  Produktliste, Details, Anlegen und Bearbeiten
  review/                    Offene und beantwortete Fragen
  alarme/                    Alarmhistorie
  laeufe/                    Suchläufe und Fehlerauswertung
  einstellungen/             Suchplan, KI-Hilfe, Benachrichtigung, Zugangsdaten
  willkommen/                Onboarding
public/                      Symbole für den Startbildschirm des Handys
src/
  components/                Oberfläche, nach Seiten geordnet
    market/                  Empfehlung, Modelle und Aussortiertes eines Produkts
    spec/                    Das Formular zum Beschreiben eines Produkts
  db/                        Schema, SQLite-Verbindung und Datenzugriff
  lib/
    alert/                   Wann eine Nachricht fällig ist und was darin steht
    assistant/               KI-Hilfe: Titel lesen, Tests zusammenfassen, Kosten
    llm/                     Anthropic-Client und Definitionschat
    match/                   Regeln, Entscheidung und Modellerkennung
    notify/                  ntfy-Anbindung und Ruhezeit
    pipeline/                Orchestrierung eines Suchlaufs
    price/                   Geld-, Mengen- und Einheitenlogik
    review/                  Angebotsdaten zu einer Prüffrage
    search/                  SerpApi: Google Shopping, eBay, Kleinanzeigen, Händler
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
- Produktsuchen laufen ausschließlich über die konfigurierte SERP-API. Shops,
  Kleinanzeigen und Preisvergleichsseiten werden nicht direkt abgefragt.
- An Anthropic geht, was im Gespräch beim Anlegen geschrieben wird. Mit
  eingeschalteter KI-Hilfe gehen auch die Produktbeschreibung, die Titel der
  Angebote samt den eigenen Antworten darauf, Merkmale und Beschreibung von den
  Seiten, auf denen nachgesehen wurde, und die Funde zu Tests und Bewertungen
  dorthin. Der Name des Verkäufers wird nicht mitgeschickt.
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
