# Der Seed erreicht jetzt die schweren Zustände

Stand 2026-07-31. Komponenten sind von der Abdeckungsmessung ausgenommen, weil
`pnpm build` und ein Durchlauf gegen die Seed-Datenbank sie abdecken sollen.
Diese Begründung war nur so stark wie der Seed, und der erzeugte die leichte
Hälfte des Systems.

Fünf Zustände sind dazugekommen, jeder mit einem Zweig auf einem Screen:

| Zustand | Wo er zu sehen ist |
|---|---|
| Ziel **pro Stück** (LED-Lampen, 6 Stk) | jede Preisdarstellung — die Faktor-sechs-Falle |
| Produkt **ohne Ziel** (Kaffeemühle) | Dashboard-Summe, Detail-KPIs, Alarm-Karte |
| `alertsEnabled: false` bei **aktivem** Produkt | Detail-Alarm-Karte, die asymmetrische Unterdrückung |
| Alarm **mit** vollständiger Vergleichsrechnung | `/alarme`, neben dem Alarm ohne |
| **Abgebrochener** Lauf | Seitenleiste, schlechtester Ton |

## Was der erste Durchlauf sofort fand

Ein Rendering-Defekt: die Ziel-Spalte der Produktliste zeigte Beträge ohne
Einheit, direkt neben einem Ist-Preis, der seine trug. Er bekam einen eigenen
Change — siehe [preisziel-ohne-einheit.md](preisziel-ohne-einheit.md). Genau
dafür war die Regel da, bei einem schlecht rendernden Zustand anzuhalten statt
ihn nebenbei zu reparieren.

Damit ist die Ausschluss-Begründung erstmals belastbar: sie wurde geprüft,
indem der Durchlauf etwas fand.

## Zwei Fehler in dieser Arbeit selbst

- **Die neuen Produkte hatten keine `matches`-Zeilen.** Ihre Angebote
  rendern dadurch als „prüfungsbedürftig", während die älteren Produkte
  bestätigte Angebote zeigen. Das ist Rauschen in genau dem Durchlauf, für den
  die Produkte da sind. Nachgetragen.
- **Die Zusammenfassung zählte zehn Preispunkte zu wenig.** Sie addierte zwei
  Konstanten-Arrays statt die Tabelle zu zählen, und die zwei Angebote mit
  ungeklärter Einheit tauchten nie auf. Jetzt aus der Datenbank gezählt — eine
  Zusammenfassung, die still untertreibt, ist dieselbe Form, die dieses Projekt
  beim Suchverbrauch und bei der Abdeckungszahl schon zweimal abgelehnt hat.

## Was nicht erreicht wurde

**Die Detailseite sagt nicht „kein Ziel", sie sagt „—".** Für ein Produkt, das
bewusst ohne Preisziel verfolgt wird, zeigt die KPI-Zeile denselben
Gedankenstrich wie für einen unbekannten Wert. Die Information ist da — die
Alarm-Karte darunter hat ein leeres Zielfeld und bietet korrekt kein „Ziel
entfernen" an —, aber aus der KPI-Zeile allein lässt sich „nicht gesetzt" nicht
von „unbekannt" unterscheiden.

Bewusst nicht hier repariert: derselbe Grund, aus dem der Einheiten-Defekt
einen eigenen Change bekam. Es ist kein falscher Wert, sondern eine Wortwahl,
die zwei verschiedene Sachverhalte gleich aussehen lässt — schwächer als der
Einheiten-Defekt, aber dieselbe Klasse.

## Der abgebrochene Lauf: warum er nicht der neueste ist

Im festgeschriebenen Seed liegt er einen Tag vor dem abgeschlossenen. Die
Seitenleiste zeigt daher täglich „1 Fehler in diesem Lauf" — den Zustand, der
im echten Betrieb auftritt, wenn ein Schlüssel fehlt.

Der Abbruch-Zweig wurde trotzdem gesehen: der Datensatz wurde in der
Entwicklungsdatenbank kurzzeitig nach vorn gezogen, die Seitenleiste las „Lauf
abgebrochen" mit `bg-bad`, danach wurde neu geseedet. Die Reihenfolge
abgebrochen-dann-wieder-gelaufen ist außerdem die gewöhnliche.
