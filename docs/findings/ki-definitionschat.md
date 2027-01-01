# KI-Definitionschat — was geprüft ist und was nicht

Stand: 2027-01-01. Ursprünglich vom 2026-07-29, Change `ki-definitionschat`;
überarbeitet nach dem [Audit](audit-2026-12-30.md), das ihn als nicht
benutzbar erkannt hat.

## Das erste echte Gespräch (2026-12-31)

Im Browser geführt, mit `claude-opus-5-5`, von „Ich suche Winterreifen für mein
Auto“ bis zum angelegten Produkt.

| Zug | Was geschah |
|---|---|
| 1 bis 3 | je eine Frage: Größe, Stückzahl, ob nur diese Marken gelten |
| 4 | vollständige Spezifikation, von der eigenen Prüfung angenommen |
| 5 | „höchstens 450 statt 480 €“: neue Spezifikation, sonst unverändert |

- **Das abgeleitete Werkzeug-Schema wird angenommen.** Das war die offene Frage,
  die kein Test hier beantworten konnte.
- Das Modell antwortete jedes Mal über ein Werkzeug, nie nur mit Text.
- Es schrieb von sich aus eine Suchanfrage je Marke. Inzwischen steht das auch in
  seinem Auftrag, denn eine Suche ohne Marke findet
  [fast nur andere](serpapi-response.md). In einem weiteren Aufruf mit sieben
  Marken bei höchstens fünf Suchanfragen fragte es, wie es aufteilen soll.
- **Kosten: rund 0,10 US-Dollar** für die fünf Züge, 16 554 Token hinein und
  1 680 heraus. Eine Antwort brauchte 2 bis 6 Sekunden.
- Der Schlüssel stand danach auf keiner Seite, in keinem Log und nicht in der
  Datenbank.

Im Betrieb sind am 01.01.2027 mehrere Produkte so entstanden, zusammen für 0,29
US-Dollar nach der Preisliste. Ohne eigene Angabe läuft dort `claude-opus-5-6`.

- Jede Beschreibung war gültig und wurde übernommen.
- Eine war zu weit: Gesucht war ein ganzes Gerät mit einem von mehreren Bauteilen, und
  verlangt wurden nur die Bauteile. Das [Bauteil allein](weitere-quellen.md) wurde
  prompt gemeldet. Jetzt steht im Auftrag, dass die Sache selbst verlangt werden muss,
  und ein Eintrag darf dafür mehrere Möglichkeiten nennen.

## Das heutige Schema (2027-01-01)

Seit dem ersten Gespräch sind Quellen, Qualität, Maße und weitere Regeln für den
Titel dazugekommen. Ausprobiert mit `claude-haiku-5-5`, aus einem Skript statt im
Browser: drei Wünsche, fünf Antworten, zusammen ein halber US-Cent.

- **Das Schema wird angenommen**, und alle vier Beschreibungen waren auf Anhieb
  gültig. Für `claude-opus-5-6` ist nur die Form der Anfrage geprüft, mit der
  kostenlosen Zählung: 4 791 Token.
- Beim Kühlschrank fragte es nach dem Preis. „Doch lieber höchstens 450 € und nur
  neu“ änderte danach Ziel, Zustand und Quellen und ließ die Regeln stehen.
- Kopfhörer und vier Reifen beschrieb es ohne Rückfrage.

Diese Beschreibungen gegen die [aufgezeichneten Antworten](serpapi-response.md):

| | passt | wird gefragt | fällt weg |
|---|---|---|---|
| Kopfhörer, 40 Angebote | 23 | 0 | 17: gebraucht, fremde Währung, ein Lockpreis |
| Reifen nach Marke, 40 Angebote | 6 | 10 | 24 |

Zu Unrecht fiel dabei ein Winterreifen weg, der sich nur „TS830P“ nennt: Das Modell
hatte „Winter“ im Titel verlangt. Lockerer wäre schlechter, denn ein Sommerreifen
sagt im Titel auch nicht, dass er einer ist.

## Was vorher nicht funktionieren konnte

Der Chat wäre an seiner ersten echten Rückfrage gescheitert, aus zwei
voneinander unabhängigen Gründen:

- **Eine Werkzeugfrage verlangt eine Werkzeugantwort.** Stellt das Modell eine
  Frage über `ask_clarifying_question`, muss die nächste Nachricht ein
  `tool_result` zu genau diesem Aufruf enthalten. Gesendet wurde gewöhnlicher
  Text; der Anbieter weist ein solches Gespräch zurück.
