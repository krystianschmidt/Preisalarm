## Context

Bisher gab es einen Anlass für eine Nachricht und eine Regel dagegen, dass sie lästig wird: „nur einmal, bis der Preis wieder über das Ziel steigt“. Beides bleibt der Normalfall. Neu ist, dass man je Produkt mehr hören kann, und dass jede Nachricht in den Tag passt.

## Goals / Non-Goals

**Goals:**

- Man erfährt, was man wissen wollte, und nichts doppelt.
- Schweigen heißt: Es gibt nichts zu melden. Alles andere wird gesagt.
- Ein Produkt hat einen Abschluss.
- Auf dem Handy ist alles so gut bedienbar wie am Rechner.

**Non-Goals:**

- Ein zweiter Weg neben ntfy.
- Nachrichten, die man nachträglich ändern oder zurückholen kann.
- Eine eigene App. Die Seite auf dem Startbildschirm genügt.

## Decisions

### D1: Je Suche höchstens eine Nachricht zu einem Produkt

Ein erreichtes Ziel ist oft auch ein Tiefstpreis und ein neues Angebot. Die Nachricht nennt den wichtigsten Anlass: Ziel, Preissturz, Tiefstpreis, neues Angebot. Der Rest steht als Zeile darunter.

*Verworfen:* **Eine Nachricht je Anlass.** Drei Töne für ein Angebot, und der Nutzer schaltet alle drei ab.

### D2: „Neu“ ist, was heute passt und beim letzten Mal nicht

Jede Suche bringt eine andere Auswahl. „War gestern nicht dabei“ würde dasselbe Angebot immer wieder melden. Also merkt sich jedes Angebot, ob es schon passte. Auch eines, dessen Preis auf das Ziel gefallen ist, ist neu.

Nur eine Suche bringt Neues. Was passt, weil der Nutzer eine Regel geändert oder eine Frage beantwortet hat, hat er vor sich.

Schützt: „Eine Antwort schickt keine Nachricht.“

### D3: Was nicht ankam, bleibt zu melden

Der Vermerk „noch nicht gemeldet“ geht erst weg, wenn ntfy die Nachricht angenommen hat. Dasselbe gilt für den Hinweis auf Stillstand. Eine eigene Wiederholung gibt es nicht, die nächste Suche holt es nach.

### D4: Ein Tiefstpreis braucht Vergangenheit

Am zweiten Tag ist jeder zweite Preis der niedrigste aller Zeiten. Verglichen wird deshalb erst nach fünf Tagen und fünf Suchen. „Üblich“ ist der mittlere Preis der letzten dreißig Tage, weil ein einzelner Ausreißer ihn nicht bewegt. Ein neuer Tiefstpreis muss zwei Prozent unter dem alten liegen. Alle vier Zahlen sind gewählt und nicht gemessen.

### D5: Die Ruhezeit hält ntfy ein

Die Nachricht geht sofort hinaus und trägt den Zeitpunkt mit, zu dem sie ankommen soll. Der Worker muss dafür nicht wach bleiben, und ein Neustart verliert nichts.

*Verworfen:* **Selbst warten.** Das wäre eine zweite Warteschlange, die jeden Neustart überstehen muss. Der Preis dafür: Was am Abend zurückgehalten wurde, kommt am Morgen, auch wenn das Angebot inzwischen weg ist.

### D6: Stillstand meldet sich einmal je Ursache

Keine Suchen mehr, Schlüssel abgelehnt, keine Antwort. Beim letzten wird eine Suche abgewartet, denn ein einzelner Ausfall ist meist das Netz. Wer von Hand sucht, sieht die Antwort und bekommt keine Nachricht. Die erste Suche, die gelingt, erledigt den Hinweis.

Schützt: „Schweigen heißt, es gibt nichts zu melden.“

### D7: „Gekauft“ ist ein Zustand, kein Löschen

Der Verlauf ist gemessen und nicht wiederzubeschaffen. Gekauftes wird nicht mehr gesucht, fragt nichts und zählt auf der Startseite nicht mit. Der Dialog fragt nach Preis und Händler und ist keine Rückfrage; beides darf leer bleiben. Zurück geht es mit „Weiter beobachten“, dann war es kein Kauf und die Notiz ist weg.

### D8: Auf der Startseite steht, was neu ist, nicht was gestiegen ist

„Preis gestiegen“ stand bisher unter dem, was Aufmerksamkeit braucht. Dagegen kann niemand etwas tun. Dort steht jetzt nur noch, was ohne den Nutzer nicht weitergeht. Was sich bewegt hat, steht unter Neuigkeiten, Gutes zuerst.

Verglichen wird mit dem Stand vor einem Tag oder nach der vorletzten Suche, falls die länger her ist. Ein Produkt, das einmal die Woche gesucht wird, hat einmal die Woche Neuigkeiten.

### D9: Die Adresse der App kennt nur der Nutzer

Der Worker weiß nicht, unter welcher Adresse das Handy die App erreicht. Also wird die übernommen, unter der die Einstellungen gerade offen sind. Eine, die jedes Gerät für sich selbst hält, wird abgelehnt: `localhost` führt auf dem Handy ins Leere.

*Verworfen:* **Aus `APP_ORIGINS` lesen.** Die Liste kennt nur die App, nicht der Worker, und sie sagt nicht, welcher Eintrag auf dem Handy gilt.

### D10: Die Tabelle enthält auch, was nicht zählt

Jede Messung ist eine Zeile, mit „zählt: nein“ und dem Grund, wo es so ist. Wer selbst rechnet, kann nur weglassen, was er sieht.

Die Adresse der Datei ist neben der Zustandsprüfung die einzige, die keine Seite liefert. Lesen darf sie, wer auch die Seite lesen darf.

## Risks / Trade-offs

- **„Bei jedem neuen Angebot“ kann viel sein**, vor allem ohne Ziel. Vier werden genannt, der Rest gezählt, und je Suche kommt eine Nachricht.
- **Der Knopf verrät ntfy die Adresse der App.** Er ist aus, und der Schalter sagt es vorher.
- **Wie eine zurückgehaltene Nachricht auf dem Handy ankommt**, ist nach der Anleitung von ntfy gebaut und noch nicht gesehen.
