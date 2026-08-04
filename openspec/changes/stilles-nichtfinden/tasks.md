## 1. Schema und Migration

- [x] 1.1 `run_product_outcomes` in `src/db/schema.ts`: `run_id` → `runs` (cascade), `product_id` → `products` (cascade, **kein** kopierter Titel — Begründung als Kommentar, weil es bewusst von `run_failures` abweicht), `searches_used`, `offers_seen`, `offers_rejected`, `offers_decided`, `duplicates_skipped`, `price_points_written`, `review_items_created`, `finished_at`
- [x] 1.2 `run_product_rejections`: `run_id`, `product_id`, `reason_rule`, `reason_detail`, `count` — mit Kommentar, dass `reason_detail` nur die Spezifikationsseite trägt, nie die Angebotsseite. **Abweichend vom ursprünglichen Wortlaut nicht nullable, sondern `NOT NULL` mit Leerstring für „kein Detail":** SQLite behandelt jedes NULL im Unique-Index als verschieden, eine nullable Spalte hätte also genau für die Zeilen ohne Detail stillschweigend nicht mehr gegriffen — ein Sicherheitsnetz, das halb funktioniert
- [x] 1.3 Eindeutiger Index auf `(run_id, product_id)` bei den Outcomes und auf `(run_id, product_id, reason_rule, reason_detail)` bei den Rejections — ein Produkt hat pro Lauf genau ein Ergebnis
- [x] 1.4 `pnpm db:generate`, Migration lesen und prüfen, dass sie rein additiv ist; `pnpm db:migrate`
- [x] 1.5 Test: Löschen eines Produkts entfernt Outcomes und Rejections; Löschen eines Laufs ebenso. Der bestehende Kaskadentest wird um die zwei neuen Typen erweitert, nicht dupliziert

## 2. Pipeline: die Zahlen behalten, die sie schon bildet

- [x] 2.1 `OfferOutcome` um den Ablehnungsgrund erweitern: `rejection: RejectReason | null` und `decided: boolean` (vom Nutzer bereits abgelehnt). Beide entstehen an den Stellen, die den Wert heute verwerfen
- [x] 2.2 `RunSummary` um `perProduct: ProductRunOutcome[]` erweitern; `runForProduct` füllt genau einen Eintrag, `merge` hängt an statt zu falten. Die Gesamtzahlen bleiben unverändert und werden weiterhin aus demselben Wert gebildet
- [x] 2.3 Ablehnungen pro Produkt nach `rule` + Spezifikationsseite des Details zählen. Die Angebotsseite (Preis, Händler, Titel) darf die Zählfunktion nicht einmal entgegennehmen — als Signatur erzwingen, nicht als Disziplin
- [x] 2.4 Ein Produkt, das der Lauf nicht erreicht hat, erzeugt **keinen** Eintrag. `unprocessedProductIds` bleibt die Quelle dafür; Test, dass beides nicht durcheinandergerät
- [x] 2.5 Tests: Produkt mit lauter Ablehnungen erzeugt einen Eintrag mit `offers_seen > 0` und null Schreibvorgängen; Produkt ohne Angebote erzeugt einen Eintrag mit `offers_seen = 0`; vom Nutzer abgelehnte Angebote landen in `offers_decided`, nicht in `offers_rejected`
- [x] 2.6 Test: Summe der Einträge stimmt mit den Gesamtzahlen des Laufs überein — die Regel, die verhindert, dass Bericht und Aufzeichnung über denselben Lauf uneins sind

## 3. Schreiben und Lesen

- [x] 3.1 `src/db/runs.ts`: Schreibfunktion, die die Outcomes und ihre Rejections eines Laufs in **einer** Transaktion ablegt. Aufgerufen von `closeRun` her, damit ein Lauf nicht halb aufgezeichnet endet
- [x] 3.2 Ein abgebrochener Lauf schreibt nichts nach — Test, dass das in Flug befindliche Produkt keinen Eintrag bekommt
- [x] 3.3 Lesefunktion pro Produkt: Einträge, Summen, Anzahl der abgedeckten Läufe und das Datum des ältesten. Die Anzahl der Läufe ist **nicht** die Zahl aus `runs`, sondern die der Läufe mit Eintrag für dieses Produkt
- [x] 3.4 Lesefunktion für die Liste: pro Produkt nur, ob und über wie viele Läufe nichts entstanden ist. Eine Abfrage für alle Produkte, keine pro Zeile
- [x] 3.5 Tests für beide Lesefunktionen, inklusive des Falls „Produkt existiert, hat aber keinen einzigen Eintrag"

