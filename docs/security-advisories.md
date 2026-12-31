# Sicherheitshinweise zu Abhängigkeiten

`pnpm verify` bricht ab, sobald `pnpm audit` einen Befund meldet. Ein Befund
darf nur auf zwei Wegen verschwinden: **behoben**, oder **hier begründet
akzeptiert**. Stillschweigend stehenlassen gilt nicht.

Stand: 2026-12-30 — **behoben: alle, akzeptiert: keiner.** `pnpm audit` meldet
„No known vulnerabilities found".

> **Die Einstellungen sind umgezogen.** Seit pnpm 11 werden `pnpm.overrides`
> und `pnpm.auditConfig` in `package.json` **nicht mehr gelesen** — pnpm gibt
> eine Warnung aus und macht weiter. Beides steht jetzt in
> `pnpm-workspace.yaml`. Wer sie dort einträgt, wo sie früher standen, hat
> lautlos keinen Schutz mehr.

## Drizzle Studio führt SQL für jede Webseite aus (2026-12-31)

**Kein Befund von `pnpm audit`**, sondern selbst gemessen, an `drizzle-kit` 0.31.11
und einer Wegwerf-Datenbank. `drizzle-kit studio` startet auf dem eigenen Rechner
einen Server, der SQL-Befehle ausführt. Er prüft nicht, woher sie kommen, und
erlaubt mit `Access-Control-Allow-Origin: *` jeder Seite, die Antwort zu lesen.
Solange er lief, konnte also eine beliebige Webseite im Browser desselben Rechners
die Datenbank lesen und ändern.

Einstellen lässt sich das nicht. Deshalb gibt es `pnpm db:studio` nicht mehr, und
`drizzle.config.ts` nennt keine Datenbank: Ohne sie startet Studio nicht, und
`pnpm db:generate`, wofür das Paket hier noch da ist, braucht keine. Zum
Hineinsehen genügt ein Desktop-Programm wie DB Browser for SQLite.

## Dezember 2026: 41 Befunde, alle behoben

An den Paketen hatte sich seit August nichts geändert, an der Datenbank der
Schwachstellen viel. Bemerkt hat es niemand, weil die Prüfung nur auf Zuruf
lief. Jetzt läuft sie bei jedem Push auf `main` und einmal pro Woche von selbst
([verify.yml](../.github/workflows/verify.yml)).

| Paket | Befunde | Schwerste | Wie |
|---|---|---|---|
| `next` | 16 | 5 kritisch | 16.2.12 → 16.5.3 |
| `vite` | 6 | 1 kritisch | → 8.4.6 |
| `cross-spawn` | 3 | 1 kritisch | Lockfile |
| `brace-expansion`, `js-yaml`, `source-map-js`, `es-toolkit` | 6 | hoch | Lockfile |
| `sharp` | 2 | hoch | Nicht mehr installiert: Hier gibt es keine Bilder zu verkleinern |
| `zod` | 1 | hoch | 3 → 4.6.7 |
| `minimatch`, `semver` | 4 | mittel | Lockfile |
| `vitest` und `@vitest/mocker` | 3 | mittel | 4 → 5.1.2 |

