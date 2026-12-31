# Falsche Messung korrigieren: was geprüft wurde und womit

Stand 2026-12-31. In der Angebotsliste eines Produkts steht neben jedem gezählten
Preis „Passt nicht?“. Dahinter liegen zwei Antworten, und beide lassen sich
zurücknehmen.

## Zwei Antworten für zwei Irrtümer

| | Angebot ausschließen | Messung verwerfen |
|---|---|---|
| Was es sagt | Dieses Angebot ist nie das Produkt | Diese eine Zahl war falsch |
| Frühere Preise des Angebots | zählen alle nicht mehr | zählen weiter |
| Nächster Lauf | übergeht es | misst es wieder |
| Geänderte Vorgaben | es bleibt ausgeschlossen | die Messung bleibt verworfen |
| Zurück | „Wieder zählen“ lässt es wieder zu | „Wieder zählen“ |

Die erste Fassung kannte nur die zweite Antwort und riet, bei wiederkehrenden
Irrtümern die Spezifikation zu schärfen. **Der erste echte Fehlgriff hat das
widerlegt.** Unter den Kopfhörern war einer für 159,99 €, im Titel „Ohrpolster
NEU“ und nirgends das Wort „gebraucht“. Er wurde bester Preis und löste einen
Alarm aus. Keine Regel hätte ihn erkannt, und eine verworfene Messung wäre am
nächsten Morgen wiedergekommen.

Ein Angebot ohne Link lässt sich nicht ausschließen. Es gibt nichts, woran es
sich wiedererkennen ließe.

## Markiert, nie gelöscht

Ein Alarm verweist auf den Preispunkt, den er gemeldet hat, und die Datenbank
löscht ihn mit diesem zusammen. Eine falsche Messung zu löschen hieße, den
Beleg zu löschen, dass eine Nachricht hinausging. Deshalb trägt die Zeile eine
Markierung mit Zeitpunkt und Grund und bleibt sonst, wie sie war.

Jede Zahl liest den Verlauf ohne markierte Messungen, und zwar an einer Stelle
([queries.ts](../../src/db/queries.ts)). Eine Kennzahl, die sie weiter mitzählt,
wäre schlechter als gar keine Korrektur.

## Was der Durchlauf gezeigt hat

**Ausschließen, mit den echten Antworten vom 31.12.** Zwei Läufe des gebündelten
Workers gegen die gespeicherten Antworten, dazwischen das Angebot ausgeschlossen:

| | Bester Preis | Alarm |
|---|---|---|
| Erster Lauf | 159,99 € (das falsche Angebot) | 159,99 € |
| Nach „Angebot ausschließen“ | 168,00 € | – |
| Zweiter Lauf | 168,00 € | 168,00 € |

Das ausgeschlossene Angebot kam im zweiten Lauf nicht wieder. Im Browser ist
derselbe Schritt gesondert durchgespielt: „Rückgängig“ und „Wieder zählen“
stellen jede Zahl wieder her.

**Verwerfen, gegen die Seed-Datenbank** (2026-12-30), an zwei Produkten mit
gesendetem Alarm:

| | vorher | verworfen |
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
- Ein Produkt, dessen einzige Messung verworfen ist, liest sich nicht als „noch
  nicht gesucht“.

## Was offen bleibt

- **Ein Alarm lässt sich nicht zurückrufen.** Die Nachricht ist angekommen, der
  Eintrag bleibt.
- **Ob die vier Gründe zum Verwerfen treffen**, weiß noch niemand. Der einzige
  echte Fehlgriff bisher war ein Fall für das Ausschließen.
