## 1. Schema und Migration

- [ ] 1.1 `price_points` um `disregarded_at` (nullable timestamp) und `disregarded_reason` (nullable text) erweitern, mit Kommentar, warum markiert statt gelöscht wird: `alerts.price_point_id` ist `NOT NULL ON DELETE CASCADE`, ein Löschen nähme den Alarmeintrag mit
- [ ] 1.2 Die vier Gründe als geschlossene Menge im Code festlegen (`wrong-product` · `wrong-quantity` · `implausible-price` · `other`), deutsche Fassung an genau einer Stelle — dieselbe Form wie `REJECTION_WORDING`, also ein `Record` über die Union, damit ein fünfter Grund den Build bricht
- [ ] 1.3 `pnpm db:generate`, Migration lesen und auf rein additiv prüfen; `pnpm db:migrate`
- [ ] 1.4 Test: eine bestehende Zeile ohne Markierung zählt unverändert — die Regel „keine Markierung heißt zählt" gilt für jede Zeile, die vor der Migration entstand

## 2. Eine gefilterte Lesestelle

- [ ] 2.1 `selectPriceHistory(db, productId)` in `src/db/queries.ts`: gibt nur nicht-verworfene Messungen zurück, aufsteigend nach Zeitstempel
- [ ] 2.2 Die drei produktiven Lesestellen darauf umstellen: `src/lib/alert/run.ts:46`, `src/lib/view/detail.ts:352`, `src/lib/view/product.ts:283`
- [ ] 2.3 Zweite Lesefunktion `selectAllPricePoints` für die Angebotsliste, die verworfene Messungen **einschließt** — sie bleiben sichtbar und tragen dort die Rücknahme
- [ ] 2.4 Test, der beide Funktionen gegen dieselbe Datenbank stellt und auf der Differenz besteht: was die eine ausschließt, muss die andere führen
- [ ] 2.5 Prüfen, dass keine vierte Stelle direkt `from(pricePoints)` liest — `grep -rn "from(pricePoints)" src/` außerhalb von `queries.ts` und `seed.ts` muss leer sein

## 3. Mutation

- [ ] 3.1 `disregardPricePoint(db, productId, pricePointId, reason)` in `src/db/mutations.ts`: transaktional, gibt ein Ergebnis zurück statt zu werfen, weist eine Messung ab, die nicht zu diesem Produkt gehört
- [ ] 3.2 `reinstatePricePoint(db, productId, pricePointId)` als Umkehrung — setzt Markierung und Grund zurück
- [ ] 3.3 Beide als Server Actions in `app/produkte/actions.ts`, nach dem Muster der bestehenden
- [ ] 3.4 Tests: falsche Produkt-Zuordnung wird abgewiesen; Markierung und Grund entstehen zusammen; die Umkehrung stellt den Ausgangszustand her; Spezifikation, Matches, Review-Items und Alarme bleiben unberührt
- [ ] 3.5 Test, dass das Markieren **keinen** `matches.decision = "rejected"` schreibt — die stehende Ablehnung ist eine viel größere Aussage und gehört dem Nutzer, nicht dieser Korrektur

## 4. Abgeleitete Zahlen

- [ ] 4.1 Prüfen, dass Detailscreen-Kennzahlen, Diagramm, Sparkline, Händlerzahl, Listenzeile und Dashboard-Aggregate alle über die gefilterte Lesestelle laufen
- [ ] 4.2 Der „genug Verlauf"-Test des Diagramms zählt nur die tatsächlich gezeichneten Punkte — sonst behauptet der Screen einen Verlauf, den er nicht zeichnet
- [ ] 4.3 `MeasurementAbsence` um den fünften Zweig erweitern: gemessen, und die Messungen zurückgenommen. Darf sich nicht als `never-searched`, `no-offers` oder `all-rejected` lesen — als einziger Zustand hat der Nutzer ihn selbst erzeugt
- [ ] 4.4 **Der Test, der die ganze Änderung trägt:** eine Messung verwerfen und in *einer* Zusicherung prüfen, dass bester Preis, Tiefstpreis, Delta, Sparkline, Diagrammpunkte, Händlerzahl und Listenzeile sich gemeinsam bewegen. Eine Fläche, die weiterzählt, ist schlimmer als gar keine Korrektur

## 5. Alarmierung

