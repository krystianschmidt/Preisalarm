Kein Schritt hier gibt Suchen, Tokens oder echte Nachrichten aus. Probeläufe bekommen erfundene Schlüssel.

## 1. Daten überstehen ein Update

- [x] 1.1 Fremdschlüssel während der Migration aus, danach `foreign_key_check`. Vorher ein Test mit dem echten Schema, der ohne die Änderung einen leeren Preisverlauf vorfindet.
- [x] 1.2 `backupDatabase`: `VACUUM INTO`, auf die Platte, `integrity_check`, erst dann der endgültige Name. Eigene Kopien nach zwei Wochen löschen, fremde Dateien nie.
- [x] 1.3 `updateDatabase`: vor einer Schemaänderung an vorhandenen Daten sichern, und nichts ändern, wenn das misslingt.
- [x] 1.4 `pnpm db:migrate` geht denselben Weg wie der Container. `pnpm db:backup` sichert von Hand.

## 2. Ein verspäteter Termin geht nicht verloren

- [x] 2.1 Toleranz ohne Grenze, und der Laufbericht nennt den geplanten Zeitpunkt.
- [x] 2.2 Nachmessen: Ein angehaltener Container holt den Lauf beim Weiterlaufen nach, und von vier verpassten Terminen nur den letzten.

## 3. Der Stack

- [x] 3.1 Dienst `backup` mit eigener Zustandsprüfung: „unhealthy“, wenn die jüngste Kopie älter als 26 Stunden ist.
- [x] 3.2 Migration und Sicherung ohne Netz. `init: true` entfernen, vorher messen, dass App, Worker und Sicherung sich auch ohne beenden.
- [x] 3.3 `deploy/server.yaml` mit den Unterschieden und `deploy/render.sh`, das beides zusammenfügt.

## 4. Die Pipeline

- [x] 4.1 `deploy/test.sh` und `deploy/smoke-test.mjs`: bisherige Fassung, neue darüber, Seiten, Worker, Ende, Sicherung, Rückweg.
- [x] 4.2 Gegenproben: scheiternde Migration, fehlender Rückweg und zugelassener fremder Name müssen sie abbrechen, eine kaputte bisherige Fassung nicht.
- [x] 4.3 `deploy/publish.sh`, ausprobiert an einem leeren Repository: erstes Mal, unverändert, geändert.
- [x] 4.4 `live.yml`: prüfen, Tag bestimmen, bauen, ausprobieren, freigeben. `verify.yml` wird aufgerufen und läuft weiter wöchentlich.
- [x] 4.5 Das Tag aus `.dockerignore` ableiten und mit dem vergleichen, was Docker wirklich einpackt.
- [x] 4.6 Der erste Push läuft durch, und der Zweig `deploy` entsteht. → 31.12.2026, 162 Sekunden.

## 5. Beschreiben

- [x] 5.1 [deploy/README.md](../../../deploy/README.md): Ablauf, Einrichtung, Sicherung. Den Rückweg genau so ausprobieren, wie er dort steht.
- [x] 5.2 README, CLAUDE.md, Testanleitung und Befunde nachziehen.

## 6. Auf dem Server (von Hand, durch den Betreiber)

- [x] 6.1 Paket auf GitHub öffentlich stellen. → Nicht nötig: Es war vom ersten Push an ohne Anmeldung ladbar.
- [x] 6.2 Ordner, Portainer, Name und Reverse Proxy einrichten.
- [ ] 6.3 Die Sperre gegen einen zweiten Worker auf diesem Kernel und Dateisystem prüfen.
- [x] 6.4 Ein Push kommt von selbst an. → 01.01.2027, ohne dass jemand etwas tat.
- [x] 6.5 Der erste nächtliche Lauf ist da. → 01.01.2027, 06:00, vier Suchen, ohne Fehler.
- [ ] 6.6 Die erste nächtliche Kopie ist da. Das sieht nur, wer auf dem Server nachschaut.
