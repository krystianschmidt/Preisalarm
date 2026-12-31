## Context

App und Worker sind zwei Container mit einer gemeinsamen Datenbank. Nur der Worker hat die Schlüssel für Suche und Benachrichtigung. Er ist der einzige, der Suchen ausgibt, und das soll so bleiben.

## Goals / Non-Goals

**Goals:**

- Eine Suche auf Knopfdruck, deren Ergebnis man auf derselben Seite sieht.
- Der Suchplan ist eine Einstellung, keine Zeile in einer Datei.
- Was über den Worker auf der Seite steht, hat er selbst gemeldet.

**Non-Goals:**

- Zugangsdaten in der App eingeben. Sie bleiben in der Umgebung.
- Suchen in kürzerem Abstand als ein paar Mal am Tag. Dafür reicht kein kostenloses Kontingent.

## Decisions

### D1: Die App bittet, der Worker sucht

Ein Auftrag ist eine Zeile in `jobs`. Der Worker sieht alle zwei Sekunden nach. Er schreibt hinein, wann er begonnen hat, wie es ausging und welcher Lauf daraus wurde.

*Verworfen:* **Die App sucht selbst.** Der Schlüssel läge dann in zwei Containern, und zwei Prozesse gäben unabhängig voneinander Suchen aus. **Ein Aufruf über das Netz vom einen zum anderen.** Beide bräuchten eine Adresse und eine Absicherung, und ein Auftrag ginge verloren, wenn der Worker gerade neu startet.

Schützt: ein Worker je Datenbank, ein Lauf zur Zeit.

### D2: Warten statt auslassen

Ein Auftrag, der in einen laufenden Lauf fällt, kommt danach dran. Ein geplanter Lauf wartet auf eine Suche von Hand. Ausgelassen wird ein geplanter Termin nur, wenn der vorige geplante Lauf noch läuft: Dann hat sich an den Preisen nichts geändert.

*Verworfen:* **Alles auslassen, was sich überschneidet.** Das war richtig, solange es nur geplante Läufe gab. Wer auf einen Knopf drückt, wartet auf eine Antwort.

### D3: Ein liegengebliebener Auftrag wird beantwortet

Nach einem Abbruch steht ein begonnener Auftrag beim nächsten Start als abgebrochen da. Einer, der beim Start älter als zehn Minuten ist, verfällt mit dieser Auskunft. Sonst suchte ein Worker, der nach drei Tagen wieder startet, was längst niemand mehr wissen will.

### D4: Der Worker meldet sich jede Minute

In `worker_status` steht, seit wann er läuft, wann er sich zuletzt gemeldet hat, was er tut und wann er das nächste Mal sucht. Nach drei Minuten ohne Zeichen sagt die App, dass er sich nicht meldet, und seit wann.

*Verworfen:* **Den nächsten Termin aus dem Zeitplan ausrechnen.** So hatte es der Entwurf vorgesehen. Es behauptet etwas über einen Prozess, der seit Tagen stehen kann.

### D5: Der Suchplan kennt Uhrzeiten, keine cron-Ausdrücke

Ein bis vier Zeiten am Tag, in der Zeitzone des Workers. Ein eigener Ausdruck in `WORKER_SCHEDULE` gilt weiter, solange in der App nichts gespeichert ist, und die App sagt, dass er gilt.

*Verworfen:* **Ein Feld für den Ausdruck.** Ein Tippfehler dort heißt jede Minute statt jede Stunde und kostet das Kontingent eines Monats.

### D6: Fällig ist ein Produkt nach Kalendertagen

„Täglich“ heißt: heute noch nicht gesucht. Gerechnet wird mit dem Tag, nicht mit 24 Stunden, sonst rutschte jede Suche um die Dauer der vorigen nach hinten und fiele irgendwann aus.

### D7: Das Kontingent nennt der Anbieter

Die Auskunft ist kostenlos und zählt nicht. Übernommen werden vier Angaben: übrige Suchen, Grenze, Tag der Erneuerung, Zeitpunkt der Auskunft. Die Antwort enthält auch den Schlüssel und die E-Mail-Adresse des Kontos. Beides wird weder gespeichert noch protokolliert.

*Verworfen:* **Weiter selbst zählen.** Die eigene Zählung kennt nur eigene Läufe und musste deshalb als Untergrenze auftreten.

### D8: Eine Testnachricht, aber keine Testsuche

Ob die Meldung auf dem Handy ankommt, sieht man nur dort, und sie kostet nichts. Ob die Suche geht, zeigt „Jetzt suchen“ mit einem Ergebnis, das man behalten kann.

## Risks / Trade-offs

- **Wer oft auf „Jetzt suchen“ drückt, verbraucht den Monat.** Die Zahl steht neben dem Knopf, die übrigen auch.
- **Zwischen zwei Läufen hält node-cron den Zeitplan, nicht die Datenbank.** Eine Änderung wirkt nach zwei Sekunden, weil der Worker den Plan bei jedem Nachsehen liest.
