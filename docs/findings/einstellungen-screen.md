# Einstellungen: was man dort ändert und was dort nie steht

Stand 2027-01-01. `/einstellungen` hat sechs Teile: Suchplan, übrige Suchen,
KI-Hilfe, Benachrichtigung, Zugangsdaten und Betriebswerte. Bis Ende 2026 war die
Seite nur lesend.

## Der Suchplan

Ein bis vier Uhrzeiten am Tag, in der Zeitzone des Workers. Gespeichert wird er in
der Datenbank (`settings`, Schlüssel `schedule`), und der Worker übernimmt ihn
innerhalb von zwei Sekunden ohne Neustart. Solange nichts gespeichert ist, gilt
`WORKER_SCHEDULE`. Steht dort etwas, das sich nicht als Uhrzeiten lesen lässt, etwa
`*/20 * * * *`, sagt die Seite das, und Speichern ersetzt es.

Vor dem Speichern steht dort, wie viele Suchen der Plan im Monat braucht, und ob
das reicht. Gerechnet wird mit den aktiven Produkten, ihren Suchanfragen und ihrem
eigenen Abstand.

## Übrige Suchen

Die Zahl kommt vom Anbieter (`https://serpapi.com/account.json`). Die Auskunft ist
kostenlos und zählt nicht. Der Worker holt sie beim Start, nach jedem Lauf und alle
sechs Stunden.

**Die Antwort enthält auch den Schlüssel und die E-Mail-Adresse des Kontos.**
Übernommen werden nur übrige Suchen, Grenze und Tag der Erneuerung, und nichts
davon wird protokolliert ([account.ts](../../src/lib/search/account.ts)).

Vorher stand hier die Summe der eigenen Läufe, ausdrücklich als Untergrenze und
ohne Rest: Suchen von anderswo fehlten darin, und wann sich das Kontingent
erneuert, wusste niemand.

## Benachrichtigung

**Ruhezeit.** Aus, bis man sie einschaltet, dann 22 bis 7 Uhr in der Zeitzone des
Workers. Die Nachricht geht sofort an ntfy und trägt den Zeitpunkt mit, zu dem sie
ankommen soll. Der Worker muss dafür nicht warten, und ein Neustart verliert nichts.
Was einmal dort liegt, lässt sich nicht zurückholen: Wer die Ruhezeit ausschaltet,
bekommt die Nachricht trotzdem erst am Morgen.

**Knopf zu dieser Seite.** Der Worker weiß nicht, unter welcher Adresse das Handy
die App erreicht. Der Schalter übernimmt die, unter der die Seite gerade offen ist,
und zeigt sie an. Adressen, die jedes Gerät für sich selbst hält, werden abgelehnt.
Die Adresse geht mit jeder Nachricht über den Server von ntfy, deshalb steht das
vor dem Einschalten dabei. Ein Pfad wird nicht gespeichert.

**Testnachricht.** Der Knopf bittet den Worker um eine Nachricht auf demselben Weg
wie ein Alarm, mit demselben Knopf darin und ohne Ruhezeit. Die Seite sagt, ob ntfy
sie angenommen hat. Ob sie auf dem Handy ankommt und wohin sie führt, sieht man nur
dort.

Eine Testsuche gibt es nicht. „Jetzt suchen“ auf einem Produkt beantwortet dieselbe
Frage und liefert Preise.

## Kein Wert, keine Maske, kein Namensrest

Strenger als üblich, und der Grund ist projektspezifisch: Das ntfy-Topic **ist** die
einzige Zugangskontrolle, die ntfy hat. Wer es kennt, liest jeden Preisalarm. Vier
Zeichen eines selbst gewählten Topics verengen eine Vermutung erheblich, und eine
Seite reicht sie jedem weiter, der hinschaut.

Geprüft am 2026-07-30 mit gepflanzten Werten, in zwei Stufen:

1. `.next/static` nach Wert, Namensrest und Marker durchsucht: 0 Treffer.
2. Die **ausgelieferte Antwort** (35 813 Bytes, mit den Daten neben dem HTML) nach
   denselben Mustern durchsucht: 0 Treffer.

Stufe 2 ist die eigentliche Prüfung. Eine Server-Seite schickt ihr View-Modell an
den Browser mit, und eine Suche nur in den statischen Dateien erfasst das nicht.

**Eingeben lassen sich Zugangsdaten hier nicht.** Dafür müsste die App sie über eine
Anfrage annehmen und auf die Platte schreiben, und bei ihr meldet sich niemand an.

## Was die Seite nicht weiß

- **„Hinterlegt“ ist nicht „funktioniert“.** Ein abgelaufener Schlüssel ist gesetzt.
  Ob er trägt, zeigt die nächste Suche oder die Testnachricht.
- **Im Container kennt die App den SerpApi-Schlüssel und das Topic gar nicht**, nur
  die Auskunft, ob der Worker sie hat.
