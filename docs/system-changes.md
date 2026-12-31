# Änderungen außerhalb des Projektordners

Dieses Dokument protokolliert **jede** Änderung, die außerhalb von
`<Projektordner>` am System vorgenommen wurde — damit
nachvollziehbar bleibt, was auf dem Rechner installiert oder verändert wurde,
und damit es rückgängig gemacht werden kann.

Alles, was *innerhalb* des Projektordners passiert, steht hier bewusst **nicht**
drin: das ist über Git nachvollziehbar.

---

## 2026-07-28 — pnpm über Corepack aktiviert

**Anlass:** Der Implementierungsplan empfiehlt `pnpm` als Paketmanager
(Change `verify-serp-and-price-unit`, Task 1.1). `pnpm` war auf dem System nicht
installiert; `corepack` (Teil von Node.js) war vorhanden.

**Ausgeführte Befehle:**

```
corepack enable pnpm
corepack prepare pnpm@9.15.9 --activate
pnpm install          # im Projektordner, füllt aber den globalen Store
```

**Warum Version 9.15.9 gepinnt:** `corepack enable pnpm` hat zunächst pnpm
11.17.0 geholt. Das ist mit Node 20.11.1 nicht lauffähig — jeder Aufruf brach mit
`ERR_VM_DYNAMIC_IMPORT_CALLBACK_MISSING` ab (das mitgelieferte Corepack ist zu
alt, um diese pnpm-Version zu laden). 9.15.9 ist die letzte Zeile, die mit
Node 20 sauber läuft.

### Erzeugte Dateien und Ordner

