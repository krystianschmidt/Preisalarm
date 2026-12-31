# Worker-Sperre — was geprüft ist und was nicht

Stand: 2026-12-31. Erste Messung vom 2026-08-05 unter Windows, im Rahmen von
`container-auslieferung`; Linux und der Container kamen am 2026-12-31 dazu.

Der Worker darf pro Datenbank nur einmal laufen. Bis hierher entschied das
`probeProcessLiveness` über `process.kill(pid, 0)`: Existiert die eingetragene
PID noch, gilt der Besitzer als lebendig. Diese Prämisse gilt nur innerhalb
eines PID-Namensraums — in einem Container ist ein neu gestarteter Worker
selbst PID 1 und liest damit seinen eigenen verwaisten Anspruch als „lebendig“.
Ergebnis wäre ein dauerhafter Startverweigerungs-Deadlock, auflösbar nur durch
Löschen einer Datenbankzeile.

Der Ersatz soll eine Sperre sein, die das Betriebssystem beim Prozessende
selbst freigibt. Diese Datei hält fest, was daran nachgemessen ist.

Prüfskript: [scripts/lock-probe.ts](../../scripts/lock-probe.ts), ausgeführt mit

```
pnpm exec tsx scripts/lock-probe.ts
```

Es arbeitet auf einer temporären Datei, macht keinen Netzwerkzugriff und rührt
die Anwendungsdatenbank nicht an.

## Geprüft ✓ — Windows und Linux

Windows 11 und ein Linux-Container auf einem benannten Volume (Docker Desktop
29.10), beide mit Node 24.24.0 und `better-sqlite3` 13. `journal_mode = delete`,
`busy_timeout = 0`, Sperre über ein nicht abgeschlossenes `BEGIN EXCLUSIVE`.

| Prüfung | Erwartet | Windows | Linux |
| --- | --- | --- | --- |
| Konkurrent, während der Halter lebt | `BUSY` | `BUSY` | `BUSY` |
| Konkurrent nach `SIGKILL` des Halters | `ACQUIRED` | `ACQUIRED` | `ACQUIRED` |
| Konkurrent nach regulärem Ende des Halters | `ACQUIRED` | `ACQUIRED` | `ACQUIRED` |

Beide Betriebssysteme sperren mit verschiedenen Mitteln, Windows mit
`LockFileEx`, Linux mit POSIX-Advisory-Locks über `fcntl`. Deshalb sagte die
eine Messung über die andere nichts aus.

Die zweite Zeile ist die entscheidende: Der Halter wurde ohne jeden Handler
hart beendet — der Fall, den ein OOM-Kill, ein `docker kill` oder ein
Stromausfall erzeugt. Die Sperre war danach sofort frei, ohne Aufräumschritt,
ohne Wartezeit und ohne Eingriff in die Datenbank.

Beiläufig mitgeprüft: Das nach dem harten Tod zurückgebliebene Rollback-Journal
hat den nächsten Halter nicht behindert. SQLite hat es beim Öffnen selbst
zurückgerollt.

### Die Sperre hält nur, solange jemand die Verbindung festhält

Die erste Messung unter Linux schlug fehl: Der Konkurrent bekam die Sperre,
obwohl der Halter lebte. Schuld war das Prüfskript. Es öffnete die Verbindung und
behielt sie nicht, worauf die Speicherbereinigung von Node sie schloss und die
Sperre mit ihr. Das ist auf beiden Systemen so und fällt nur auf, wenn sie im
falschen Moment läuft.

Der Worker behält seine Verbindung, war also nicht betroffen. Ein Test in
`tests/worker/ownership.test.ts` erzwingt die Bereinigung und prüft, dass die
Sperre danach noch gilt.

### Der echte Worker im Container

Im laufenden Stack sechsmal mit `SIGKILL` beendet: Der Container startete jedes
Mal von selbst neu, der Worker nahm die Sperre und wartete auf seinen Zeitplan.
Keine Konfliktmeldung, kein Eingriff in die Datenbank. Ein zweiter Worker in
einem eigenen Container am selben Volume wurde abgewiesen.

## Widerlegt ✗ — die ursprüngliche Begründung für „kein WAL“

`design.md` behauptete in D1, `BEGIN EXCLUSIVE` nehme unter WAL *keine*
dateiweite Sperre, weil WAL nebenläufige Leser erlaubt — und „kein WAL“ sei
deshalb tragend.

Gemessen: Unter WAL wird ein zweiter Schreiber **ebenso** abgewiesen (`BUSY`).
Die Aussage war falsch.

Folge: Die Entscheidung gegen WAL bleibt, ihre Begründung wurde ausgetauscht.
Sie ist eine Vereinfachung — die Sperrdatei bekommt keine `-wal`- und
`-shm`-Beidateien, die nach einem harten Tod zurückbleiben und beim nächsten
Öffnen behandelt werden müssen —, keine Notwendigkeit. Der Vergleich steht als
Prüfung im Skript, damit die widerlegte Begründung nicht ein zweites Mal
erfunden wird.

## Nicht geprüft ✗

- **Ein anderes Zielsystem.** Docker Desktop führt Container in einer echten
  Linux-VM aus, ein NAS hat aber einen anderen Kernel und ein anderes Dateisystem
  unter dem Volume. Beim Umzug dorthin sind die Schritte 1 und 5 im
  [Container-Testlauf](../container-testlauf.md) zu wiederholen. Das Skript nimmt
  das Verzeichnis entgegen, weil das temporäre im Container nicht auf dem Volume
  liegt.
- **Der Neustart des Rechners.** Getötet wurde der Worker, nicht Docker.
- **Netzwerkdateisysteme.** Bewusst nicht geprüft und bewusst nicht unterstützt:
  Das Design verlangt ein lokales benanntes Volume, und für Bind-Mounts über die
  Windows-Dateisystembrücke gilt die Aussage ausdrücklich nicht.
