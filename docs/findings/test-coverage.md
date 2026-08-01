# Testabdeckung — dünne Stellen

**Stand: 2026-08-01**, ermittelt mit `pnpm coverage`.
Gesamt: **96,13 % Statements, 88,92 % Branches, 96,47 % Funktionen.**

Diese Datei ist die **einzige** Stelle, an der eine gemessene Abdeckungszahl
steht. CLAUDE.md verweist hierher und nennt keine Zahl. Der Grund ist die
Vorgeschichte: Es standen zwei Zahlen im Repo, 88 % und 94,41 %, sie
widersprachen einander um sechs Punkte und beide der Realität (85,77 %). Eine
nackte Zahl trägt keinen Hinweis auf ihr eigenes Alter — deshalb stehen Datum
und Befehl jetzt darüber.

**Bewusst ohne Zielwert.** Eine Prozentzahl als Schwelle führt dazu, dass Tests
für die einfachen ungedeckten Zeilen geschrieben werden statt für die
riskanten. Diese Datei ist Information, kein Tor.

## Was nicht gemessen wird, und warum

Ein Modul darf hier nur stehen, wenn etwas **anderes** seine Korrektheit
sicherstellt — und das andere wird genannt. Ausschließen, weil die Zahl
unbequem ist, wäre das Gegenteil des Zwecks: eine Gesamtzahl, die von Code
gezogen wird, den niemand unit-testen will, kann eine Lücke nicht von einer
Entscheidung unterscheiden.

| Ausgeschlossen | Wodurch stattdessen abgesichert |
|---|---|
| `src/components/**` | `pnpm build` (Server/Client-Grenze) und der Durchlauf per Hand gegen die Seed-Datenbank. **Seit 2026-07-31 trägt diese Begründung:** der Seed erzeugt jetzt auch ein Ziel pro Stück, ein Produkt ohne Ziel, ein aktives Produkt ohne Benachrichtigung, einen Alarm mit vollständiger Vergleichsrechnung und einen abgebrochenen Lauf. Vorher konnte der Durchlauf diese Zweige nicht erreichen — und der erste, der es konnte, fand sofort einen Defekt (siehe [preisziel-ohne-einheit.md](preisziel-ohne-einheit.md)) |
| `src/db/seed.ts` | Entwicklungsdaten — werden erzeugt, nicht behauptet |
| `src/worker/index.ts` | Cron-Verdrahtung, geprüft durch Ausführen. Alles Entscheidbare liegt in `runtime.ts`, genau damit es dort testbar ist; der Rest bräuchte Fake-Timer, die überwiegend den Fake prüfen |
| `src/db/schema.ts` | Tabellendeklarationen, die jeder Datenbanktest zur Laufzeit ausführt. Ein Prozentwert über `sqliteTable(...)`-Aufrufe sagt nichts darüber, ob das Schema stimmt |

Die letzten beiden kamen am 2026-07-30 dazu. Sie zogen die Gesamtzahl um rund
sechs Punkte, ohne dass ihr Wert irgendetwas über die Tests aussagte: von
85,77 % auf 91,87 %, allein durch das Weglassen von Code, den niemand
unit-testen will.

## Namentlich: wo es dünn ist

