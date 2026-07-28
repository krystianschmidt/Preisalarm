# Änderungen außerhalb des Projektordners

Dieses Dokument protokolliert **jede** Änderung, die außerhalb von
`c:\Users\kryst\CodeProjects\Preisalarm` am System vorgenommen wurde — damit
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
| `C:\Users\kryst\AppData\Roaming\nvm\v20.11.1\pnpm` | Corepack-Shim (Shell) | 314 B |
| `C:\Users\kryst\AppData\Roaming\nvm\v20.11.1\pnpm.CMD` | Corepack-Shim (cmd) | 210 B |
| `C:\Users\kryst\AppData\Roaming\nvm\v20.11.1\pnpm.ps1` | Corepack-Shim (PowerShell) | 849 B |
| `C:\Users\kryst\AppData\Local\node\corepack\pnpm\11.17.0\` | heruntergeladenes pnpm (**nicht nutzbar**, s. o.) | — |
| `C:\Users\kryst\AppData\Local\node\corepack\pnpm\9.15.9\` | aktiv genutztes pnpm | — |
| `C:\Users\kryst\AppData\Local\pnpm\store\v3\` | globaler pnpm-Paket-Store | damals 64,5 MB / 1.511 Dateien — **aktueller Stand unten** |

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
Remove-Item -Recurse "C:\Users\kryst\AppData\Local\node\corepack\pnpm"
Remove-Item -Recurse "C:\Users\kryst\AppData\Local\pnpm\store"   # gibt ~2,1 GB frei (Stand unten)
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
| `C:\Users\kryst\AppData\Local\pnpm\store\v3\` | wächst um die neuen Pakete (Drizzle, better-sqlite3, drizzle-kit) |
| `C:\Users\kryst\AppData\Local\node-gyp\` | Node-Header-Dateien für den Build (von node-gyp angelegt) |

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
`Remove-Item -Recurse "C:\Users\kryst\AppData\Local\node-gyp"` gelöscht werden.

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
(`C:\Users\kryst\AppData\Roaming\nextjs-nodejs\`) — also **außerhalb** des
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
| `C:\Users\kryst\AppData\Local\pnpm\store\v3\` | wächst deutlich (Next, React, Recharts, Tailwind — ca. 300 Pakete) |
| `C:\Users\kryst\AppData\Roaming\nextjs-nodejs\` | Next-Konfiguration inkl. Telemetrie-Opt-out |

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
`C:\Users\kryst\` legt — dort liegt eine `package-lock.json`, die **nicht zu
diesem Projekt gehört**. Ohne Gegenmaßnahme hätte Next beim Build Dateien weit
außerhalb des Projekts eingelesen. Behoben über `outputFileTracingRoot` in
`next.config.ts`.

Die Datei `C:\Users\kryst\package-lock.json` selbst wurde **nicht angefasst** —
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

## Aktueller Stand des pnpm-Stores

Nachgemessen am **2026-07-28**:

```
C:\Users\kryst\AppData\Local\pnpm\store\v3
  27.579 Dateien · 2.121,9 MB
```

(Nachgemessen nach dem node-cron-Change: 17 Dateien und 0,3 MB mehr als bei der
Messung davor — die Größenordnung stammt weiterhin aus den früheren
Installationen, nicht aus diesem Paket.)

Die 64,5 MB weiter oben waren eine **Momentaufnahme vom Anfang**, keine
laufende Summe. Der Store wird von allen pnpm-Projekten auf diesem Rechner
geteilt; ihn zu löschen zwingt jedes davon zum Neu-Installieren.

Aufräumen ohne alles wegzuwerfen:

```
pnpm store prune     # entfernt nur, was kein Projekt mehr referenziert
```

---

## Noch offen / bewusst **nicht** getan

- **Kein** globales npm-Paket installiert (`npm i -g …` wurde nie ausgeführt).
- **Keine** Umgebungsvariablen auf System- oder Benutzerebene gesetzt. Die
  Konfiguration des Projekts liegt ausschließlich in der (gitignorierten)
  `.env` im Projektordner.
- **Keine** Registry-Einträge, Dienste, Autostart-Einträge oder Firewall-Regeln.
- **Keine** Änderung an der globalen Git-Konfiguration.
