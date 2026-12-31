# Worker-Sperre — was geprüft ist und was nicht

Stand: 2026-08-05, im Rahmen von `container-auslieferung`.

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

## Geprüft ✓ — Windows

Windows 11, Node 24.18.0, `better-sqlite3` 13, `journal_mode = delete`,
`busy_timeout = 0`, Sperre über ein nicht abgeschlossenes `BEGIN EXCLUSIVE`.

| Prüfung | Erwartet | Erhalten |
| --- | --- | --- |
| Konkurrent, während der Halter lebt | `BUSY` | `BUSY` |
| Konkurrent nach `SIGKILL` des Halters | `ACQUIRED` | `ACQUIRED` |
| Konkurrent nach regulärem Ende des Halters | `ACQUIRED` | `ACQUIRED` |

Die zweite Zeile ist die entscheidende: Der Halter wurde ohne jeden Handler
hart beendet — der Fall, den ein OOM-Kill, ein `docker kill` oder ein
Stromausfall erzeugt. Die Sperre war danach sofort frei, ohne Aufräumschritt,
ohne Wartezeit und ohne Eingriff in die Datenbank.

Beiläufig mitgeprüft: Das nach dem harten Tod zurückgebliebene Rollback-Journal
hat den nächsten Halter nicht behindert. SQLite hat es beim Öffnen selbst
zurückgerollt.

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

- **Linux und Container.** Auf dieser Maschine ist Docker Desktop installiert,
  der Daemon lief zum Zeitpunkt der Messung nicht. Die gesamte Tabelle oben gilt
  ausschließlich für Windows.

  Das ist keine Formalie: Windows und Linux sperren mit **verschiedenen
  Mechanismen**. Windows nimmt `LockFileEx`, Linux POSIX-Advisory-Locks über
  `fcntl` — mit eigenen Eigenheiten, etwa dass das Schließen irgendeines
  Deskriptors auf dieselbe Datei im selben Prozess alle Sperren darauf fallen
  lässt. Dass sie beim Prozessende freigegeben werden, ist dokumentiertes
  Verhalten, hier aber genauso wenig gemessen wie es die PID-Annahme war, die
  dieser Change gerade korrigiert.

  Nachzuholen mit demselben Skript in einem Container, und zusätzlich, indem der
  echte Worker darin hart beendet wird (Schritte 1 und 5 im
  [Container-Testlauf](../container-testlauf.md)). Docker
  Desktop unter Windows genügt dafür: Container laufen dort in einer echten
  Linux-VM. Beim späteren Umzug auf ein anderes Zielsystem sind beide Messungen
  zu wiederholen, weil dort ein anderer Kernel und ein anderes Dateisystem
  arbeiten.

- **Das Dateisystem gehört zur Messung**, nicht nur das Betriebssystem.
  `scripts/lock-probe.ts` nimmt deshalb ein Verzeichnis entgegen. Ohne Angabe
  arbeitet es im temporären Verzeichnis des Systems — im Container wäre das
  overlayfs und damit gerade nicht der Ort, an dem die echte Sperrdatei liegt.
  Dort ist `/app/data` zu übergeben, also das benannte Volume.
- **Zwei Container auf einem gemeinsamen Volume.** Die Messung lief mit zwei
  Prozessen auf einem Dateisystem. Ob die Sperre über die Volume-Grenze zweier
  Container hinweg gilt, ist damit nicht gezeigt.
- **Netzwerkdateisysteme.** Bewusst nicht geprüft und bewusst nicht unterstützt:
  Das Design verlangt ein lokales benanntes Volume, und für Bind-Mounts über die
  Windows-Dateisystembrücke gilt die Aussage ausdrücklich nicht.
