# Alarme-Screen: was er absichtlich nicht behauptet

Stand 2026-07-30. Der Screen (`/alarme`) zeigt, was gemeldet wurde. Er ist der
einzige Ort im Projekt, dessen Inhalt ausschließlich Vergangenheit ist — und
genau daraus ergeben sich die Auslassungen unten. Sie sind keine Lücken im Bau,
sondern das Ergebnis.

## Die Grundregel

**Ein Eintrag liest nichts aus der aktuellen Spezifikation außer dem Titel.**

Alles andere kommt aus der `alerts`-Zeile oder aus dem `price_point`, auf den
sie zeigt. Beide sind unveränderlich. Die Spezifikation ist es nicht: der
Schwellenwert wird über `updateThreshold` bearbeitet, und die Menge ist Teil
desselben bearbeitbaren Dokuments.

Vier Werte werden deshalb **beim Auslösen** mitgeschrieben:

| Spalte              | Warum sie nicht rekonstruierbar ist                             |
| ------------------- | --------------------------------------------------------------- |
| `threshold_amount`  | Steht in `spec_json`, wird beim Zielwechsel überschrieben        |
| `threshold_scope`   | Entscheidet, ob der Betrag pro Stück oder pro Satz gilt          |
| `comparison_value`  | Braucht Bundle-Count **und** `quantity`, um daraus zu entstehen  |
| `quantity`          | Bestimmt die Beschriftung — bei Reifen ein Faktor von vier       |

Die ersten beiden waren geplant. Die letzten beiden kamen während der Umsetzung
dazu, weil sich beim Bauen zeigte, dass zwei Spalten die Zahlen retten, aber
ihre Bedeutung weiterhin aus veränderlicher Konfiguration holen. Ein „480 €",
das gestern für vier Reifen galt und heute mit „pro Stück" beschriftet wird,
ist keine halb richtige Anzeige — es ist eine falsche.

**Alle vier oder keine.** Fehlt eines, sagt der Eintrag „Preisziel von damals
nicht aufgezeichnet" und zeigt nur, was der Händler verlangte. Eine teilweise
Ergänzung aus dem heutigen Produkt wäre genau die Unwahrheit, die der Screen
verhindern soll.

Zieht der Nutzer die gemeldete Messung später zurück, bleibt der Eintrag mit
seinen Beträgen stehen und sagt es dazu
([falsche-messung-korrigieren.md](falsche-messung-korrigieren.md)).

Kein Backfill für ältere Zeilen. Abwesend bleibt abwesend — der Seed-Alarm hat
keine dieser Spalten und zeigt den Unbekannt-Zweig ab dem ersten Lauf.

## Was der Screen nicht sagt

- **Nichts über Zustellung.** Die Zeile existiert, weil ntfy die Anfrage
  angenommen hat. Ob ein Gerät erreicht wurde, ist aus diesem Projekt heraus nie
  überprüft worden (siehe [ntfy-zustellung.md](ntfy-zustellung.md)). Es gibt
  deshalb keinen Haken, kein „zugestellt" und kein Feld `delivered`, das jemand
  später als Bestätigung lesen könnte. Genannt wird nur der Kanal.
- **Nichts über das Angebot heute.** Ob der Preis noch gilt, wüsste man nur mit
  einer frischen Suche — also kontingentpflichtiger Quota, ausgegeben von einem
  Screen, den man zum Lesen öffnet. Der Link führt zum Händler; was dort steht,
  steht dort.
- **Keine Verbindung zu „Ziel erreicht".** Das Dashboard verlinkt seinen
  Abschnitt „Zuletzt erreichte Ziele" bewusst **nicht** hierher. Ein erreichtes
  Ziel und eine gesendete Meldung sind verschiedene Tatsachen: ein pausiertes
  Produkt, abgeschaltetes Alarmieren und die Dedup-Regel brechen die
  Entsprechung jeweils für sich. Der Weg hierher führt über die Seitenleiste.

## Korrektur am 2026-07-31: der falsche Blocker

Hier stand: der vollständige Zweig sei „noch nicht mit echten Daten auf dem
Bildschirm gewesen. Dafür muss erst ein Lauf real alarmieren, was einen
`NTFY_TOPIC` voraussetzt."

**Das war falsch.** Senden braucht ein Zugangsdatum; eine `alerts`-Zeile mit
vier Spalten zu schreiben nicht. Der Zweig war vom Seed blockiert, nicht von
einem fehlenden Schlüssel — und ein falscher Grund ist schlimmer als keiner:
keiner lädt zum Nachsehen ein, ein plausibler falscher beendet es. Der Punkt
stand deshalb mehrfach auf der Liste „wartet auf Credentials", obwohl er eine
Seed-Zeile weit entfernt war.

Seit `seed-schwere-zustaende` schreibt der Seed beide Zweige nebeneinander: den
Sony-Alarm ohne aufgezeichnete Begründung (bewusst so belassen, sonst wäre der
Unbekannt-Zweig unerreichbar) und einen Lampen-Alarm mit vollständiger
Vergleichsrechnung. Gesehen am 2026-07-31:

```
Sony       268,99 € / 1 Stück      „Preisziel von damals nicht aufgezeichnet"
LED-Lampen   4,20 € / pro Stück    Ziel 4,50 € pro Stück      −0,30 €
```

## Was noch offen ist

- **Kein Alarm dieses Projekts ist je zugestellt worden.** Das ist der Teil,
  der wirklich einen `NTFY_TOPIC` braucht, und er steht unverändert offen —
  siehe [ntfy-zustellung.md](ntfy-zustellung.md). Der Screen behauptet dazu
  nichts.
- Es gibt keine Filterung und keine Paginierung. Bei einem Nutzer und einem
  täglichen Lauf ist die Liste auf Jahre hinaus kurz; beides wäre Bedienung für
  ein Problem, das noch niemand hat.
