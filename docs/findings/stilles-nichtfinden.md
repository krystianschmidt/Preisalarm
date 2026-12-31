# Stilles Nichtfinden — was geprüft ist und was nicht

**Stand: 2026-08-04**, überarbeitet 2026-12-30. Durchlauf gegen die
Seed-Datenbank mit `pnpm dev`.

Ein Produkt, dessen Spezifikation nichts trifft, schwieg vollständig: die Suche
gelingt, Angebote kommen zurück, der Filter lehnt jedes ab. Kein Fehler, kein
Preispunkt, kein Review-Fall — der Lauf meldet ein sauberes Ergebnis, und jeder
Screen zeigt „noch nicht gemessen", genau wie bei einem Produkt, das vor fünf
Minuten angelegt wurde.

## [verifiziert] Die Zustände lesen sich unterschiedlich

Am 2026-08-04 im ausgelieferten HTML nachgesehen, nicht nur im View-Modell.
Der Seed erzeugt für jeden Zustand ein Produkt:

| Zustand | Produkt im Seed | Detailscreen | Listenzelle |
|---|---|---|---|
| `all-rejected` | Espressomaschine mit Siebträger | Panel mit Regel-Aufschlüsselung | „nichts in 3 Läufen" |
| `no-offers` | Winterreifen 225/45 R18 Runflat | Panel ohne Aufschlüsselung | „nichts in 3 Läufen" |
| `awaiting-review` | Laufschuhe Herren Größe 44 | Panel mit Anzahl offener Fragen | „wartet auf Prüfung" |
| `never-searched` | LEGO Technic 42158 | **kein** Panel | „noch nicht gesucht" |
| `all-disregarded` | Dyson V15 | Panel mit dem Weg zurück | „Messung verworfen" |
| Preis vorhanden | Winterreifen 205/55 R16 | kein Panel, keine Abwesenheitsaussage | Zeitstempel |

Die Aufschlüsselung beim Espresso: „Marke nicht in der Liste 12×", „nicht als
neu ausgewiesen 6×", „Preis unplausibel niedrig 3×" — Summe 21, gleich der
Zahl der abgelehnten Angebote darüber. Das ist der Punkt der Tabelle: „nichts
passte" sagt, dass ein Produkt nicht arbeitet, die Aufschlüsselung sagt, was
man ändern könnte.

## [verifiziert] Keine Ursachenbehauptung

Im ausgelieferten HTML nach „zu eng", „falsch konfiguriert", „Fehler in der
Spezifikation" und „korrigieren Sie" gegriffen — nichts davon steht dort. Der
`no-offers`-Text nennt ausdrücklich beide Möglichkeiten nebeneinander („kann an
den Suchbegriffen liegen oder daran, dass gerade niemand das Produkt
anbietet"), weil die Aufzeichnungen zwischen ihnen nicht entscheiden.

Jede Zahl trägt ihre Basis: „Aus 3 aufgezeichneten Läufen seit 01.08.2026. Über
frühere Läufe liegt nichts vor, und über den aktuellen Zustand sagt das
nichts." Der Nenner ist die Zahl der Läufe **mit Eintrag für dieses Produkt**,
nicht die Zahl der Läufe.

## [verifiziert] Zwei Widersprüche, die erst der Durchlauf zeigte

- **Die ersten beiden Seed-Produkte waren die falschen.** Kaffeemühle und
  LED-Lampen haben Preisverlauf, und ein Produkt mit Preis hat keine
  Abwesenheit zu erklären — `decideAbsence` gibt dafür `null` zurück. Die
  Zustände wären damit unerreichbar geblieben, während der Seed behauptet
  hätte, sie abzudecken. Erst der Blick in die Datenbank („0P 3L") zeigte es.
- **„Noch nicht gesucht" neben zwei offenen Rückfragen.** Die Laufschuhe haben
  keine Laufeinträge (ihre Fragen sind älter als die Tabelle), aber zwei offene
  Reviews. Eine offene Frage kann nur existieren, weil ein Lauf das Angebot
  gesehen hat — sie steht jetzt vor der Prüfung der Aufzeichnungen, auf beiden
  Screens. `awaiting-review` trägt als einziger Zweig bewusst keine Basis: sein
  Beleg sind die Fragen selbst.

## [verifiziert] Der Lesefehler bleibt ein Lesefehler

Ein Test lässt `run_product_outcomes` fallen und besteht darauf, dass
`loadProductSummaries` wirft, statt Produkte mit `runRecord: null` zu liefern.
Genau das ist der Unterschied zwischen einem gemeldeten Fehler und einem
Fehler, der als Tatsache über das Produkt gerendert wird. Beide Screens fangen
weiter oben ab und zeigen dann gar keine Abwesenheitsaussage.

## [verifiziert] Die Verteilung der Ablehnungsgründe

Bis zum 2026-12-31 war sie nur angenommen, denn die Angebote in
`fixtures/offers/` sind von Hand geschrieben. An 120 echten zeigt sich
([Zahlen](serpapi-response.md#was-die-regeln-daraus-machen)):

- **Der Preis entscheidet fast nie.** Ein einziges Angebot fiel seinetwegen
  heraus. Vermutet war, dass Zubehör diesen Grund nach vorn bringt. Die Grenzen
  selbst (`MIN_PLAUSIBLE_FACTOR` 0,15 / `MAX_PLAUSIBLE_FACTOR` 5) sind weiter
  geraten.
- **Steht die Marke in der Suchanfrage, überwiegt „nicht neu“**, mit 15 von 40.
  Fehlt sie, ist es fast immer die falsche Marke, mit 37 von 40.
- **Die vorderen Regeln verdecken die hinteren.** Der Filter verkettet die
  Prüfungen mit `??` ([filter.ts:243](../../src/lib/match/filter.ts#L243)), ein
  Angebot wird also beim **ersten** Widerspruch abgelehnt, und die Reihenfolge
  ist fest: `required-tokens` → `required-attributes` → `brand` → `condition` →
  `monthly-rate` → `currency`, Preis zuletzt. Ein Angebot, das an drei Regeln
  scheitert, zählt nur auf die vorderste.

  Die Aufschlüsselung ist damit „was zuerst auffiel", nicht „was alles nicht
  passte". Das ist die richtige Zählung — alles zu prüfen hieße, jede Regel auf
  jedes Angebot anzuwenden, ohne dass die Entscheidung sich ändert — aber sie
  hat eine Folge, die auf dem Screen nirgends steht: eine Regel zu lockern kann
  die Zahlen dahinter *steigen* lassen, weil dieselben Angebote dann erst an
  der nächsten scheitern. Wer nach dem Bearbeiten weniger erwartet, sieht
  womöglich mehr.

## [verifiziert] Ein Worker-Lauf schreibt die Einträge

Am 2026-12-30 mit `worker:once` gegen eine lokale Suche, die auf jede Anfrage
dieselben zwei Angebote liefert: acht Produkte, acht Einträge in
`run_product_outcomes`, die Gründe daneben in `run_product_rejections`. Das
pausierte Produkt hat keinen Eintrag, wie es soll.

```
Winterreifen 205/55 R16   3 Suchen   6 gesehen   3 abgelehnt   1 Preis
Espressomaschine          2 Suchen   4 gesehen   4 abgelehnt   0 Preise
```

Beim Winterreifen fehlen zwei Angebote in der Rechnung: Es ist dasselbe, das
alle drei Suchanfragen liefern, und es wird einmal gemessen.