| Pfad | Was | Größe |
|---|---|---|
| `$env:APPDATA\nvm\v20.11.1\pnpm` | Corepack-Shim (Shell) | 314 B |
| `$env:APPDATA\nvm\v20.11.1\pnpm.CMD` | Corepack-Shim (cmd) | 210 B |
| `$env:APPDATA\nvm\v20.11.1\pnpm.ps1` | Corepack-Shim (PowerShell) | 849 B |
| `$env:LOCALAPPDATA\node\corepack\pnpm\11.17.0\` | heruntergeladenes pnpm (**nicht nutzbar**, s. o.) | — |
| `$env:LOCALAPPDATA\node\corepack\pnpm\9.15.9\` | aktiv genutztes pnpm | — |
| `$env:LOCALAPPDATA\pnpm\store\v3\` | globaler pnpm-Paket-Store | damals 64,5 MB / 1.511 Dateien — **aktueller Stand unten** |

Die Shims liegen im nvm-Ordner der **aktuell aktiven** Node-Version
(v20.11.1). Bei einem Wechsel der Node-Version über nvm ist `pnpm` dort
zunächst nicht verfügbar — dann erneut `corepack enable pnpm` ausführen.

### Auswirkung außerhalb dieses Projekts

`pnpm` ist ab jetzt systemweit im Terminal verfügbar (für Node 20.11.1). Der
Store unter `AppData\Local\pnpm\store` wird von **allen** pnpm-Projekten auf
diesem Rechner geteilt und wächst mit jedem weiteren Projekt.

### Rückgängig machen

```
corepack disable pnpm                                    # entfernt die Shims
Remove-Item -Recurse "$env:LOCALAPPDATA\node\corepack\pnpm"
Remove-Item -Recurse "$env:LOCALAPPDATA\pnpm\store"   # gibt ~2,1 GB frei (Stand unten)
```

Node.js selbst wird davon nicht berührt — Corepack bleibt Teil der
Node-Installation.

---

## 2026-07-28 — native Abhängigkeit `better-sqlite3` kompiliert

**Anlass:** Change `datenmodell-und-produkt-spec`, Task 1.1/1.2. `better-sqlite3`
ist ein natives Modul und wird bei der Installation aus dem Quelltext gebaut.

**Außerhalb des Projekts passiert dabei:**

| Pfad | Was |
|---|---|
| `$env:LOCALAPPDATA\pnpm\store\v3\` | wächst um die neuen Pakete (Drizzle, better-sqlite3, drizzle-kit) |
| `$env:LOCALAPPDATA\node-gyp\` | Node-Header-Dateien für den Build (von node-gyp angelegt) |

Der eigentliche Kompilat liegt im Projekt unter `node_modules` und ist damit
über `.gitignore` abgedeckt.

### Wichtig: Versionsbindung an Node 20

`better-sqlite3` **13.x verlangt Node ≥ 22**. pnpm installiert es trotzdem, der
Build läuft durch — aber jeder Aufruf stürzt zur Laufzeit mit einer
Zugriffsverletzung (`0xC0000005`) ab, ohne verwertbare Fehlermeldung.

Deshalb ist die Version bewusst auf **`^11.10.0`** festgenagelt. Das ist
dasselbe Muster wie bei pnpm oben: Das System läuft auf **Node 20.11.1**, und
mehrere aktuelle Pakete setzen inzwischen Node 22 voraus.

**Wenn später auf Node 22 LTS aktualisiert wird**, können beide Bindungen
gelöst werden — danach aber zwingend:

```
corepack enable pnpm            # Shims liegen pro Node-Version vor
pnpm rebuild better-sqlite3     # natives Modul gegen die neue ABI neu bauen
```

### Rückgängig machen

Nichts Zusätzliches nötig — das Entfernen des pnpm-Stores (siehe oben) räumt
auch diese Pakete weg. Die node-gyp-Header können mit
`Remove-Item -Recurse "$env:LOCALAPPDATA\node-gyp"` gelöscht werden.

---

## 2026-07-28 — Next.js installiert, Telemetrie abgeschaltet

**Anlass:** Change `ui-grundgeruest-und-kernscreens`, Task 1.1/1.2.

### Telemetrie deaktiviert

Next.js sammelt **standardmäßig anonyme Nutzungsdaten** und sendet sie an
Vercel. Für ein bewusst lokal betriebenes Tool passt das nicht, deshalb:

```
npx next telemetry disable
```

Das schreibt eine Opt-out-Markierung in Next' globale Konfiguration
(`$env:APPDATA\nextjs-nodejs\`) — also **außerhalb** des
Projekts und wirksam für **alle** Next.js-Projekte auf diesem Rechner.

> **Korrigiert am 2026-07-28:** Hier stand zuvor `next-nodejs`. Der Ordner
> heißt `nextjs-nodejs`. Nachgeprüft: `npx next telemetry status` meldet
> weiterhin „No data will be collected" — die Abschaltung gilt, nur der
> notierte Pfad war falsch.

Rückgängig: `npx next telemetry enable`. Status prüfen:
`npx next telemetry status`.

### Weitere Auswirkungen außerhalb des Projekts

| Pfad | Was |
|---|---|
| `$env:LOCALAPPDATA\pnpm\store\v3\` | wächst deutlich (Next, React, Recharts, Tailwind — ca. 300 Pakete) |
| `$env:APPDATA\nextjs-nodejs\` | Next-Konfiguration inkl. Telemetrie-Opt-out |

`sharp` (Bildverarbeitung, Next-Abhängigkeit) lädt beim Installieren
plattformspezifische Binärdateien nach — die landen im Projekt unter
`node_modules` und sind über `.gitignore` abgedeckt.

### Versionswahl: Next 15 statt 16

`next@16` verlangt Node ≥ 20.9 und wäre auf 20.11.1 knapp lauffähig. Gewählt
wurde trotzdem **15.5.22** (Node ≥ 18.18), weil in diesem Projekt bereits zwei
Pakete an der Node-Version gescheitert sind. Alles Benötigte (App Router,
Server Components) ist in 15 vollständig vorhanden.

### Nebenbefund: verirrte `package-lock.json` im Home-Verzeichnis

Next hat beim Start gewarnt, dass es den Workspace-Root auf
`$env:USERPROFILE\` legt — dort liegt eine `package-lock.json`, die **nicht zu
diesem Projekt gehört**. Ohne Gegenmaßnahme hätte Next beim Build Dateien weit
außerhalb des Projekts eingelesen. Behoben über `outputFileTracingRoot` in
`next.config.ts`.

Die Datei `the user profile's package-lock.json` selbst wurde **nicht angefasst** —
falls sie ein Überbleibsel ist, kannst du sie gefahrlos löschen.

---

## 2026-07-28 — Werkzeuge aus dem Audit-Change

**Anlass:** Change `konsolidierung-und-audit`. Der Baum hatte weder Linter noch
Formatierer noch Abdeckungsmessung.

**Neu im globalen pnpm-Store** (kein systemweiter Befehl, keine Konfiguration
außerhalb des Projekts):

| Paket | Wofür |
|---|---|
| `eslint` 9 + `eslint-config-next` 15 + `typescript-eslint` | Linting |
| `prettier` | Formatierung |
| `@vitest/coverage-v8` | Abdeckungsmessung |
| `vitest` 2 → 3, `vite` 5 → 6.4.3 | Sicherheitslücken schließen |

