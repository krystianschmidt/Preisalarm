# Worker im Betrieb — was geprüft ist und was nicht

Stand: 2026-07-28, Change `worker-und-zeitplan`.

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

## Nicht geprüft ✗

### Sauberes Beenden per Strg+C

**Auf Windows nicht von außen auslösbar.** Node unterstützt `SIGTERM` unter
Windows gar nicht, und `SIGINT` nur bei echtem Strg+C in einer Konsole —
`kill -INT` aus Git Bash erreicht den Prozess nicht auf diesem Weg. Ein Versuch
lief entsprechend ins Leere: Der Handler feuerte nicht, der Prozess lief weiter.

Das ist **kein Beleg für einen Fehler** im Handler, aber eben auch keiner für
seine Funktion. Der Code entspricht dem, was Node dokumentiert; verifizieren
lässt es sich nur, indem jemand den Worker im Terminal startet und Strg+C
drückt.

**Zu prüfen, wenn du den Worker das erste Mal laufen lässt:**

```
pnpm worker
# … dann Strg+C
```

Erwartet: eine Zeile „Beende — kein weiterer Lauf wird gestartet." und ein
sauber beendeter Prozess. Kommt sie nicht, ist der Handler tatsächlich defekt.

### Überlappende Läufe im Echtbetrieb

Die Sperre ist als Funktion getestet (zweiter Start während des ersten wird
abgewiesen, nach Abschluss wieder frei). Ob sie im Betrieb greift, zeigt sich
erst bei einem Lauf, der länger dauert als sein Intervall — mit dem
Standardzeitplan (täglich) praktisch nie, ohne echte Suche gar nicht.

### Der Zeitplan selbst

`cron.schedule` wird durch Ausführen verifiziert, nicht durch Tests. Bewusst
keine Fake-Timer-Tests: die würden hauptsächlich die Attrappe prüfen. Ein Lauf
mit `*/1 * * * *` ist im Rahmen dieses Changes tatsächlich planmäßig gefeuert.
