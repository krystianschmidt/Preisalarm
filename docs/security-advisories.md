# Sicherheitshinweise zu Abhängigkeiten

`pnpm verify` bricht ab, sobald `pnpm audit` einen Befund meldet. Ein Befund
darf nur auf zwei Wegen verschwinden: **behoben**, oder **hier begründet
akzeptiert**. Stillschweigend stehenlassen gilt nicht.

Stand: 2026-07-28 — behoben: 10 von 11.

## Behoben

| Paket | Schwere | Wie |
|---|---|---|
| `vitest` | kritisch | 2.1.9 → 3.2.7. Bewusst **nicht** 4.x: das zieht vite 7/8, die Node ≥20.19 verlangen — hier läuft 20.11.1. |
| `vite` | hoch + 2× mittel | direkt auf 6.4.3 gepinnt, die im Advisory genannte gepatchte Version. |
| `postcss` | hoch ×2, mittel ×1 | pnpm-Override auf ^8.5.18 (kommt transitiv über `next`). |
| `sharp` | hoch | pnpm-Override auf ^0.35.0 (transitiv über `next`). Wird ohnehin nie aufgerufen — das Projekt nutzt kein `next/image`. |
| `esbuild` | mittel | pnpm-Override auf ^0.25.0 (transitiv über `drizzle-kit`). |

## Akzeptiert

### GHSA-mh99-v99m-4gvg — `brace-expansion`, DoS durch unbegrenzte Expansion

**Schwere:** hoch
**Betroffen:** `brace-expansion` ≤ 5.0.7, hier über `minimatch` → `eslint`,
`glob`, `test-exclude` und rund 89 weitere Pfade.

**Warum nicht behoben:** Es gibt **keine gepatchte 1.x-Version**. Die einzige
korrigierte Fassung ist 5.0.8, und die ist ESM-first, während `minimatch@3`
und `minimatch@9` CommonJS erwarten.

Der Override wurde ausprobiert, nicht theoretisch verworfen: ESLint lief damit
weiter, **aber der Coverage-Provider stürzte ab** —
`(0, brace_expansion_1.default) is not a function` in `minimatch@9`, über
`glob` → `test-exclude`. Ein Override, der die Testabdeckung unmöglich macht,
kauft weniger, als er kostet.

**Tatsächliche Angriffsfläche hier:** Der Fehler ist ein ReDoS beim Expandieren
von Glob-Mustern. Die einzigen Muster, die dieses Projekt an minimatch gibt,
stehen in `eslint.config.mjs` und `vitest.config.ts` — von uns geschrieben, nicht
von außen. Es gibt keinen Pfad, auf dem fremde Eingaben dort ankommen. Alle
betroffenen Pakete sind reine Entwicklungswerkzeuge und laufen nie im Betrieb.

**Hinweis zur Zählung:** `pnpm audit` meldet „2 high (1 ignored)". Das sind
**nicht zwei Lücken**, sondern dieselbe (interne ID 1124334) über zwei Pfade:
`@eslint/eslintrc → minimatch` und `@vitest/coverage-v8 → test-exclude → glob →
minimatch`. Nachgeprüft über `pnpm audit --json`; der Exit-Code ist 0.

**Wann neu bewerten:** sobald `minimatch` auf eine `brace-expansion`-Fassung
ohne den Fehler wechselt, oder ein 1.x-Backport erscheint. Dann den Eintrag aus
`pnpm.auditConfig.ignoreGhsas` in `package.json` entfernen und `pnpm verify`
laufen lassen.
