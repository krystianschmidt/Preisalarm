# Worker im Betrieb — was geprüft ist und was nicht

Stand: 2026-07-28, zuletzt überarbeitet 2027-01-01.

## Geprüft ✓

### Zwei Prozesse auf einer SQLite-Datei

Das war der eigentliche Test. WAL und `busy_timeout` wurden im allerersten
Datenbank-Change genau dafür konfiguriert — und bis hierher nur mit **zwei
Verbindungen innerhalb eines Prozesses** geprüft.

Durchgeführt: `next dev` und der Worker gleichzeitig, Zeitplan auf jede Minute,
währenddessen wiederholte Seitenaufrufe.

```
dev ready               ✓
Worker-Lauf planmäßig   ✓ (4 Suchen versucht)
GET /produkte           200 · 200 · 200
"database is locked"    nirgends
```

Die Konfiguration von damals trägt.

### Lauf ohne SerpApi-Key

`pnpm worker:once` ohne Key: Der Worker startet mit deutlicher Warnung, führt
den Lauf durch, meldet **pro Anfrage einen Fehler mit Produkt und Suchbegriff**
und beendet sich mit Status 1. Kein Absturz, keine stille Niederlage.

Die Fehler-Isolierung der Pipeline funktioniert also im Betrieb — und der
Bericht macht sie sichtbar, was ihr eigentlicher Zweck ist.

### Dabei gefunden und behoben

Die Zeile „Gesucht wurde, gefunden nichts — das ist ein Ergebnis, kein Ausfall"
erschien **direkt über vier Fehlern**. Sie sagte dem Leser das Gegenteil dessen,
was zwei Zeilen später stand. Erscheint jetzt nur noch, wenn tatsächlich nichts
schiefging; mit Test abgesichert.

### Zwei Worker auf derselben Datenbank

Ein Scheduled Worker hielt eine leere temporäre Datenbank mit einem weit in
der Zukunft liegenden Zeitplan. Ein zweiter Scheduled Worker und ein
`worker:once` wurden nacheinander gestartet. Beide endeten mit Status 1 und der
Meldung, dass ein anderer Worker diese Datenbank verwendet.

Vor und nach beiden Versuchen standen `runs=0` und `run_failures=0`; die
Contender haben also weder Recovery noch Pipeline erreicht. Nach einem harten
Ende des Owners übernahm ein neuer One-shot-Worker dessen verwaisten Besitz,
lief mit `Suchen verbraucht: 0` durch und gab ihn frei. Ein zweiter sauberer
One-shot-Lauf konnte unmittelbar wieder übernehmen und hinterließ ebenfalls
keine Besitzerzeile.

Die Abgrenzung ist bewusst **eine Maschine, eine SQLite-Datei**. Die Sperre
liegt neben der Datenbank ([worker-sperre.md](worker-sperre.md)); mehrere
Rechner an einer Netzwerkfreigabe werden nicht koordiniert.

### Beenden während eines Laufs

Bis Dezember 2026 beendete das erste Signal den Prozess sofort, mitten im
Produkt, obwohl die Anleitung das Gegenteil versprach. Preise konnten so
gespeichert sein, ohne dass je über den Alarm entschieden wurde.

Geprüft gegen eine lokale Suche, mit im Prozess ausgelösten Signalen:

| Signal | Ausgabe | Folge |
|---|---|---|
| Erstes, während eines Laufs | „Beende nach dem laufenden Produkt. Noch einmal Strg+C beendet sofort.“ | Das Produkt wird fertig, der Lauf als abgebrochen vermerkt |
| Zweites | „Sofort beendet.“ | Der Lauf bleibt offen, bis der nächste Start ihn vermerkt |
| Erstes, ohne Lauf | „Beendet.“ | Ende mit Status 0 |

### Strg+C unter Windows (2026-12-31)

Lange offen, weil es als von außen nicht auslösbar galt: `kill -INT` aus Git Bash
erreicht unter Windows keinen Node-Prozess. Windows selbst kann den Tastendruck
aber an eine fremde Konsole schicken (`GenerateConsoleCtrlEvent`). So gemessen
endet der wartende Worker nach 0,2 Sekunden mit „Beendet.“, mit `pnpm worker`
gestartet nach 0,4. Kein Prozess und kein Besitzeintrag bleiben zurück.

### Stillstand meldet sich (2027-01-01)

Waren die Suchen aufgebraucht oder der Schlüssel abgelehnt, stand das bisher nur bei
den Läufen. Auf dem Handy klang es wie ein Preis, der noch zu hoch ist. Jetzt kommt
eine Nachricht, einmal je Ursache, und die Startseite sagt dasselbe, bis wieder eine
Suche beantwortet wird. Bleibt ein Lauf ganz ohne Antwort, wird der nächste
abgewartet.

An nachgebauten Anbietern geprüft. Mit einem wirklich aufgebrauchten Kontingent ist
es noch nicht vorgekommen, und wie SerpApi dann antwortet, steht nur in dessen
Dokumentation.

### Wird es mit der Zeit langsam? (2027-01-01)

Nach jeder Antwort und jeder Änderung wird alles neu beurteilt, auch jede frühere
Messung. Bei 140 passenden Angeboten und täglicher Suche kommen am Tag rund 100
Messungen dazu. Nachgestellt an einem Produkt mit echten Titeln, auf einem
Entwicklungsrechner:

| Täglich gesucht seit | Messungen | Neu beurteilen, vorher | jetzt | Produktseite |
|---|---|---|---|---|
| einem Tag | 141 | 0,2 s | 0,03 s | 0,03 s |
| zwei Monaten | 5 900 | 3,5 s | 0,45 s | 0,13 s |
| einem Jahr | 35 700 | nicht gemessen | 2,1 s | 0,7 s |

Fast die ganze Zeit ging dafür drauf, denselben Titel für jeden gesuchten Begriff neu
in Wörter zu zerlegen. Das Ergebnis wird jetzt behalten.

Auf einem NAS dauert alles länger, um wie viel, ist nicht gemessen. Wird es nach
Jahren zu viel, wäre der nächste Schritt, von alten Läufen nur den besten Preis zu
behalten.

## Nicht geprüft ✗

### Überlappende Läufe im Echtbetrieb

Die Sperre ist als Funktion getestet (zweiter Start während des ersten wird
abgewiesen, nach Abschluss wieder frei). Ob sie im Betrieb greift, zeigt sich
erst bei einem Lauf, der länger dauert als sein Intervall — mit dem
Standardzeitplan (täglich) praktisch nie, ohne echte Suche gar nicht.

### Der Zeitplan selbst

`cron.schedule` wird durch Ausführen verifiziert, nicht durch Tests. Bewusst
keine Fake-Timer-Tests: die würden hauptsächlich die Attrappe prüfen. Ein Lauf
mit `*/1 * * * *` ist im Rahmen dieses Changes tatsächlich planmäßig gefeuert.
