# Stückzahl im Titel: was Händler wirklich schreiben

Stand: 2027-01-01, aus drei [echten Antworten](serpapi-response.md) mit 120
Angeboten. Gelesen wird die Stückzahl in
[unit.ts](../../src/lib/price/unit.ts).

## Was vorkam

| Schreibweise | Wie oft | Gelesen als |
|---|---|---|
| `4x …` | 7 | 4 |
| `2 x …`, `2 X …` | 6 | 2 |
| `1x …` | 2 | 1 |
| `2 Winterreifen …` | 2 | 2 |
| `4 Winterreifen …` | 1 | 4 |
| `3 Stück` | 1 | 3 |
| `2-er Satz` | 1 | 2 |
| `Doppelpack` | 1 | 2 |
| `25x … mit Logo bedrucken` | 3 | 25, bei mehreren gesuchten Stücken unklar |
| keine Angabe | 96 | siehe unten |

„4er Satz“, „Reifensatz“ und „x4“ kamen in keinem Titel vor. Die Regeln dafür
beruhen weiter auf ausgedachten Beispielen.

| Suche | Stückzahl klar | unklar |
|---|---|---|
| Winterreifen 205/55 R16 Continental | 20 | 20 |
| Winterreifen 205/55 R16 | 0 | 40 |
| Sony WH-1000XM5 | 40 | 0 |

Beim Kopfhörer ist die Stückzahl nie eine Frage: Wer einen sucht, bekommt ohne
Angabe einen und bezahlt sonst die ganze Packung, egal wie viele darin sind. Bei
vier Reifen weiß das Programm dagegen nicht, ob der Preis für einen
oder für alle gilt, und fragt.

## Ohne Angabe meint der Händler einen Reifen

Von den 60 Reifen-Angeboten ohne Stückzahl kosten 54 zwischen 46 und 237 €, also
so viel wie ein einzelner neuer Reifen. Die übrigen sechs sind vier Radsätze auf
Felgen ab 629 € bei eBay und zwei gebrauchte Angebote, eines davon ein Paar
(„Nr.2 Winterreifen“).

**Diese Regelmäßigkeit wird bisher nicht genutzt, und das ist eine offene
Entscheidung.** Würde ein Titel ohne Angabe als ein Stück gelesen,

- fielen bei den Reifen 5 von 14 Fragen je Suche weg;
- gäbe es keinen falschen Alarm: Ein Satz ohne Angabe sähe viermal zu teuer aus,
  nie zu billig;
- bliebe dafür ein günstiger Satz unbemerkt, dessen Titel die Zahl verschweigt.
  Heute wird danach gefragt.

Der Grundsatz dieses Programms ist, im Zweifel zu fragen. Davon abzuweichen
entscheidet der Nutzer.