| Modul | Stmts | Branch | Funcs | Was fehlt und ob es zählt |
|---|---|---|---|---|
| `src/db/migrate.ts` | **63,6 %** | 75 % | 100 % | Der Direktaufruf-Zweig (`tsx src/db/migrate.ts`). Läuft bei jedem `pnpm db:migrate` von Hand; ein Test dafür würde den Prozessstart nachbauen. |
| `src/db/index.ts` | 72,2 % | 77,8 % | **40 %** | `closeDb` und der Pfad über die zwischengespeicherte Verbindung. Tests nutzen `openDatabase` direkt gegen temporäre Dateien, also läuft der Singleton-Zweig nie. |
| `src/lib/llm/client.ts` | 75 % | 81,8 % | 80 % | Zeilen 61–65: der `catch`-Zweig um `messages.create`, der einen SDK-Fehler redigiert. Bewusst gelassen — ihn zu erreichen hieße, einen Konstruktor zu mocken, um drei Zeilen Klempnerei zu berühren. `redactKey`, der Teil, der wirklich falsch sein könnte, ist getestet. |
| `src/lib/spec-guard.ts` | 89,5 % | **60 %** | 100 % | Zeilen 87 und 115: der Nullanfragen-Zweig (den Zod ohnehin abfängt) und ein Fehlerpfad. Die Branch-Zahl ist hier der Hinweis, nicht die Statement-Zahl. |
| `src/lib/review/candidate.ts` | 100 % | **50 %** | 100 % | Zeile 43. Vollständig in Statements, halb in Branches — das Beispiel dafür, warum die Statement-Spalte allein irreführt. |

## Was sich am 2026-07-30 geändert hat

Drei Module standen bei 0 %:

- **`src/lib/view/definition.ts` — 0 % → 100 %.** Das View-Modell hinter der
  Produktanlage, also dem einzigen Pfad, der Geld ausgibt, und dem Ersten, was
  benutzt wird, sobald ein `ANTHROPIC_API_KEY` da ist. Getestet wurde, was der
  Nutzer sieht, bevor er zustimmt: dass „offen" sich nicht wie „leer" liest,
  dass ein Preisziel nie ohne seine Einheit erscheint (bei vier Reifen ein
  Faktor vier), und dass ein Produkt ohne Ziel als „wird verfolgt, meldet aber
  nicht" dasteht statt als fehlender Wert.
- **`src/lib/ui/status.ts` — 0 % → 100 %.** Die Fälle werden aus der Tabelle
  abgeleitet, nicht noch einmal aufgeschrieben: eine zweite Liste von Hand
  hätte bestanden, während ein neu hinzugefügtes Token ungeprüft bliebe — genau
  so kam dieses Modul auf 0 % und blieb zwei Tage dort. Der Test, der zählt:
  ein pausiertes Produkt darf sich nicht wie ein aktives lesen, denn Pausieren
  ist die einzige vollständige Bremse des Systems.
- **`src/lib/llm/client.ts` — 0 % → 75 %.** Schwerpunkt `redactKey`: ein
  Fehlschlag dort trägt einen Schlüssel in eine gespeicherte, gerenderte
  Fehlermeldung und von dort in einen Screenshot.

Kein Test ist dabei gegen das bestehende Verhalten gefallen, und es wurde kein
Produktionscode geändert.

## Nachtrag am selben Tag: `dashboard.ts`

**71,4 % → 100 %** (Branches 75 % → 94,1 %). Der Kandidat, der oben zweimal
benannt war, ist erledigt — aber nicht, weil die Zahl niedrig war.

Ungedeckt waren „Preis gestiegen", „Angebote noch nicht eindeutig zuzuordnen"
und der Übersprung-Zweig beim Ersparnis-Potenzial. Die ersten beiden sind der
Mechanismus, durch den ein Produkt überhaupt auffällt; ihr Fehlermodus ist
Schweigen. Sie bestanden auf Anhieb — die Zweige funktionierten, sie liefen nur
in keinem Test.

Der dritte förderte etwas zutage: die Summe überspringt korrekt jedes Produkt,
das sie nicht vergleichen kann, während die Bildunterschrift „Differenz zu
**allen** Zielen" behauptete. Beim Seed lief das auf „Differenz zu allen
Zielen" für eine Zahl aus **einem von vier** Produkten hinaus. Die Arithmetik
blieb unangetastet; geändert wurde das Etikett.

**Nicht „fixen":** die Ausschlüsse sind einzeln richtig. Ein Produkt ohne Ziel
hat keinen Abstand zu einem Ziel, und ein Produkt ohne vergleichbaren Preis hat
nichts zu subtrahieren. Wer sie später in die Summe holt, macht die Zahl
falsch, nicht vollständiger.

