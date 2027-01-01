Ausprobiert wurde mit aufgezeichneten Antworten und nachgebauten Anbietern, danach einmal mit den echten. Was das ergab und gekostet hat, steht in `docs/findings/weitere-quellen.md`.

## 1. Datenbank

- [x] 1.1 Tabellen `offers`, `models` und `assistant_usage`, vier neue Spalten, Migration mit Bestandsdaten geprüft.
- [x] 1.2 `matches` enthält nur noch, was der Nutzer gesagt hat. Was der Filter eingetragen hatte, geht beim Update weg.

## 2. Produkt beschreiben

- [x] 2.1 Spezifikation um Hinweise, Quellen, Gewichtung, Grenze für Gebrauchtes, Alternativworte und Händlerliste erweitert. Gespeicherte Produkte gelten unverändert weiter.
- [x] 2.2 Ein Formular für Anlegen, Anpassen eines Vorschlags und Bearbeiten, mit der Zahl der Suchen je Lauf.
- [x] 2.3 Ohne Schlüssel für das Sprachmodell führt „Neues Produkt“ direkt zum Formular.

## 3. Finden

- [x] 3.1 eBay, Kleinanzeigen und Händlerseite als Quellen, je Produkt einzuschalten.
- [x] 3.2 Dasselbe Angebot aus mehreren Quellen wird einmal geführt, mit Versand, wo ihn eine davon nennt.
- [x] 3.3 Anzeigen mit Ort und Tag, Links zum Weitersuchen.
- [x] 3.4 Nachtrag vom 01.01.2027: Anzeigen mit Preis, „VB“ und Abholung oder Versand, wo die Vorschau ihn sicher nennt. Die günstigste zuerst, Gesuche und Tausch fallen weg.

## 4. Entscheiden

- [x] 4.1 Zubehör, Ersatzteile, Defektes, leere Kartons und Verträge fallen weg.
- [x] 4.2 Messwerte wie Breite oder Speicher werden unter jedem Namen geprüft.
- [x] 4.3 Nutzer, Regeln, KI-Hilfe in fester Reihenfolge; ein Ja merkt sich, was es erledigt hat.
- [x] 4.4 Nach jeder Änderung wird alles neu beurteilt, auch der Preisverlauf.
- [x] 4.5 Nachtrag vom 01.01.2027, nach einem falschen Alarm: Tarife in allen üblichen Schreibweisen, Händler, die nur mit Vertrag verkaufen, und größere Modelle gleichen Namens. Neue Regeln gelten ab dem Start des Workers.
- [x] 4.6 Ein kurzes Pflichtwort wie „Gas“ zählt auch in „Gasgrill“, wenn danach gesucht wird.
- [x] 4.7 Typenbezeichnungen in Stücken, „DHP 484 RTJ“, werden ohne KI-Hilfe erkannt. Normen, Anschlüsse und Akkuspannungen sind keine: Sie legten verschiedene Modelle zusammen.
- [x] 4.8 Nachtrag vom 01.01.2027, nach einem zweiten falschen Alarm: „for parts“, „as is“, „ohne Funktion“ und ähnliche, „ohne“ das Produkt selbst, ganze Rechner und Karten ohne Chip. „FE“ ist bei einer Grafikkarte eine Ausgabe und kein anderes Modell, „3X 24GB“ sind drei Lüfter.
- [x] 4.9 „Gebraucht höchstens“ gilt nur neben Neuem. Wer nur Gebrauchtes sucht, hatte sonst keinen Preis, obwohl Dutzende angeboten wurden.
- [x] 4.10 Nachtrag vom selben Tag, nach dem dritten: Wer ein ganzes Gerät sucht, bekommt nicht das Bauteil allein. Ein Pflichteintrag darf mehrere Möglichkeiten nennen, „PC oder Rechner“, und der Chat verlangt die Sache selbst. Ein „für“ im Namen des Produkts schaltet die Regel für Zubehör nicht mehr ab. „GDDR6“, „WIN11“ und „INNO3D“ sind keine Modelle.
- [x] 4.11 Ein Netz unter den Wortlisten: Was weit unter dem liegt, was dasselbe sonst kostet, wird nicht geglaubt, auch wenn das Preisziel es zuließe. „Passt doch“ holt es zurück.
- [x] 4.12 „16GB/512GB“, „P700W“ und „GPU 900 MHz“ sind keine Modelle. Nennt ein Titel zwei Bezeichnungen, zählen beide.
- [x] 4.13 Ein Titel wird nur einmal zerlegt. Nach zwei Monaten täglicher Suche hätte jede Antwort dreieinhalb Sekunden gebraucht, jetzt ist es eine halbe.
- [x] 4.14 Durchgespielt, was bei einem gesuchten Computer noch durchkäme: Laptops, die sich nicht so nennen, „Grafikkarte … PC“, „ohne Grafikkarte“ und Aufrüst-Kits. An 331 echten Titeln ändert das kein Urteil.

## 5. KI-Hilfe

- [x] 5.1 Titel lesen: passt es, welches Modell, welche Marke. Jeder Titel einmal je Beschreibung.
- [x] 5.2 Ein und aus, Stufe, Limit im Monat, Verbrauch.
- [x] 5.3 Tests und Meinungen zu einem Modell holen und zusammenfassen.
- [x] 5.4 Ist nur der Kern genannt, etwa der Chip einer Grafikkarte, passt jede Ausgabe davon.
- [x] 5.5 Nachtrag vom 01.01.2027, nach neun Fragen zur selben Angabe: Was ein Titel offenlässt, wird auf der Seite des Angebots nachgesehen, bei Google und bei eBay, bevor jemand gefragt wird. Regeln und KI-Hilfe lesen beides.
- [x] 5.6 Der günstigste Treffer wird dort geprüft, bevor sein Preis zählt.
- [x] 5.7 Geplante Suchen gehen vor, höchstens zehn Seiten je Produkt und Lauf, in den Einstellungen abschaltbar. Am Knopf steht die Spanne.

## 6. Abwägen und zeigen

- [x] 6.1 Modelle statt Titel, Empfehlung mit Gründen, Filter nach Zustand.
- [x] 6.2 Aussortiertes mit Grund und „Passt doch“.
- [x] 6.3 Fragen je Produkt, gesammelt verwerfen und zurücknehmen. Zu offenen Fragen auf Knopfdruck nachsehen, mit der Zahl der Suchen vorher und dem Ergebnis nachher.
- [x] 6.4 Alle Seiten bei 390 und 1280 Pixeln im Browser durchgegangen: keine ist breiter, keine Meldung in der Konsole.
- [x] 6.5 Ein ganzer Lauf mit den echten Anbietern (vier Suchen, knapp ein US-Cent) und was danach besser wurde: Händler einer Seite als ein Modell, beiliegende Stückzahlen, Titel ohne Marke, „Lieber neu“ neben Gebrauchtem, keine Fragen weit über dem Preisziel.
- [x] 6.6 Über den Angeboten steht, was jede Variante oder Marke mindestens kostet, und ein Tipp zeigt nur sie.
- [x] 6.7 „Auffallend günstig“ steht neben dem Angebot und in der Nachricht, mit dem üblichen Preis.
- [x] 6.8 Neben dem Preisziel eines Modells steht, was es üblicherweise kostet.

## 7. Beschreiben und ausliefern

- [x] 7.1 CLAUDE.md, README, Projektkontext und Befunde nachziehen.
- [x] 7.2 Volle Prüfung, Bauen, Containertest als Update von der Live-Version, Suche nach Geheimnissen.
