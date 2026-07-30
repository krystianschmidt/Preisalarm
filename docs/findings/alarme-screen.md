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

## Was noch offen ist

- Der Screen ist mit **einem** Alarm aus dem Seed gesehen worden, und der hat
  keine gespeicherte Begründung. Der vollständige Zweig — Betrag, Ziel, Delta,
  Einheit — ist durch Tests belegt, aber noch nicht mit echten Daten auf dem
  Bildschirm gewesen. Dafür muss erst ein Lauf real alarmieren, was einen
  `NTFY_TOPIC` voraussetzt.
- Es gibt keine Filterung und keine Paginierung. Bei einem Nutzer und einem
  täglichen Lauf ist die Liste auf Jahre hinaus kurz; beides wäre Bedienung für
  ein Problem, das noch niemand hat.
