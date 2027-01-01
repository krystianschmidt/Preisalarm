## Why

Die App konnte Preise vergleichen, aber nicht beim Aussuchen helfen.

**Wer eine Art von Gerät sucht, bekam eine Liste von Titeln.** Dasselbe Modell stand zehnmal darin, unter zehn Namen. Welches davon taugt, musste man woanders nachsehen. Genau daran scheitern Preisvergleiche, die immer schon ein Produkt verlangen.

**Das günstigste Angebot war immer das beste.** Ein gut bewertetes Gerät für ein paar Euro mehr fiel nicht auf, ein schlechtes auch nicht.

**Gebrauchtes kam kaum vor.** Google Shopping zeigt ein wenig davon. eBay und Kleinanzeigen wurden nie gefragt.

**Zubehör ist das billigste „Angebot“ fast jeder Suche.** Hüllen, Ersatzteile und leere Kartons kamen durch, sobald der Name stimmte.

**Eine geänderte Regel wirkte erst beim nächsten Lauf**, auf die Vergangenheit gar nicht, und sie warf jede Antwort weg, die man auf Fragen gegeben hatte.

**Ohne Schlüssel für das Sprachmodell ließ sich kein Produkt anlegen.** Den kostenlosen Betrieb gab es deshalb nicht.

**Gefragt wurde auch, was zwei Zeilen unter dem Titel steht.** Die App las nur den Titel, und den zeigt die Suchmaschine gekürzt.

## What Changes

- **Angebote nach Modell gruppiert**, mit Sternen, Marke, Zustand und Versand.
- **Eine Empfehlung mit Begründung.** Je Produkt zählt nur der Preis, beides oder die Qualität zuerst. Daneben stehen das günstigste, das am besten bewertete und die jeweils andere Art: neu oder gebraucht.
- **Drei weitere Quellen**, je Produkt einzuschalten: eBay, Kleinanzeigen und alle Händler zum besten Treffer, mit Versandkosten.
- **Tests und Erfahrungen zu einem Modell**, auf Knopfdruck.
- **Eine KI-Hilfe**, die Titel liest: Ist es das Gerät oder seine Hülle, welches Modell, welche Marke? Sie ist ausgeschaltet, bis man sie einschaltet, und hat ein Limit im Monat.
- **Was aussortiert wurde, bleibt sichtbar**, mit Grund und mit „Passt doch“.
- **Erst nachsehen, dann fragen.** Lässt ein Titel etwas offen, öffnet die App die Seite des Angebots. Den günstigsten Treffer prüft sie genauso, und zu offenen Fragen geht es auf Knopfdruck.
- **Ein Formular** zum Anlegen und Bearbeiten, mit allem, was ein Produkt ausmacht.
- **Eine geänderte Regel gilt sofort**, auch für schon Gefundenes, und keine Antwort geht verloren.

## Capabilities

### New Capabilities

- `assistant`: was die KI-Hilfe liest, was sie nicht entscheidet und was sie kosten darf.
- `offer-weighing`: wie Qualität gegen Preis steht und was die Empfehlung sagt.

### Modified Capabilities

- `offer-search`: weitere Quellen; der Preis einer Anzeige nur, wo er sicher ihr eigener ist; am Knopf steht, was eine Suche höchstens kostet.
- `offer-matching`: Reihenfolge von Nutzer, Regeln und KI-Hilfe, neue Regeln, keine Obergrenze beim Preis mehr.
- `price-unit-resolution`: nach der Stückzahl wird nur gefragt, wo sie den Preis ändert.
- `price-presentation`: Versand gehört zum Preis, wo er bekannt ist.
- `search-pipeline`: jedes Angebot bleibt mit seinem Urteil stehen; neue Regeln gelten rückwirkend; was ein Titel offenlässt, wird auf der Seite nachgesehen.
- `review-queue`: eine Antwort überdauert Änderungen; Fragen lassen sich gesammelt verwerfen und nachsehen.
- `spec-amendment`, `product-mutation`: keine Entscheidung geht mehr verloren, also warnt auch nichts mehr davor.
- `product-definition`: Anlegen geht auch ohne Gespräch.
- `product-detail-view`: Empfehlung, Modelle, Anzeigen, Aussortiertes, eigene Seite zum Bearbeiten.
- `measurement-correction`: ausgeschlossen wird das Angebot; die Messungen folgen daraus.
- `data-persistence`: gefundene Angebote, Modelle und Verbrauch der KI-Hilfe.
- `scheduling`: drei weitere Aufträge.
- `settings-view`: die KI-Hilfe mit Stufe, Limit und Verbrauch; ob Seiten geöffnet werden.

## Impact

- **Datenbank:** drei Tabellen und vier Spalten kommen hinzu. Vorhandene Produkte, Preise und Antworten bleiben und gelten weiter.
- **Umgebung:** keine neue Variable. `ANTHROPIC_API_KEY` ist nicht mehr Pflicht und geht, wenn vorhanden, auch an den Worker.
- **Kontingent:** Jede weitere Quelle kostet je Lauf und Produkt eine Suche, Tests zu einem Modell zwei. Für vorhandene Produkte ist alles aus, bis man es einschaltet. Nachsehen kostet eine Suche je Seite, höchstens zehn je Produkt und Lauf, und nur aus dem, was die geplanten Suchen übrig lassen. Es ist an, bis man es ausschaltet.
- **Geld:** Nur die KI-Hilfe und das Gespräch kosten etwas. Beides ist freiwillig.