Dabei lief einmal `pnpm install --force`, was den kompletten Abhängigkeitsbaum
neu heruntergeladen hat — der Hauptgrund für das Wachstum des Stores.

Kurzzeitig war auch `server-only` installiert (Versuch, die Server/Client-Grenze
zu erzwingen). Es wurde wieder entfernt, weil es jeden Datenbank-Test brach;
Reste können im Store liegen.

---

## 2026-07-28 — Zeitplaner für den Worker

**Anlass:** Change `worker-und-zeitplan`.

**Neu im globalen pnpm-Store** — ein einziges Paket, ohne weitere
Abhängigkeiten. Kein systemweiter Befehl, keine Konfiguration außerhalb des
Projekts, kein Dienst und kein Autostart-Eintrag:

| Paket           | Wofür                        |
| --------------- | ---------------------------- |
| `node-cron` 4.6 | Zeitplan des Worker-Prozesses |

**Nicht installiert:** `@types/node-cron`, obwohl der Implementierungsplan es
nennt. node-cron 4 bringt eigene Typen mit; das `@types`-Paket beschreibt noch
Version 3 und hätte die richtigen Typen verdeckt.

Der Worker läuft **nur, solange du ihn im Terminal startest**. Er trägt sich
nirgends in Windows ein — kein Task Scheduler, kein Autostart, kein Dienst. Ist
das Terminal zu, ist er weg.

---

## 2026-07-28 — Umstieg auf Node 24 LTS, alle Versionsbindungen gelöst

**Anlass:** Node 20 ist **End-of-Life**. Sämtliche Pins in diesem Dokument
existierten aus genau einem Grund — die Laufzeit war zu alt für die aktuellen
Pakete. Deshalb wurde die Ursache behoben statt weiter darum herumgebaut.

### Node 24.18.0 (Active LTS) installiert