- **Die Werkzeugwahl lässt sich nicht mehr erzwingen.** `tool_choice: any`
  beantworten die
  [aktuellen Modelle](https://platform.claude.com/docs/en/api/migration-2026-10-21)
  mit Status 400.

Beides blieb unbemerkt, weil die Attrappe der Tests jeden Verlauf annahm. Die
Lehre für jede weitere Attrappe: Sie muss ablehnen, was der echte Dienst
ablehnt, sonst prüft sie nur, dass etwas gesendet wird.

## Wie es jetzt arbeitet

- **Nur `save_product_spec` beendet das Gespräch.** Antwortet das Modell in
  gewöhnlichem Text, ist das eine Aussage an den Nutzer und kein Fehler.
- **Ein Vorschlag verfällt, sobald der Nutzer weiterschreibt.** Sonst ließe
  sich eine Spezifikation anlegen, der er gerade widersprochen hat.
- **Eine abgeschnittene Antwort wird nicht verwendet**, auch wenn der
  Werkzeugaufruf darin noch lesbar ist. Ihr fehlen womöglich die letzten Felder.
- **Der Verlauf wird nur verlängert, nie umgeschrieben.** Die Denkschritte des
  Modells darin gelten nur zu genau dem Gespräch, in dem sie entstanden sind.
- Modell ist `claude-opus-5-6`, wählbar über `ANTHROPIC_MODEL`. Es setzt voraus,
  dass die Organisation bei Anthropic eine Aufbewahrung von 30 Tagen erlaubt.
  Wo das nicht gilt, `claude-opus-5-5` eintragen.

## Geprüft ✓

### Der Schlüssel erreicht den Browser nicht

Das ist die sicherheitsrelevante Behauptung, und sie ist nachgemessen. Nach
`pnpm build` über alle ausgelieferten Dateien in `.next/static`, zuletzt am
2026-12-30:

```
@anthropic-ai            0 Datei(en)
x-api-key                0 Datei(en)
anthropic-version        0 Datei(en)
AnthropicError           0 Datei(en)
```

Der **Name** `ANTHROPIC_API_KEY` kommt vor: Er steht im Hinweistext, der sagt,
dass der Schlüssel fehlt. Ein Suchmuster, das auf die eigene Fehlermeldung
passt, ist kein Befund.

### Die Absicherung dessen, was das Modell erzeugt

- **Ein Pflichtmerkmal, das niemand prüfen kann, wird abgelehnt und benannt** —
  der unbekannte Schlüssel ebenso wie der unlesbare Wert zu einem bekannten.
  Beides würde *jedes* Angebot in die Prüfung schicken, und keine Antwort dort
  hilft, weil die Spezifikation das Unprüfbare ist.
- Optionale Merkmale bleiben frei — sie entscheiden keinen Treffer.
- Mehr als 5 Suchanfragen werden abgelehnt, nicht gekürzt. Stilles Kürzen
  ergäbe eine Spezifikation, der niemand zugestimmt hat.
- Nichts wird repariert: Eine abgelehnte Spezifikation wird mit dem Grund
  gezeigt, und das Modell erfährt ihn beim nächsten Zug.
- Dieselben Regeln gelten für das Formular
  ([spec-guard.ts](../../src/lib/spec-guard.ts)).

### Anlegen ist transaktional

Das Preisziel steht doppelt — in `spec_json` und in den gehobenen Spalten, die
Worker und Liste lesen. Beides in einer Transaktion, mit Test, dass beide
dasselbe sagen.

### Die Bedienung im Browser

Am 2026-12-30 gegen eine Attrappe durchgespielt, in Produktions- und
Entwicklungsbuild: Frage, Antwort, Ablehnung mit Grund, neuer Vorschlag,
Anlegen; dazu ein Ausfall des Anbieters, nach dem das Gespräch weitergeht.

## Nicht geprüft ✗

- **Eine Ablehnung oder eine abgeschnittene Antwort des echten Anbieters.**
  Beides ist behandelt und nur gegen die Attrappe geprüft.
- **Ein zurückgewiesener Vorschlag im echten Gespräch.** Beide Spezifikationen
  waren auf Anhieb gültig.

## Bewusst abgewichen

### Kein progressives Ausfüllen des Spec-Panels

Das Mockup (Abschnitt 4.3) zeigt Felder, die sich **während** des Gesprächs
nach und nach füllen. Der Zwei-Werkzeug-Entwurf funktioniert nicht so: Das
Modell stellt entweder *eine* Frage oder liefert eine *vollständige*
Spezifikation. Es gibt keinen halbgefüllten Zwischenzustand.

Statt einen Fortschritt vorzutäuschen, listet das Panel die Felder und
markiert sie „noch offen“, bis eine Spezifikation vorliegt.

### Kein `strict` bei den Werkzeugen

Die Option lässt den Anbieter das Schema erzwingen. Ersetzen würde sie die
eigene Prüfung nicht, denn dass ein Merkmal lesbar ist oder eine Marke zur
Markenpflicht fehlt, drückt kein JSON-Schema aus.

### Kein Ausweichen auf ein anderes Modell

Der Anbieter kann eine abgelehnte Anfrage selbst auf einem anderen Modell
wiederholen. Nicht übernommen: Es ist eine Beta-Funktion und ohne Schlüssel
nicht prüfbar.

Behandelt wird stattdessen `stop_reason: "refusal"` — **bevor** `content`
gelesen wird, weil eine abgelehnte Anfrage mit Status 200 und leerem Inhalt
kommt. Für einen Chat, der Einkaufs-Spezifikationen definiert, heißt eine
Ablehnung „formuliere es neu“, nicht „Vorgang verloren“.