- [ ] 5.1 `decideAlert` über die gefilterte Historie laufen lassen
- [ ] 5.2 Test: die alarmierte Messung, die ein Produkt stumm hält, wird verworfen → die Entscheidung fällt aus der restlichen Historie, als wäre sie nie aufgezeichnet worden
- [ ] 5.3 Test: das Verwerfen selbst sendet nichts. Ein Push lässt sich nicht zurücknehmen, und ein zweiter Eintrittspunkt in die Alarmierung wäre eine zweite Stelle, an der die Dedup-Regel stimmen muss
- [ ] 5.4 Test: der Alarmeintrag und seine aufgezeichnete Vergleichsrechnung überstehen das Verwerfen unverändert

## 6. Oberfläche

- [ ] 6.1 Angebotszeile: Aktion zum Verwerfen mit Auswahl des Grundes. Kein Bestätigungsdialog — die Aktion ist umkehrbar, und ein Dialog auf einer umkehrbaren Aktion erzieht zum Wegklicken
- [ ] 6.2 Die Aktion benennt vorher, welche Zahlen sie bewegt — sie stehen in dem Moment auf demselben Screen
- [ ] 6.3 Verworfene Messung bleibt in der Liste, markiert, mit der Rücknahme auf der Zeile — nicht nur im Toast
- [ ] 6.4 Eine verworfene Messung wird nicht als vergleichbarer Preis dargestellt, aus demselben Grund wie eine mit ungeklärter Einheit
- [ ] 6.5 Alarme-Screen: Eintrag bleibt, sagt aber, dass die Messung später verworfen wurde. Aus der Markierung der Messung abgeleitet, nicht auf dem Alarm gespeichert — so ist die Aussage wahr, wann immer sie erscheint, und fehlt bei jedem älteren Eintrag
- [ ] 6.6 Nur Tokens aus `app/globals.css`, kein Hex-Wert; `grep -rn "\.formatted" app/ src/components/` bleibt außerhalb der Primitives leer
- [ ] 6.7 Ladefehler-Regel: schlägt der Lesevorgang fehl, erscheint keine Aussage über verworfene Messungen

## 7. Seed und Durchlauf

- [ ] 7.1 Seed: eine verworfene Messung an einem Produkt mit sonst gesundem Verlauf, damit die Wirkung auf Diagramm und Tiefstpreis sichtbar ist
- [ ] 7.2 Seed: ein Alarm, dessen Messung verworfen wurde — sonst ist der Zweig auf dem Alarme-Screen von Hand nicht erreichbar
- [ ] 7.3 Seed: ein Produkt, dessen einzige Messung verworfen wurde, für den fünften Abwesenheitszweig
- [ ] 7.4 `pnpm db:seed`, dann Produktdetail, Produktliste und Alarme-Screen ansehen. Prüfen, dass die Zahlen sich gemeinsam bewegen und der Alarmeintrag seine Beträge behält
- [ ] 7.5 Verwerfen und zurücknehmen von Hand durchspielen und prüfen, dass der Ausgangszustand wirklich wiederhergestellt ist — nicht nur die Markierung, sondern jede abgeleitete Zahl

## 8. Abschluss

- [ ] 8.1 `pnpm verify` und `pnpm build` grün
- [ ] 8.2 `docs/findings/` ergänzen: was am Durchlauf geprüft wurde, und ausdrücklich, dass keine echte Fehlmessung zugrunde lag — die Zustände stammen aus dem Seed, nicht aus einem Filter-Irrtum an einem echten Händlertitel
- [ ] 8.3 CLAUDE.md: Abschnitt zur Korrektur, mit der Regel „markiert, nie gelöscht" und ihrem Grund im Schema, und mit der Abgrenzung zur stehenden Ablehnung
- [ ] 8.4 `openspec validate falsche-messung-korrigieren --strict`

**Kein Task dieser Änderung verbraucht SerpApi-Kontingent und keiner benötigt einen echten Schlüssel.** Nichts hier stellt eine Anbieteranfrage; der Durchlauf in Gruppe 7 läuft gegen die Seed-Datenbank.

**Vor dem Implementieren:** Der Arbeitsbaum trug beim Anlegen dieses Vorschlags unversionierte Arbeit einer parallelen Sitzung (`container-auslieferung` — Dockerfile, Worker-Besitz, Einstellungen). Diese Änderung überschneidet sich fachlich nicht damit, teilt sich aber denselben Arbeitsbaum. Erst umsetzen, wenn jene Arbeit festgeschrieben ist, sonst vermischen sich beide in jedem `pnpm verify` und in jedem Commit.
