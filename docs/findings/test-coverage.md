# Testabdeckung — dünne Stellen

Stand: 2026-07-28, ermittelt mit `pnpm coverage`.

**Bewusst ohne Zielwert.** Eine Prozentzahl als Schwelle führt dazu, dass Tests
für die einfachen ungedeckten Zeilen geschrieben werden statt für die
riskanten. Diese Datei ist Information, kein Tor.

Gesamt: **94,41 % Statements, 90,12 % Branches**. Nicht gemessen werden
`src/components/**` (gerendert, nicht unit-getestet — abgedeckt durch
`pnpm build` und den Lauf gegen die Seed-Datenbank) und `src/db/seed.ts`
(Entwicklungsdaten, werden erzeugt, nicht behauptet).

## Namentlich: wo es dünn ist

| Modul | Stmts | Funcs | Was fehlt und warum es zählt |
|---|---|---|---|
| `src/lib/ui/status.ts` | **0 %** | 100 % | Reine Token-Tabelle, nur von Komponenten benutzt — und die sind ausgeschlossen. Kein Test importiert sie. Ein falsches Label oder Farbpaar fiele nur am Bildschirm auf. |
| `src/db/index.ts` | 75,7 % | **40 %** | `closeDb` und der Pfad über die zwischengespeicherte Verbindung laufen nie im Test. Tests nutzen `openDatabase` direkt gegen temporäre Dateien. |
| `src/db/migrate.ts` | 78,3 % | 100 % | Der Direktaufruf-Zweig (`tsx src/db/migrate.ts`) ist ungetestet. |
| `src/lib/view/dashboard.ts` | 81,1 % | **50 %** | Teile der Aufmerksamkeitsliste — insbesondere die Zweige für gestiegene Preise und `awaitingClarification` — werden von keinem Test erreicht. |
| `src/lib/price/format.ts` | 92,8 % | 100 % | Der Nicht-EUR-Zweig in `formatAmount`. Heute unerreichbar: alles ist EUR. |

## Was das bedeutet

Die beiden, die mich stören, sind **`dashboard.ts` mit 50 % Funktionsabdeckung**
und **`status.ts` mit 0 %**. Das Dashboard entscheidet, was der Nutzer als
„Aufmerksamkeit nötig" sieht — ein stiller Fehler dort heißt, dass ein Produkt
nie auffällt. Diese Zweige gehören getestet.

Der Rest ist erklärbar: Einstiegspunkte für Skripte, Aufräumfunktionen und ein
Währungszweig ohne zweite Währung.

## Nicht behoben in diesem Change

Bewusst nur gemessen und benannt, nicht nachgetestet. Der Change hatte den
Auftrag zu prüfen, nicht Lücken zu füllen — sonst wäre er ufer­los geworden.
Die Dashboard-Zweige sind der erste Kandidat für den nächsten.
