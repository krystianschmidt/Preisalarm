# Falsche Messung korrigieren: was geprüft wurde und womit

Stand 2026-12-30. Ein Preis, den der Filter falsch zugeordnet hat, lässt sich in
der Angebotsliste zurückziehen („Falsche Messung?“) und wieder zählen.

> **Keine echte Fehlmessung lag zugrunde.** Alle Zustände stammen aus dem Seed.
> Ob die vier Gründe die Fehler treffen, die an echten Händlertiteln entstehen,
> weiß noch niemand.

## Markiert, nie gelöscht

Ein Alarm verweist auf den Preispunkt, den er gemeldet hat, und die Datenbank
löscht ihn mit diesem zusammen. Eine falsche Messung zu löschen hieße, den
Beleg zu löschen, dass eine Nachricht hinausging. Deshalb trägt die Zeile eine
Markierung mit Zeitpunkt und Grund und bleibt sonst, wie sie war.

Jede Zahl liest den Verlauf ohne markierte Messungen, und zwar an einer Stelle
([queries.ts](../../src/db/queries.ts)). Eine Kennzahl, die sie weiter mitzählt,
wäre schlechter als gar keine Korrektur.

## Zurückziehen ist nicht Ablehnen

| | Messung zurückziehen | Angebot ablehnen |
|---|---|---|
| Wo | Angebotsliste des Produkts | Review |
| Was es sagt | Diese eine Zahl war falsch | Dieses Angebot ist nie das Produkt |
| Nächster Lauf | misst das Angebot wieder | übergeht es |

Taucht derselbe Irrtum bei jedem Lauf wieder auf, hilft deshalb nicht das
Zurückziehen, sondern eine schärfere Spezifikation.

## Was der Durchlauf gezeigt hat

Im Browser gegen die Seed-Datenbank, an zwei Produkten mit gesendetem Alarm:

| | vorher | zurückgezogen |
|---|---|---|
| Kopfhörer, bester Preis | 268,99 € vom 30.12. | 274,50 € vom 29.12. |
| Kopfhörer, Abstand zum Ziel | −3,6 % | −1,6 % |
| LED-Lampen, bester Preis | 5,49 € pro Stück | 5,75 € pro Stück |
| Dashboard, Ersparnis-Potenzial | 38,34 € | 39,90 € |

- Produktliste, Detailansicht und Dashboard bewegen sich gemeinsam.
- Der Eintrag unter „Alarme“ behält seine Beträge und sagt dazu „Messung später
  verworfen: Falsches Produkt“.
- Nach „Wieder zählen“ steht auf jedem der fünf verglichenen Screens Zeichen
  für Zeichen dasselbe wie vorher.
- Ein Produkt, dessen einzige Messung zurückgezogen ist, liest sich nicht als
  „noch nicht gesucht“.

## Was offen bleibt

- **Kein Lauf danach.** Dass der nächste Lauf das Angebot wieder misst und der
  Alarm ohne die zurückgezogene Messung entscheidet, ist in Tests belegt, nicht
  mit einem echten Suchergebnis.
- **Ein Alarm lässt sich nicht zurückrufen.** Die Nachricht ist angekommen, der
  Eintrag bleibt.
