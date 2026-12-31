# Testabdeckung — dünne Stellen

**Stand: 2026-12-31**, ermittelt mit `pnpm coverage`, 1370 Tests in 61 Dateien.
Gesamt: **97,4 % Statements, 92,9 % Branches, 98,5 % Funktionen, 97,9 % Zeilen.**

Diese Datei ist die **einzige** Stelle, an der eine gemessene Abdeckungszahl
steht. CLAUDE.md verweist hierher und nennt keine. Es standen einmal zwei Zahlen
im Repository, die einander widersprachen, und keine stimmte. Einer nackten Zahl
sieht man ihr Alter nicht an, deshalb stehen Datum und Befehl darüber.

**Bewusst ohne Zielwert.** Eine Prozentzahl als Schwelle führt dazu, dass Tests
für die einfachen ungedeckten Zeilen geschrieben werden statt für die riskanten.
Diese Datei ist Information, kein Tor.

## Was die Zahl nicht sagt

Vor dem [Audit vom 2026-12-30](audit-2026-12-30.md) lag sie bei 96 %, und
trotzdem war der „beste Preis“ falsch: Es war der zuletzt geschriebene. Jede
Zeile dieser Berechnung lief in Tests, nur immer mit einem einzigen Preis je
Lauf. Gefehlt hat keine Zeile, sondern der Fall, der im Betrieb täglich
vorkommt.

Eine niedrige Zahl zeigt also, wo nichts geprüft ist. Eine hohe zeigt nicht, dass
das Richtige geprüft ist.

## Was nicht gemessen wird, und warum

Ein Modul darf hier nur stehen, wenn etwas **anderes** seine Korrektheit
sicherstellt, und das andere wird genannt. Etwas auszuschließen, weil die Zahl
unbequem ist, wäre das Gegenteil des Zwecks.

| Ausgeschlossen | Wodurch stattdessen abgesichert |
|---|---|
| `src/components/**` | `pnpm build` (Grenze zwischen Server und Browser) und der Durchlauf im Browser gegen die Seed-Datenbank. Der Seed erzeugt dafür auch die seltenen Zustände, siehe [seed-schwere-zustaende.md](seed-schwere-zustaende.md). |
| `src/worker/index.ts` | Verdrahtung des Zeitplans, geprüft durch Ausführen. Alles Entscheidbare liegt in `runtime.ts` und wird dort getestet; der Rest bräuchte eine nachgestellte Uhr und prüfte vor allem die. |
| `src/db/schema.ts` | Tabellendeklarationen, die jeder Datenbanktest ausführt. Ein Prozentwert über `sqliteTable(...)` sagt nichts darüber, ob das Schema stimmt. |

`app/` gehört nicht zur Messung. Was dort entscheidet, sind die Server Actions;
sie werden in `tests/app/` geprüft, ebenso die Seiten nach einem gescheiterten
Datenbankzugriff.

## Namentlich: wo es dünn ist

| Modul | Stmts | Branch | Funcs | Was fehlt und ob es zählt |
|---|---|---|---|---|
| `src/db/migrate.ts` | **61,5 %** | 60 % | 100 % | Der Direktaufruf, mit dem der Container migriert. Der Bau des Images startet ihn einmal zur Probe. |
| `src/db/index.ts` | 72,2 % | 77,8 % | **40 %** | Die gemeinsame Verbindung der App. Tests öffnen ihre eigene, temporäre Datei. |
| `src/db/seed.ts` | 88,7 % | 90 % | 88,9 % | Der Direktaufruf. Dass eigene Produkte nicht ungefragt gelöscht werden, ist getestet. |
| `src/lib/llm/client.ts` | 90,9 % | 73,7 % | 100 % | Zwei Fehlertexte: Zeitüberschreitung, und ein Fehler, der nicht vom SDK stammt. Das Schwärzen des Schlüssels ist getestet. |
| `src/lib/http.ts` | 90 % | 66,7 % | 100 % | Netzwerkfehler, die keine verwertbare Ursache nennen. Dann bleibt die Meldung allgemein. |
| `src/lib/view/disregard.ts` | 80 % | 50 % | 100 % | Ein gespeicherter Grund, den dieser Stand nicht kennt. Er erscheint als „Anderer Grund“. |
| `src/lib/review/candidate.ts` | 100 % | **50 %** | 100 % | Ein gespeichertes Angebot, das zwar JSON ist, aber die falsche Form hat. Vollständig in Statements, halb in Branches: das Beispiel dafür, warum die erste Spalte allein irreführt. |

In `src/db/mutations.ts` fehlen vor allem die Zweige, die einen Fehler der
Datenbank in eine Meldung übersetzen.

## Was sich geändert hat

**2026-12-31.** Das Urteil über 120 echte Angebote ist jetzt ein Test
([real-offers.test.ts](../../tests/match/real-offers.test.ts)). Er fand Fehler in
Zeilen, die längst als geprüft galten, und die Zahl oben bewegte sich dabei kaum.

**2026-12-30.** `src/db/seed.ts` wird mitgemessen, seit es entscheidet, ob eigene
Produkte gelöscht werden dürfen. Zwei Tests lassen die Datenbank mitten im Lauf
ein Produkt ablehnen: Die übrigen Produkte laufen weiter, und schon Gemessenes
bleibt. Diese Regel stand als tragend in CLAUDE.md und war nur für gescheiterte
Suchen geprüft. Funktionen, die nur noch von Tests benutzt wurden, sind entfernt.

**2026-08-01.** `src/lib/onboarding-state.ts` stand bei 0 %: Geprüft war die
Entscheidung, nicht was tatsächlich im Cookie steht. Beim Abgleich von
`src/lib/view/detail.ts` mit dem Seed fiel auf, dass die Leseansicht optionale
Merkmale wegließ. `src/lib/view/load.ts` kam dazu, zusammen mit Tests, die vier
Seiten nach einem Datenbankfehler zu HTML rendern.

**2026-07-30.** `src/lib/view/definition.ts`, `src/lib/ui/status.ts` und
`src/lib/llm/client.ts` standen bei 0 %. Bei `src/lib/view/dashboard.ts` zeigte
der letzte ungedeckte Zweig einen Fehler in der Beschriftung: „Differenz zu allen
Zielen“ für eine Summe aus einem von vier Produkten. `src/worker/index.ts` und
`src/db/schema.ts` wurden ausgeschlossen.
