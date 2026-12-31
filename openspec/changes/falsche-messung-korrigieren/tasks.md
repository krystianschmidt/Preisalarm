## 1. Schema und Migration

- [x] 1.1 `price_points` um `disregarded_at` (nullable timestamp) und `disregarded_reason` (nullable text) erweitern, mit Kommentar, warum markiert statt gelöscht wird: `alerts.price_point_id` ist `NOT NULL ON DELETE CASCADE`, ein Löschen nähme den Alarmeintrag mit
- [x] 1.2 Die vier Gründe als geschlossene Menge im Code festlegen (`wrong-product` · `wrong-quantity` · `implausible-price` · `other`), deutsche Fassung an genau einer Stelle — dieselbe Form wie `REJECTION_WORDING`, also ein `Record` über die Union, damit ein fünfter Grund den Build bricht
- [x] 1.3 `pnpm db:generate`, Migration lesen und auf rein additiv prüfen; `pnpm db:migrate`
- [x] 1.4 Test: eine bestehende Zeile ohne Markierung zählt unverändert — die Regel „keine Markierung heißt zählt" gilt für jede Zeile, die vor der Migration entstand

## 2. Eine gefilterte Lesestelle

- [x] 2.1 `selectPriceHistory(db, productId)` in `src/db/queries.ts`: gibt nur nicht-verworfene Messungen zurück, aufsteigend nach Zeitstempel
- [x] 2.2 Die drei produktiven Lesestellen darauf umstellen: `src/lib/alert/run.ts:46`, `src/lib/view/detail.ts:352`, `src/lib/view/product.ts:283`
- [x] 2.3 Zweite Lesefunktion `selectAllPricePoints` für die Angebotsliste, die verworfene Messungen **einschließt** — sie bleiben sichtbar und tragen dort die Rücknahme
- [x] 2.4 Test, der beide Funktionen gegen dieselbe Datenbank stellt und auf der Differenz besteht: was die eine ausschließt, muss die andere führen
- [x] 2.5 Prüfen, dass keine vierte Stelle direkt `from(pricePoints)` liest — `grep -rn "from(pricePoints)" src/` außerhalb von `queries.ts` und `seed.ts` muss leer sein

## 3. Mutation

- [x] 3.1 `disregardPricePoint(db, productId, pricePointId, reason)` in `src/db/mutations.ts`: transaktional, gibt ein Ergebnis zurück statt zu werfen, weist eine Messung ab, die nicht zu diesem Produkt gehört
- [x] 3.2 `reinstatePricePoint(db, productId, pricePointId)` als Umkehrung — setzt Markierung und Grund zurück
- [x] 3.3 Beide als Server Actions in `app/produkte/actions.ts`, nach dem Muster der bestehenden
- [x] 3.4 Tests: falsche Produkt-Zuordnung wird abgewiesen; Markierung und Grund entstehen zusammen; die Umkehrung stellt den Ausgangszustand her; Spezifikation, Matches, Review-Items und Alarme bleiben unberührt
- [x] 3.5 Test, dass das Markieren **keinen** `matches.decision = "rejected"` schreibt — die stehende Ablehnung ist eine viel größere Aussage und gehört dem Nutzer, nicht dieser Korrektur

## 4. Abgeleitete Zahlen

- [x] 4.1 Prüfen, dass Detailscreen-Kennzahlen, Diagramm, Sparkline, Händlerzahl, Listenzeile und Dashboard-Aggregate alle über die gefilterte Lesestelle laufen
- [x] 4.2 Der „genug Verlauf"-Test des Diagramms zählt nur die tatsächlich gezeichneten Punkte — sonst behauptet der Screen einen Verlauf, den er nicht zeichnet
- [x] 4.3 `MeasurementAbsence` um den fünften Zweig erweitern: gemessen, und die Messungen zurückgenommen. Darf sich nicht als `never-searched`, `no-offers` oder `all-rejected` lesen — als einziger Zustand hat der Nutzer ihn selbst erzeugt
- [x] 4.4 **Der Test, der die ganze Änderung trägt:** eine Messung verwerfen und in *einer* Zusicherung prüfen, dass bester Preis, Tiefstpreis, Delta, Sparkline, Diagrammpunkte, Händlerzahl und Listenzeile sich gemeinsam bewegen. Eine Fläche, die weiterzählt, ist schlimmer als gar keine Korrektur

## 5. Alarmierung

- [x] 5.1 `decideAlert` über die gefilterte Historie laufen lassen
- [x] 5.2 Test: die alarmierte Messung, die ein Produkt stumm hält, wird verworfen → die Entscheidung fällt aus der restlichen Historie, als wäre sie nie aufgezeichnet worden
- [x] 5.3 Test: das Verwerfen selbst sendet nichts. Ein Push lässt sich nicht zurücknehmen, und ein zweiter Eintrittspunkt in die Alarmierung wäre eine zweite Stelle, an der die Dedup-Regel stimmen muss
- [x] 5.4 Test: der Alarmeintrag und seine aufgezeichnete Vergleichsrechnung überstehen das Verwerfen unverändert

## 6. Oberfläche

