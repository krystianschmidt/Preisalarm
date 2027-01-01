# Lauf-Historie: was der Screen nicht rechnet

Stand 2026-07-31. `/laeufe` zeigt die aufgezeichneten Läufe und — wichtiger —
wie oft jedes Produkt gescheitert ist. Seit Januar 2027 heißt ein Lauf auf allen
Seiten „Suchlauf“ und der Worker „Suchdienst“; die Zitate unten sind älter.

Die Tabellen gab es seit dem Worker-Protokoll. Einziger Leser war die
Seitenleiste mit dem letzten Lauf in einer Zeile. Das ist dieselbe Form, gegen
die das Protokoll gebaut wurde, eine Ebene höher: der Worker druckte früher
eine sorgfältige Zusammenfassung, die mit dem Terminal verschwand, und
speicherte dann eine, die überhaupt niemand las.

## Die Wiederholung ist der Punkt, nicht die Liste

`run_failures` hat eigene Zeilen, weil „welches Produkt scheitert jede Nacht"
beantwortbar sein muss. Eine rückwärts-chronologische Liste beantwortet das
nicht — der Leser müsste zwölf Einträge öffnen und sich erinnern.

Nach zwei echten Läufen ohne Schlüssel, gesehen am 2026-07-31:

```
Laufschuhe Herren Größe 44     3 von 4 Läufen   3 Fehler
Winterreifen 205/55 R16        2 von 4 Läufen   6 Fehler
Sony WH-1000XM5                2 von 4 Läufen   2 Fehler
```

Die zwei Zahlen beantworten verschiedene Fragen. Winterreifen scheitert in
weniger Läufen als die Laufschuhe, aber mit doppelt so vielen Fehlern — es hat
drei Suchanfragen, und jede scheitert. Eine Zahl allein hätte das verdeckt.

## Was der Screen bewusst nicht rechnet

- **Keine Quote, kein Trend.** Die Aufzeichnungen beginnen, wann sie beginnen.
  Ein Prozentwert darüber verbirgt, aus wie wenig er berechnet ist — und dieses
  Projekt hat dieselbe Form beim Suchverbrauch, bei der Abdeckungszahl und beim
  Ersparnis-Potenzial schon dreimal abgelehnt. Stattdessen steht jede Zahl mit
  ihrer Basis: „3 von 4 Läufen", darunter „gezählt über 4 aufgezeichnete Läufe
  seit 30.07.".
- **Keine Aussage über jetzt.** Dass ein Produkt in allen Läufen gescheitert
  ist, heißt nicht, dass es gerade scheitert. Der Screen sagt das ausdrücklich:
  „Was ein Produkt gerade tut, steht hier nicht — das sagt erst der nächste
  Lauf."
- **Keine nächste Laufzeit.** Hier steht, was war. Wann als Nächstes gesucht wird,
  sagt die Anzeige des Workers.
- **Keine Aktion.** Kein Wiederholen, kein Löschen. Ein Lauf ist eine
  vergangene Tatsache — ein zweiter Lauf ist ein anderer Lauf, und einen
  Datensatz zu löschen entfernt den Beleg dafür, dass er stattfand.

## Ein abgebrochener Lauf zeigt keine Nullen

Er hat Arbeit verbraucht, die niemand gezählt hat. Statt der Zahlen steht dort
der Grund: „Der Lauf kam nicht bis zum Ende — was er verbraucht hat, ist nicht
gezählt." Ein noch offener Lauf bekommt einen eigenen Satz, weil „offen" und
„abgebrochen" verschiedene Dinge sind.

Der Satz hieß zuerst „wurde nie beendet“. Seit Dezember 2026 vermerkt auch ein
geordnetes Ende den Lauf als abgebrochen, und den hat jemand beendet.

## Gruppiert wird nach Produkt-ID, angezeigt der neueste Titel

Der Task verlangte ursprünglich Gruppierung nach dem gespeicherten Titel, damit
die Fehler eines gelöschten Produkts zusammenbleiben. Die Prämisse stimmte
nicht: `RunFailure.productId` ist `number`, nie null — die Spalte ist nur
deshalb nullable, weil sie keinen Fremdschlüssel trägt. Die Fehler eines
gelöschten Produkts behalten also ihre ID.

Was sich dagegen ändert, sind **Titel**: Spezifikationen sind seit
`spezifikation-schaerfen` editierbar. Nach Titel zu gruppieren würde die
Historie eines Produkts genau in dem Moment aufspalten, in dem jemand es
umbenannt hat — also meist, während er es ohnehin untersuchte. Angezeigt wird
der zuletzt aufgezeichnete Titel, damit eine Umbenennung durchschlägt.

Ein gelöschtes Produkt wird benannt und **nicht** verlinkt: „Kaffeemühle
Baratza Encore (gelöscht)". Ein Link ins Leere ist eine Sackgasse, die sich als
Angebot ausgibt — dieses Projekt hat davon schon eine repariert.

## Kein Sidebar-Eintrag

Der Weg hinein ist der Statusblock der Seitenleiste, der ohnehin schon sagt,
dass ein Lauf stattgefunden hat, und bisher nirgendwohin führte.

Nach der Benutzung bleibt es dabei: man landet hier, weil in der Seitenleiste
etwas Auffälliges steht, nicht weil man sich vornimmt, Läufe zu lesen. Die
Sidebar-Einträge sind die Hauptflächen des Produkts; dies ist ein
Diagnosewerkzeug. Ein Eintrag ist eine Zeile, falls sich das als falsch
herausstellt.

Der Link erscheint **nicht**, wenn nichts aufgezeichnet ist — von „noch kein
Lauf" auf einen leeren Screen zu verlinken wäre ein Angebot ohne Inhalt.