**Der Befund, der dieses Projekt wirklich traf:**
[GHSA-p293-qw3h-jr36](https://github.com/advisories/GHSA-p293-qw3h-jr36) erlaubt
auf Next.js-Servern unter Windows das Ausführen fremden Codes ohne Anmeldung.
Hier läuft Next unter Windows, und `next dev` lauschte auf allen
Netzwerkschnittstellen. Die übrigen kritischen Befunde in Next setzen Funktionen
voraus, die die Anwendung nicht benutzt: `next/og`, `use cache` und die
Bildoptimierung. Deren Adresse war trotzdem eingeschaltet und ist jetzt aus.

### Was seither anders ist

- **Ein Override statt sechs.** Fünf waren überholt und hielten Pakete auf alten
  Versionen fest. Wo der Abhängige die berichtigte Version ohnehin
  erlaubt, genügt eine neue Lockfile: `pnpm audit --fix=update`. Übrig ist der
  eine Fall, den das nicht erreicht — `drizzle-kit` zieht über einen
  aufgegebenen Lader ein altes `esbuild` nach.
- **Kein Paket führt bei der Installation eigenen Code aus.** `better-sqlite3`
  bringt fertige Binärdateien mit und braucht es nicht.
- **Eine Version muss drei Tage öffentlich sein**, bevor sie installiert wird
  (`minimumReleaseAge`). Gekaperte Veröffentlichungen fallen meist binnen
  Stunden auf. Duldet eine Korrektur keinen Aufschub, wird genau diese Version
  unter `minimumReleaseAgeExclude` genannt.

## Früher behoben (Juli und August 2026)

| Paket | Schwere | Wie |
|---|---|---|
| `vitest` | kritisch | 2.1.9 → 3.2.7. Bewusst **nicht** 4.x: das zieht vite 7/8, die Node ≥20.19 verlangen — hier läuft 20.11.1. |
| `vite` | hoch + 2× mittel | direkt auf 6.4.3 gepinnt, die im Advisory genannte gepatchte Version. |
| `postcss` | hoch ×2, mittel ×1 | pnpm-Override auf ^8.5.18 (kommt transitiv über `next`). |
| `sharp` | hoch | pnpm-Override auf ^0.35.0 (transitiv über `next`). Wird ohnehin nie aufgerufen — das Projekt nutzt kein `next/image`. |
| `esbuild` | mittel | pnpm-Override auf ^0.25.0 (transitiv über `drizzle-kit`). |

### GHSA-mh99-v99m-4gvg — `brace-expansion`, DoS durch unbegrenzte Expansion

**War der einzige akzeptierte Befund. Ist jetzt behoben.**

**Schwere:** hoch. **Betroffen:** `brace-expansion` ≤ 5.0.7, hier über
`minimatch` → `eslint` und rund 47 weitere Pfade.

**Warum er lange offen blieb:** Der Override auf 5.0.8 wurde ausprobiert, nicht
theoretisch verworfen — ESLint lief damit, **aber der Coverage-Provider stürzte
ab**: `(0, brace_expansion_1.default) is not a function`, über `glob` →
`test-exclude`. Ein Override, der die Abdeckungsmessung unmöglich macht, kauft
weniger, als er kostet.

**Warum er jetzt zu ist:** Mit **vitest 4** besteht das Problem nicht mehr.
Beim Umstieg auf Node 24 wurde der Override erneut versucht und diesmal beides
geprüft: `pnpm audit` meldet „No known vulnerabilities found", und
`pnpm coverage` läuft durch. Der Eintrag steht als
`overrides.brace-expansion: ^5.0.8` in `pnpm-workspace.yaml`; die Ausnahme
unter `auditConfig.ignoreGhsas` ist entfallen.

Das ist der Grund, aus dem ein akzeptierter Befund hier dokumentiert wird statt
stillschweigend zu bleiben: Er wurde beim nächsten passenden Anlass wieder
angefasst.

### GHSA-rgw5-rvv9-x895 — `brace-expansion`, erneut (2026-08-04)

**Schwere:** hoch. **Betroffen:** `brace-expansion` ≥ 4.0.0 und < 5.0.9, wieder
über `minimatch` → `eslint`, 54 Pfade. Gepatcht ab 5.0.9.

Aufgefallen, weil `pnpm verify` fehlschlug — bei Arbeiten, die mit
Abhängigkeiten nichts zu tun hatten. Genau dafür ist der Audit-Schritt in dem
Befehl.

**Die Lehre steckt im Bereichsoperator.** Der Override stand bereits auf
`^5.0.8`, und `^5.0.8` erlaubt 5.0.9 — behoben war damit trotzdem nichts, weil
die Lockfile 5.0.8 festhielt. Ein Caret-Override wandert nicht von selbst mit.
Er ist eine Festlegung, keine Nachführung, und ein neuer Befund *innerhalb* des
bestehenden Bereichs verlangt eine Bearbeitung der Datei, nicht bloß ein
`pnpm install`.

Behoben durch `overrides.brace-expansion: ^5.0.9`. `pnpm audit` meldet wieder
„No known vulnerabilities found", `pnpm verify` läuft durch.
