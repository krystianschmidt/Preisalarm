# ntfy-Zustellung — was Tests nicht abdecken

## Die Lücke

Die Testsuite blockiert **jeden** Netzwerkzugriff (`tests/setup/no-network.ts`).
Der Zustellweg wird daher ausschließlich mit einem eingeschleusten `fetch`
geprüft: Anfrageform, fehlendes Topic, Fehlerstatus, unerreichbarer Server.

**Kein automatisierter Lauf kann feststellen, ob ntfy die Anfrage heute noch so
annimmt.** Ändert der Dienst seine Header oder sein Format, bleiben alle 346
Tests grün und es kommt trotzdem nichts an.

## Was den Weg beweist

```
pnpm alert:test
```

Sendet **eine echte** Benachrichtigung. Braucht `NTFY_TOPIC` in `.env` und die
ntfy-App, die dieses Topic abonniert hat.

Ein HTTP 200 beweist, dass die Anfrage angenommen wurde — **nicht**, dass die
Nachricht lesbar ist. Titel, Priorität und Text lassen sich nur am Gerät
beurteilen.

## Status der Prüfung

| Prüfung | Wie | Stand |
|---|---|---|
| Anfrageform, Fehlerfälle, Reihenfolge | automatisiert, 34 Tests | ✓ |
| Topic taucht nirgends in Diagnostik auf | automatisiert | ✓ |
| ntfy nimmt die Anfrage an | `pnpm alert:test` | **offen** |
| Nachricht ist am Handy lesbar | Hinsehen | **offen** |

Die letzten beiden Zeilen brauchen ein echtes Topic und ein Gerät. Sie sind in
`openspec/changes/alarm-schicht/tasks.md` als 7.2 und 7.3 offen gelassen, statt
sie auf einer Annahme abzuhaken.

## Wenn die Nachricht schlecht aussieht

Anzupassen wären `Title`, `Priority` und `Tags` in
`src/lib/notify/ntfy.ts::sendAlert` sowie der Text in `formatAlertBody`. Beides
ist bewusst getrennt, damit sich die Formulierung ohne den Versandweg testen
lässt.

Offen im Design: ob wirklich **jeder** Alarm `Priority: high` verdient. Das
lässt sich erst beurteilen, wenn ein paar davon auf einem Handy gelandet sind.