- [x] 6.1 Angebotszeile: Aktion zum Verwerfen mit Auswahl des Grundes. Kein Bestätigungsdialog — die Aktion ist umkehrbar, und ein Dialog auf einer umkehrbaren Aktion erzieht zum Wegklicken
- [x] 6.2 Die Aktion benennt vorher, welche Zahlen sie bewegt — sie stehen in dem Moment auf demselben Screen
- [x] 6.3 Verworfene Messung bleibt in der Liste, markiert, mit der Rücknahme auf der Zeile — nicht nur im Toast
- [x] 6.4 Eine verworfene Messung wird nicht als vergleichbarer Preis dargestellt, aus demselben Grund wie eine mit ungeklärter Einheit
- [x] 6.5 Alarme-Screen: Eintrag bleibt, sagt aber, dass die Messung später verworfen wurde. Aus der Markierung der Messung abgeleitet, nicht auf dem Alarm gespeichert — so ist die Aussage wahr, wann immer sie erscheint, und fehlt bei jedem älteren Eintrag
- [x] 6.6 Nur Tokens aus `app/globals.css`, kein Hex-Wert; `grep -rn "\.formatted" app/ src/components/` bleibt außerhalb der Primitives leer
- [x] 6.7 Ladefehler-Regel: schlägt der Lesevorgang fehl, erscheint keine Aussage über verworfene Messungen

## 7. Seed und Durchlauf

- [x] 7.1 Seed: eine verworfene Messung an einem Produkt mit sonst gesundem Verlauf, damit die Wirkung auf Diagramm und Tiefstpreis sichtbar ist
- [x] 7.2 Seed: ein Alarm, dessen Messung verworfen wurde — sonst ist der Zweig auf dem Alarme-Screen von Hand nicht erreichbar
- [x] 7.3 Seed: ein Produkt, dessen einzige Messung verworfen wurde, für den fünften Abwesenheitszweig
- [x] 7.4 `pnpm db:seed`, dann Produktdetail, Produktliste und Alarme-Screen ansehen. Prüfen, dass die Zahlen sich gemeinsam bewegen und der Alarmeintrag seine Beträge behält
- [x] 7.5 Verwerfen und zurücknehmen von Hand durchspielen und prüfen, dass der Ausgangszustand wirklich wiederhergestellt ist — nicht nur die Markierung, sondern jede abgeleitete Zahl

## 8. Abschluss

- [x] 8.1 `pnpm verify` und `pnpm build` grün
- [x] 8.2 `docs/findings/` ergänzen: was am Durchlauf geprüft wurde, und ausdrücklich, dass keine echte Fehlmessung zugrunde lag — die Zustände stammen aus dem Seed, nicht aus einem Filter-Irrtum an einem echten Händlertitel
- [x] 8.3 CLAUDE.md: Abschnitt zur Korrektur, mit der Regel „markiert, nie gelöscht" und ihrem Grund im Schema, und mit der Abgrenzung zur stehenden Ablehnung
- [x] 8.4 `openspec validate falsche-messung-korrigieren --strict`

## 9. Ein Angebot ausschließen (Nachtrag vom 31.12.2026)

Anlass: Unter den ersten echten Angeboten war das billigste offenbar ein gebrauchtes Gerät („Ohrpolster NEU“), das der Filter für neu hielt. Es ließ sich nur für einen Tag zurückziehen, danach wurde es wieder gemessen und wieder gemeldet.

- [x] 9.1 `excludeOffer` und `readmitOffer` in `src/db/mutations.ts`: Entscheidung und Markierungen in einer Transaktion, eine früher einzeln verworfene Messung behält ihren Grund, die vom Nutzer genannte Stückzahl bleibt
- [x] 9.2 Als Server Actions; `offer-excluded` ist kein Grund, den jemand für eine einzelne Messung angeben kann
- [x] 9.3 Angebotszeile: beide Möglichkeiten nebeneinander, jede mit dem, was der nächste Lauf tut, und mit dem, was sie an den Zahlen ändert. Ein ausgeschlossenes Angebot steht einmal in der Liste
- [x] 9.4 Tests, auch über mehrere Läufe: Das ausgeschlossene Angebot wird übergangen, das nächstbeste gemeldet, und nach der Rücknahme wird wieder gemessen
- [x] 9.5 Ein Angebot an seiner Nummer erkennen statt an der Adresse (`src/lib/offer-key.ts`), belegt an zwei echten Antworten im Abstand einer Stunde
- [x] 9.6 Mit den echten Antworten im Browser und über zwei Läufe durchgespielt, siehe `docs/findings/falsche-messung-korrigieren.md`
- [x] 9.7 Der Ausschluss überdauert geänderte Vorgaben. Vorher hob ihn jede Änderung am Filter auf, während die Zeile weiter „Angebot ausgeschlossen“ zeigte

**Kein Task dieser Änderung verbraucht SerpApi-Kontingent und keiner benötigt einen echten Schlüssel.** Nichts hier stellt eine Anbieteranfrage; der Durchlauf in Gruppe 7 läuft gegen die Seed-Datenbank.

**Vor dem Implementieren:** Der Arbeitsbaum trug beim Anlegen dieses Vorschlags unversionierte Arbeit einer parallelen Sitzung (`container-auslieferung` — Dockerfile, Worker-Besitz, Einstellungen). Diese Änderung überschneidet sich fachlich nicht damit, teilt sich aber denselben Arbeitsbaum. Erst umsetzen, wenn jene Arbeit festgeschrieben ist, sonst vermischen sich beide in jedem `pnpm verify` und in jedem Commit.
