## Why

Die Anwendung lief, aber bedienen ließ sie sich nicht.

**Wer ein Produkt anlegt, sieht bis zum nächsten Morgen nichts.** Gesucht wurde einmal am Tag um sechs. Ob die Beschreibung überhaupt etwas findet, zeigte sich einen Tag später, und jede Korrektur kostete den nächsten.

**Wie oft gesucht wird, stand in einer Datei auf dem Server.** Es galt für alle Produkte gleich, und ob die Suchen im Monat dafür reichen, musste man selbst ausrechnen.

**Ob überhaupt noch jemand sucht, war nicht zu erkennen.** Die App kannte nur den letzten Lauf. Ein Worker, der seit drei Tagen steht, sah aus wie ein Markt, in dem sich nichts tut.

**Am Handy war die App kaum zu benutzen**, obwohl die Meldung genau dort ankommt.

## What Changes

- **„Jetzt suchen“**, je Produkt und für alle. Vorher steht dort, wie viele Suchen es kostet, nachher, was gefunden wurde. Ein neues Produkt wird sofort gesucht.
- **Suchplan in den Einstellungen:** ein bis vier Uhrzeiten, mit dem Verbrauch im Monat, bevor man speichert. Gilt ohne Neustart.
- **Je Produkt seltener:** täglich, alle zwei Tage, wöchentlich oder nur von Hand.
- **Übrige Suchen**, wie der Anbieter sie nennt. Die Auskunft kostet keine.
- **Was der Worker tut:** sucht gerade, wartet bis wann, wurde beendet, meldet sich nicht.
- **Testnachricht** aufs Handy.
- **Am Handy** liegt das Menü unten, und keine Seite ist breiter als der Bildschirm.

Vier Regeln, die das bisher ausschlossen, sind damit geändert. Sie hatten denselben Grund: Die App wusste diese Dinge nicht und hätte raten müssen. Jetzt erfährt sie sie.

## Capabilities

### Modified Capabilities

- `scheduling`: Aufträge von Hand, Suchplan aus der Datenbank, Lebenszeichen.
- `settings-view`: Suchplan und Testnachricht sind bedienbar, das Kontingent kommt vom Anbieter.
- `ui-shell`: der Zustand des Workers und das Menü am Handy.
- `run-history`: ein Lauf sagt, ob er geplant oder verlangt war.
- `product-mutation`: der Abstand der Suchen je Produkt, und ein neues Produkt wird sofort gesucht.
- `product-detail-view`: „Jetzt suchen“ und sein Ergebnis.
- `data-persistence`: Aufträge, Einstellungen, Zustand des Workers, Kontingent.
- `offer-search`: die Auskunft über das Kontingent.

## Impact

- **Datenbank:** vier Tabellen und zwei Spalten kommen hinzu, vorhandene Daten bleiben unberührt.
- **Umgebung:** keine neue Variable. `WORKER_SCHEDULE` gilt, bis in der App ein Plan gespeichert ist.
- **Kontingent:** Jede Suche von Hand zählt wie eine geplante. Dieselbe Suche innerhalb einer Stunde beantwortet der Anbieter aus dem Speicher, sie kostet nichts und bringt nichts Neues; die App sagt das.