`loadDashboard` ist jetzt ebenfalls getestet — die Prüfung war mit den
vorhandenen Helfern zwei Zeilen und deckt das Einzige ab, was `buildDashboard`
nicht kann: dass die Zahl offener Reviews wirklich abgefragt wird statt
übergeben.

## Was sich am 2026-08-01 geändert hat

`src/lib/onboarding-state.ts` stand nach dem Onboarding-Change bei **0 %**. Das
war keine harmlose Token-Tabelle, sondern der reale Next.js-Adapter für die
Entscheidung, ob eine leere Installation erneut in die Einrichtung geführt
wird. Die vorhandenen Tests prüften die reine Entscheidung und die
Produktschreibgrenze, aber nicht, was tatsächlich im Cookie gelesen und
geschrieben wird.

Der Adapter steht jetzt bei **100 % Statements, Branches, Funktionen und
Zeilen**. Die Tests importieren das server-only Produktionsmodul selbst und
prüfen:

- fehlender, leerer, fremder und fehlerhafter Wert zählen nicht als Abschluss;
- nur `preisalarm_onboarding=done` zählt;
- der Schreibpfad setzt HTTP-only, SameSite-Lax, `/` und die zehnjährige
  Lebensdauer zusammen;
- die Skip-Action wartet auf die Persistierung, bevor sie zum Dashboard
  weiterleitet.

Die Messung umfasst nun 738 Tests in 39 Dateien. Produktionscode und
Coverage-Ausschlüsse wurden dafür nicht verändert.

## Nachtrag am 2026-08-01: `detail.ts`

`src/lib/view/detail.ts` stand bei **85,7 % Statements, 77,8 % Branches und
75 % Funktionen**. Der ungedeckte Teil war nicht nur Chart-Klempnerei: genau
dort baute die Detailseite die lesbare Spezifikation aus dem gespeicherten JSON
und den beantworteten Reviews.

Der Abgleich mit dem Seed fand einen Produktdefekt, bevor ein Test geschrieben
wurde. Die Winterreifen-Spezifikation speichert Last- und
Geschwindigkeitsindex als optionale Merkmale; die normale Leseansicht ließ
beide weg und zeigte sie erst im Editor. Sie stehen jetzt in einer eigenen
Gruppe mit „Beschreibend, nicht geprüft“ — sichtbar, ohne eine Filterwirkung zu
behaupten.

Zwei Datenbanktests prüfen zusätzlich Suchanfragen, `mustInclude`, wirksame
Markenpflicht und dass nur ein tatsächlich in `review_items.learned_token`
gespeicherter Wert als aus Reviews gelernt erscheint. `detail.ts` steht danach
bei **98,76 % Statements, 85,86 % Branches und 95,23 % Funktionen** und gehört
nicht mehr in die Liste dünner Module. Die Messung umfasst 740 Tests in 39
Dateien.

## Nachtrag am 2026-08-01: Ladefehler gegen Leerzustände

`src/lib/view/load.ts` steht bei **100 % Statements, Branches, Funktionen und
Zeilen**. Entscheidend ist nicht die Größe des Helfers, sondern seine Form:
Der Fehlerzweig kann keine Ersatzdaten tragen, aus denen eine Seite „0“ oder
„leer“ ableitet.

Neun zusätzliche Server-Render-Tests prüfen die vier betroffenen Seiten in
beiden Varianten. Nach einem erfolgreichen leeren Read bleiben die echten
Leerzustände sichtbar; nach einem geworfenen Datenbankfehler bleiben Header und
Inline-Fehler sichtbar, während die ehemaligen Falschbehauptungen fehlen. Die
`app/`-Seiten sind nicht Teil der Coverage-Messung, werden hier aber als
Produktionsmodule selbst importiert und zu HTML gerendert — kein zweites
nachgebautes Zustandsmodell.

Die Messung umfasst nun **752 Tests in 41 Dateien**. Gesamt: 1143/1189
Statements, 851/957 Branches und 246/255 Funktionen.