Heruntergeladen von `nodejs.org`, **SHA256 gegen `SHASUMS256.txt` geprüft**
(`0ae68406…e821`, stimmt überein), entpackt nach
`$env:APPDATA\nvm\v24.18.0\` — dorthin, wo `nvm install` es
ablegen würde.

Das Umschalten selbst (`nvm use 24.18.0`) wurde **von Hand in einem
Administrator-Terminal** ausgeführt: Die Verknüpfung
`C:\Program Files\nodejs` liegt in einem geschützten Pfad.

> **Hinweis für später:** `nvm.exe` erkennt, wenn es nicht in einer echten
> Konsole läuft, und öffnet dann ein Fenster „Terminal Only" statt zu
> antworten. Automatisierte Aufrufe laufen also ins Leere und erzeugen nur
> Dialoge — nvm-Befehle gehören in ein echtes Terminal.

### Was dadurch aufgelöst wurde

| Bindung | vorher | jetzt | Grund entfällt, weil |
| --- | --- | --- | --- |
| pnpm | 9.15.9 | **11.17.0** | 11.x verlangt Node ≥ 22.13 |
| better-sqlite3 | `^11.10.0` | **`^13.0.1`** | 13.x verlangt Node ≥ 22 |
| Next | 15.5.22 (exakt) | **`^16.2.12`** | Vorsicht wegen Node 20 |
| vitest / vite | 3 / 6.4.3 | **4 / 8** | verlangen Node ≥ 20.19 |
| @types/node | `^20` | **`^24`** | passt zur Laufzeit |

Der frühere Absturz von `better-sqlite3` (`0xC0000005`, ohne Meldung) ist weg —
mit einem direkten Rauchtest nachgeprüft, nicht nur angenommen.

### pnpm 11 ändert zwei Dinge, die stillschweigend wirken

1. **`pnpm.overrides` und `pnpm.auditConfig` in `package.json` werden nicht
   mehr gelesen.** pnpm meldet das mit *einer* Warnung und macht weiter — die
   Sicherheits-Overrides wären also wirkungslos gewesen, ohne dass etwas
   fehlschlägt. Sie sind nach `pnpm-workspace.yaml` umgezogen.
2. **Build-Skripte laufen nicht mehr automatisch** (`allowBuilds`). Das ist eine
   Absicherung gegen Lieferkettenangriffe. `better-sqlite3` braucht sie und ist
   dort freigegeben.

Zusätzlich lehnt pnpm 11 Pakete ab, die erst vor Stunden veröffentlicht wurden
(`minimumReleaseAge`). Das trat beim ersten Versuch auf; die Lockfile wurde
daraufhin neu aufgebaut, statt die Prüfung abzuschalten.

### Aufgeräumt

| Was | Freigegeben |
| --- | --- |
| Sechs EOL-Node-Versionen (18.0.0, 18.17.0, 18.19.0, 20.5.0, 20.11.1, 20.12.1) | 475,5 MB |
| `pnpm\store\v3` — Cache von pnpm 9, von pnpm 11 nicht mehr gelesen | 2.121,9 MB |
| `node-gyp`-Header für Node 20.11.1 | 51,1 MB |
| Corepack-Download pnpm 9.15.9 | 17,0 MB |
| `pnpm store prune` | 47,7 MB |
| **Summe** | **rund 2,7 GB** |

Behalten wurden **v22.0.0** (Ausweichmöglichkeit für andere Projekte) und
natürlich **v24.18.0**. `v16.13.1` (65,4 MB) wehrte sich zunächst mit „Zugriff
verweigert" auf jede Datei, wurde beim zweiten Anlauf über `rd /s /q` aber doch
entfernt — die Fehlermeldungen dabei waren irreführend.

### Dabei kaputtgegangen und repariert: global installierte CLIs

**nvm-windows legt global installierte npm-Pakete in der jeweiligen
Node-Version ab**, nicht an einer gemeinsamen Stelle. Mit `v20.11.1` verschwand
deshalb auch die dort global installierte **OpenSpec-CLI**, und
`npx openspec …` scheiterte anschließend mit „could not determine executable to
run".

Wiederhergestellt unter Node 24:

```
npm install -g @fission-ai/openspec     # stellt den Befehl `openspec` bereit
```

> **Korrigiert:** Weiter unten stand jahrelang „Kein globales npm-Paket
> installiert". Das war falsch — die OpenSpec-CLI war eine. Der Eintrag ist
> berichtigt.
>
> **Merksatz:** Nach jedem Wechsel der Node-Version fehlen sowohl die
> Corepack-Shims (`corepack enable pnpm`) als auch **alle global installierten
> CLIs**. Fällt später ein Befehl aus, ist das fast immer die Ursache.

### Rückgängig machen

```
nvm use 22.0.0          # oder eine andere installierte Version, im Admin-Terminal
corepack enable pnpm    # Shims liegen pro Node-Version vor
```

Die entfernten Node-Versionen und Store-Inhalte sind Downloads — sie kommen
bei Bedarf über `nvm install <version>` bzw. `pnpm install` zurück.

---

## 2026-07-29 — Anthropic-SDK für den Definitionschat

**Anlass:** Change `ki-definitionschat`.

**Neu im globalen pnpm-Store.** Kein systemweiter Befehl, keine Konfiguration
außerhalb des Projekts:

| Paket                    | Wofür                            |
| ------------------------ | -------------------------------- |
| `@anthropic-ai/sdk` 0.115 | Der Produkt-Definitionsdialog    |

**Erstes Paket, das aus der Web-Anwendung heraus einen kostenpflichtigen
Dienst anspricht** — bisher lag das nur im Worker (SerpApi) bzw. im
Versandpfad (ntfy). Verbraucht wird nur beim Benutzen des Dialogs; die
Testsuite macht keine Anfragen, der Client wird injiziert.

**Der Schlüssel** (`ANTHROPIC_API_KEY`) gehört in `.env` und ist dort noch
nicht gesetzt. Nachgemessen nach `pnpm build`: Weder das SDK noch ein
Schlüssel landen im Browser-Bundle — siehe
[findings/ki-definitionschat.md](findings/ki-definitionschat.md).

---

## 2026-12-30 — Vollprüfung und Aktualisierung der Abhängigkeiten

**Anlass:** Change `audit-dezember-2026`.

Außerhalb des Projekts hat sich nur gefüllt, was sich beim Installieren immer
füllt:

| Pfad | Was |
|---|---|
| `$env:LOCALAPPDATA\pnpm\store\v11` | neue Versionen von Next, Vite, Vitest, Zod und anderen |
| npm-Cache | `playwright-core` für die Durchläufe im Browser, `eslint-config-next` zum Nachlesen |

Der Browser dafür war das bereits installierte Chrome; heruntergeladen wurde
keiner. Kopien des Projekts, Testdatenbanken und Bildschirmfotos lagen
ausschließlich im temporären Ordner der Sitzung.

**Überholt ist der Abschnitt „native Abhängigkeit `better-sqlite3` kompiliert“
oben:** Seit Version 13 liegt für jedes System eine fertige Binärdatei bei. Es
wird nichts mehr gebaut, und Python oder ein Compiler sind nicht nötig.

---

## 2026-12-31 — Node 24.24.0, Docker 29, OpenSpec 2.5

**Anlass:** Change `audit-dezember-2026`. Node 24.24.0 schließt
[16 Sicherheitslücken](https://nodejs.org/en/blog/release/v24.24.0), und der
Testlauf im Container setzt Docker ab Version 23 voraus. **Alles von Hand im
eigenen Terminal ausgeführt**, nicht von einem Werkzeug.

| Was | vorher | jetzt |
|---|---|---|
| Node | 24.18.0 | **24.24.0** |
| Docker Engine | 20.10 | **29.10.2** |
| OpenSpec-CLI (global) | 1.6.0 | **2.5.0** |

pnpm bleibt bei 11.17.0; der Corepack-Shim wurde unter der neuen Node-Version neu
angelegt. `better-sqlite3` läuft ohne neue Installation weiter.

**In Docker liegt seither das gebaute Image** `ghcr.io/krystianschmidt/preisalarm:0.1.0`
(288 MB), dazu der Zwischenspeicher des Baus. Container, Volume und Netz des
Testlaufs sind wieder entfernt. Das Image löscht
`docker image rm ghcr.io/krystianschmidt/preisalarm:0.1.0`, den Zwischenspeicher
`docker builder prune`; der zweite Befehl trifft den aller Projekte.

**OpenSpec 2 prüft strenger.** Eine geänderte Anforderung muss jedes Szenario der
bisherigen namentlich weiterführen, sonst verweigert die CLI das Archivieren. Die
drei betroffenen Änderungen sind angepasst. Mit `--strict` gilt außerdem jeder
Anforderungstext über 500 Zeichen als Fehler; geprüft wird deshalb ohne:

```
openspec validate --all
```

---

## 2026-12-31 — Vorbereitung für den Betrieb auf dem Server

**Anlass:** Change `push-geht-live`.

| Was | Wo |
|---|---|
| leerer Ordner `preisalarm` für die Daten | auf dem Server, im Ordner für die Daten der Container |
| Paket `preisalarm` mit den Images | GitHub Container Registry |
| Zweig `deploy` | im Repository auf GitHub; nur die Pipeline schreibt dorthin |

Alles Weitere auf dem Server wird dort von Hand eingerichtet, siehe
[deploy/README.md](../deploy/README.md).

**Rückgängig machen:** den Stack in Portainer löschen, danach den Ordner. Das Paket
löscht man auf GitHub unter *Packages*, den Zweig mit
`git push origin --delete deploy`. Solange [live.yml](../.github/workflows/live.yml)
besteht, legt der nächste Push beides wieder an.

---

## Aktueller Stand des pnpm-Stores

Nachgemessen am **2026-12-30**:

```
$env:LOCALAPPDATA\pnpm\store\v11
  387.340 Dateien · 7,4 GB