## 4. View-Modell

- [x] 4.1 Diskriminierte Union `MeasurementAbsence` in `src/lib/view/`: `never-searched` · `no-offers` · `all-rejected` · `awaiting-review`, jeweils mit den Zahlen, die dazugehören. Ein Produkt kann nicht zwei davon sein
- [x] 4.2 `buildProductDetail` liefert die Union statt des festen `NOT_MEASURED`; `KeyFigure.emptyLabel` wird daraus gespeist. Kein Bauteil entscheidet aus `price === null`
- [x] 4.3 Die Ablehnungsgründe für die Anzeige aufbereiten: absteigend nach Häufigkeit, deutsche Fassung ausschließlich über `describeClassification`
- [x] 4.4 Jede abgeleitete Zahl trägt ihre Basis (Anzahl Läufe, Datum des ältesten Eintrags) im View-Modell, nicht im Bauteil
- [x] 4.5 Liste: das Feld für „gesucht, nichts gefunden" samt Laufanzahl ins Zeilen-View-Modell
- [x] 4.6 Tests: alle vier Zweige der Union, und der Test, dass ein Produkt mit Preispunkten weiterhin gar keine Abwesenheit meldet

## 5. Oberfläche

- [x] 5.1 Produktdetail: die vier Zustände in deutscher Kopie, die sagt, was passiert ist, und nicht, was falsch ist. Der Fall `all-rejected` nennt die Regeln mit ihren Häufigkeiten und verlinkt auf `/produkte/<id>?bearbeiten=1`
- [x] 5.2 Produktliste: die Unterscheidung in der Zeile sichtbar machen, ohne eine Ursache zu behaupten; nur Tokens aus `app/globals.css`, kein Hex-Wert
- [x] 5.3 Ladefehler-Regel einhalten: schlägt der Lesevorgang fehl, erscheint **keine** Abwesenheitsaussage — ein Lesefehler ist kein „nichts gefunden". Über das bestehende `load.ts`-Ergebnis führen
- [x] 5.4 `grep -rn "\.formatted" app/ src/components/` bleibt außerhalb der Primitives leer

## 6. Seed und Durchlauf

- [x] 6.1 Seed: ein aktives Produkt, das über mehrere Läufe Angebote gesehen und alle abgelehnt hat, mit gemischten Gründen — sonst ist der Zweig von Hand nicht erreichbar
- [x] 6.2 Seed: ein Produkt, dessen Läufe gar keine Angebote zurückgaben, und eines, das der Lauf nie erreicht hat
- [x] 6.3 `pnpm db:seed`, dann `/produkte` und beide Produktdetails im Browser ansehen. Prüfen, dass die vier Zustände sich tatsächlich unterschiedlich lesen und keine Ursache behauptet wird
- [x] 6.4 Prüfen, dass ein neu angelegtes Produkt weiterhin schlicht „noch nicht gesucht" ist und nicht wie ein erfolgloses aussieht

## 7. Abschluss

- [x] 7.1 `pnpm verify` und `pnpm build` grün
- [x] 7.2 `docs/findings/` um einen Eintrag ergänzen: was am Durchlauf geprüft wurde, und ausdrücklich, dass die Gründe-Verteilung noch nie an echten Händlertiteln gesehen wurde — dieselbe Einstufung wie beim Filter selbst
- [x] 7.3 CLAUDE.md: kurzer Abschnitt zur neuen Aufzeichnung, mit der Abgrenzung zu `run_failures` und der Regel, dass ein fehlender Eintrag kein Nullwert ist
- [x] 7.4 `openspec validate stilles-nichtfinden --strict`

**Kein Task dieser Änderung verbraucht SerpApi-Kontingent und keiner benötigt einen echten Schlüssel.** Alles Aufgezeichnete fällt in Läufen an, die ohnehin stattfinden; die Tests injizieren die Suchfunktion wie bisher. Der Durchlauf in Gruppe 6 läuft gegen die Seed-Datenbank.
