# Spezifikation bearbeiten: was dabei verworfen wird

Stand 2026-07-30, überarbeitet 2026-12-31. Die Spezifikation ist über die
Preisschwelle hinaus bearbeitbar. Der Anlass war eine Sackgasse: die Review-Warteschlange stellte
bei `not-discriminating` eine Frage, deren einzige Aktion auf die Detailseite
führte — wo Preisziel und Alarm-Schalter das Einzige waren, was sich ändern
ließ. Der Eintrag blieb über jeden Lauf stehen.

## Der scharfe Teil ist nicht das Formular

Eine frühere Entscheidung überlebt die Spezifikation, zu der sie getroffen
wurde. Eine Bestätigung klärt weiterhin jeden Zweifel des Filters, auch einen,
den erst die neue Fassung aufwirft; eine Ablehnung versteckt das Angebot für
immer. Beides geschieht ohne Fehler und ohne Warnung.

Deshalb verwirft eine Änderung an den Feldern, die der Filter liest, die
`matches`-Zeilen des Produkts, in derselben Transaktion. Die Feldliste steht in
`FILTER_VISIBLE_FIELDS` (`src/lib/spec.ts`): `requiredAttributes`,
`brandAllowlist`, `condition`, `quantity`, `matchRules`. Nicht dabei: Titel,
Kategorie, Suchanfragen, `optionalAttributes` — die ersten beiden sind
Beschriftungen, die dritte ändert was *gefunden* wird, und die vierte prüft
niemand.

**Beide Urteile werden verworfen, nicht nur `accepted`.** Ein Edit kann auch
lockern, und eine behaltene Ablehnung versteckt Angebote genauso still. Was
dabei auffiel: eine Ablehnung *des Filters* schreibt gar keine Zeile — das
Angebot wird bei jedem Lauf neu abgelehnt. Persistent ist nur die Ablehnung
*eines Nutzers* aus der Review-Warteschlange, und genau die würde ein Angebot
nach einem lockernden Edit dauerhaft unsichtbar halten.

Gelernte `mustInclude`-Token überleben das: sie gehören zur Spezifikation, die
bearbeitet wird, nicht zu den Entscheidungen, die verworfen werden.

**Ein ausgeschlossenes Angebot bleibt ausgeschlossen.** Es ist nicht unsichtbar:
Es steht in der Angebotsliste, mit dem Weg zurück daneben. Mitverworfen, zeigte
die Liste es weiter als ausgeschlossen, während der nächste Lauf es wieder maß
und wieder meldete.

> **Bis Dezember 2026 war die Lage schärfer.** Ein einmal angenommenes Angebot
> ging an jeder Regel vorbei, auch an denen, die sich gar nicht geändert hatten.
> Heute beurteilt der Filter jedes Angebot bei jedem Lauf. Das Verwerfen ist
> trotzdem nötig, aus den beiden Gründen oben.

## Die Frage wird nur von der Antwort geschlossen

Ein Edit schließt die Spezifikationsfrage mit `decision: "spec-amended"` — aber
nur, wenn `isDiscriminating(amended)` danach wahr ist. Ein Edit, das Titel oder
Zustand ändert, lässt die Spezifikation genauso unentscheidbar wie vorher; die
Liste zu leeren und beim nächsten Lauf wieder zu füllen wäre schlimmer als sie
stehen zu lassen, weil es lehrt, dass Abarbeiten nichts bewirkt.

Fragen zu einzelnen Angeboten — ein nicht prüfbares Merkmal, eine ungeklärte
Einheit — bleiben unangetastet. Ein Edit beantwortet sie nicht.

Per Hand durchgespielt (Seed, Produkt „Laufschuhe Herren Größe 44"):

```
vorher : open/-  open/-
edit A : ok (condition=any)          → danach : open/-  open/-
edit B : ok (Pflichtbegriff 44)      → danach : resolved/spec-amended  ×2
edit C : Das Pflichtmerkmal „farbe" kann nicht automatisch geprüft werden …
```

Edit C ginge heute durch, wenn der Wert zugleich unter den Pflichtbegriffen
steht: Dann prüft ihn der Begriff, und die Frage stellt sich nicht mehr.

Der Review-Screen ging dabei von „4 offen" auf „2 offen"; die beiden
Einzelfragen blieben stehen.

## Lesen und Bearbeiten zeigen dieselbe Spezifikation

Der Editor enthielt von Anfang an beide Attributkarten. Die geschlossene
Leseansicht zeigte dagegen nur `requiredAttributes`. Beim Seed bedeutete das:
Lastindex `91` und Geschwindigkeitsindex `H` waren gespeichert, aber nur durch
Öffnen des Editors auffindbar. Eine Sektion namens „Spezifikation" darf nicht
weniger gespeicherten Zustand zeigen als das Formular direkt darunter.

Die Leseansicht zeigt optionale Werte jetzt gesammelt unter „Weitere Merkmale"
und trägt die Erklärung „Beschreibend, nicht geprüft" direkt am Wert. Das ist
keine neue Filterregel. `optionalAttributes` bleiben aus
`FILTER_VISIBLE_FIELDS` heraus, beliebige Schlüssel bleiben erlaubt, und kein
Angebot wird wegen eines optionalen Werts angenommen, abgelehnt oder zur
Prüfung gestellt.

Direkte Datenbanktests sichern außerdem die anderen Teile ab, die dieselbe
Ansicht zuvor nur indirekt erreichte: mehrere Suchanfragen, `mustInclude`,
wirksame Markenpflicht und die Provenienz eines durch eine Review-Antwort
gelernten Tokens. Im ausgelieferten Produktions-HTML war die optionale Gruppe
beim Winterreifen sichtbar; ein Produkt ohne optionale Werte bekam keine leere
Gruppe.

## Was offen bleibt

- **Ein Speichern mitten im Lauf kann von der alten Spezifikation überschrieben
  werden.** Der Lauf liest die Spezifikation einmal pro Produkt und schreibt
  seine `matches` danach — ein Edit dazwischen wird also von Entscheidungen
  überholt, die unter der alten Fassung gefallen sind. Die Belastung ist genau
  ein Lauf. Ein Nutzer, ein täglicher Lauf, WAL mit `busy_timeout` serialisiert
  die Schreibvorgänge ohnehin; ein Lock wäre Mechanik für einen Fall, den
  niemand hat. Bewusst nicht gelöst, hier festgehalten statt vergessen.
- **Die Warnung im Formular spiegelt `FILTER_VISIBLE_FIELDS`, sie leitet sie
  nicht ab.** Der Server entscheidet, das Formular warnt nur. Zuviel warnen
  kostet einen Satz; zuwenig wäre eine wieder volle Warteschlange ohne genannte
  Ursache. Die Liste steht in `src/lib/spec.ts`, damit ein Auseinanderlaufen in
  einer Datei sichtbar wird.
- **`pnpm review:check` verändert jetzt die Spezifikation des Seed-Produkts.**
  Danach `pnpm db:seed`. Das Skript sagt es beim Beenden.
- **Der Definitionschat als zweiter Bearbeitungsweg** ist bewusst nicht gebaut,
  aber nicht verbaut: beide Wege gingen durch `amendSpec` und denselben Guard.
  Gegen ihn sprach, dass er eine *vollständige* Spezifikation zurückgibt — also
  Rekonstruktion im Gewand des Guards — und dass er einen `ANTHROPIC_API_KEY`
  bräuchte.