```

Im Juli waren es 29.563 Dateien und 801 MB. Wie viel davon auf dieses Projekt
entfällt, sagt die Zahl nicht: Der Store gehört allen pnpm-Projekten auf diesem
Rechner, und ersetzte Versionen bleiben liegen, bis jemand aufräumt.

**pnpm 11 nutzt ein neues Store-Format.** Der alte `store\v3` (27.579 Dateien,
2.121,9 MB) wurde von pnpm 11 nicht mehr gelesen und ist entfernt — siehe den
Abschnitt zum Umstieg oben. Die 64,5 MB ganz am Anfang dieses Dokuments waren
eine Momentaufnahme, keine laufende Summe.

Der Store wird von allen pnpm-Projekten auf diesem Rechner geteilt; ihn zu
löschen zwingt jedes davon zum Neu-Installieren.

Aufräumen ohne alles wegzuwerfen:

```
pnpm store prune     # entfernt nur, was kein Projekt mehr referenziert
```

---

## Noch offen / bewusst **nicht** getan

- **Ein** globales npm-Paket: `@fission-ai/openspec` (die CLI hinter dem
  `openspec`-Befehl). Es lag ursprünglich unter Node 20 und wurde beim Umstieg
  auf Node 24 neu installiert — siehe den Abschnitt oben. Deinstallieren mit
  `npm uninstall -g @fission-ai/openspec`. Sonst wurde nichts global
  installiert.
- **Keine** Umgebungsvariablen auf System- oder Benutzerebene gesetzt. Die
  Konfiguration des Projekts liegt ausschließlich in der (gitignorierten)
  `.env` im Projektordner.
- **Keine** Registry-Einträge, Dienste, Autostart-Einträge oder Firewall-Regeln.
- **Keine** Änderung an der globalen Git-Konfiguration.
