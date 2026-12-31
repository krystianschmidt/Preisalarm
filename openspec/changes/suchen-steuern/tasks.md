Kein Schritt hier gibt Suchen, Tokens oder echte Nachrichten aus. Ausprobiert wurde mit aufgezeichneten Antworten.

## 1. Aufträge

- [x] 1.1 Tabelle `jobs` mit Anfrage, Beginn, Ende, Ausgang und Lauf. Derselbe Auftrag steht nicht zweimal an.
- [x] 1.2 Der Worker arbeitet Aufträge und geplante Läufe nacheinander ab. Was nach einem Abbruch liegen blieb, wird beim Start beantwortet.
- [x] 1.3 „Jetzt suchen“ je Produkt und für alle, mit Zahl der Suchen und Ergebnis. Ein neues Produkt wird sofort gesucht.

## 2. Suchplan

- [x] 2.1 Uhrzeiten als Einstellung, Vorgabe aus der Umgebung. Der Worker übernimmt eine Änderung ohne Neustart.
- [x] 2.2 Abstand je Produkt, gerechnet nach Kalendertagen in der Zeitzone des Workers.
- [x] 2.3 Verbrauch im Monat, bevor gespeichert wird.

## 3. Auskunft

- [x] 3.1 Lebenszeichen, Tätigkeit und nächste Suche in `worker_status`.
- [x] 3.2 Kontingent vom Anbieter, beim Start, nach jedem Lauf und alle sechs Stunden.
- [x] 3.3 Testnachricht über denselben Weg wie ein Alarm.

## 4. Handy

- [x] 4.1 Menü unten, Zustand des Workers oben.
- [x] 4.2 Jede Seite bei 390 Pixeln Breite gemessen: keine ist breiter.

## 5. Beschreiben

- [x] 5.1 CLAUDE.md, README, `.env.example` und Befunde nachziehen.
