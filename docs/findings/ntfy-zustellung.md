# ntfy-Zustellung — was Tests nicht abdecken

## Die Lücke

Die Testsuite blockiert **jeden** Netzwerkzugriff (`tests/setup/no-network.ts`).
Der Zustellweg wird daher ausschließlich mit einem eingeschleusten `fetch`
geprüft: Anfrageform, fehlendes Topic, Fehlerstatus, unerreichbarer Server.

**Kein automatisierter Lauf kann feststellen, ob ntfy die Anfrage heute noch so
annimmt.** Ändert der Dienst sein Format, bleiben alle Tests grün und es kommt
trotzdem nichts an.

## Was gesendet wird

Seit Dezember 2026 ein JSON-Dokument an die Wurzel des Servers, wie es die
[Dokumentation](https://docs.ntfy.sh/publish/#publish-as-json) beschreibt:
Topic, Titel, Text, Priorität 4 („high“), ein Symbol und der Link zum Angebot,
den ein Tippen auf die Nachricht öffnet.

Mit einem echten Angebot vom 31.12.2026, aufgezeichnet an einer lokalen Attrappe:

```
365,44 € für 4 Stück bei eBay DE
Ziel: 450,00 € für 4 Stück
Im Angebot: 2 Stück für 182,72 €
```

- **Die dritte Zeile steht nur da, wenn das Angebot eine andere Menge verkauft**
  als gesucht. Der Händler zeigt 182,72 €, und ohne sie sähe der gemeldete Preis
  wie ein Fehler aus.
- **Der Link steht nicht mehr im Text.** Echte Adressen sind bis zu 347 Zeichen
  lang und hätten alles andere verdrängt.

Vorher standen Titel und Priorität in HTTP-Kopfzeilen. Eine Kopfzeile trägt
bestenfalls Latin-1: Ein „–“ oder „€“ im Produktnamen ließ den Aufruf scheitern,
bevor er das Haus verließ, und Umlaute kamen verstümmelt an. Aufgefallen ist es
nicht, weil Zustellfehler nirgends standen und kein Test einen solchen Namen
benutzte.

## Wenn die Zustellung scheitert

Der Grund steht als „Alarm nicht zugestellt: …“ im Laufbericht und unter
`/laeufe`, mit dem Produkt. Es wird **kein** Alarm verzeichnet, sodass der
nächste Lauf es erneut versucht, solange der Preis unter dem Ziel liegt.

## Was den Weg beweist

```
pnpm alert:test
```

Sendet **eine echte** Benachrichtigung. Braucht `NTFY_TOPIC` in `.env` und die
ntfy-App, die dieses Topic abonniert hat. Der Testtext trägt Gedankenstrich,
Eurozeichen und Umlaut, also genau das, woran es vorher scheiterte.

Ein HTTP 200 beweist, dass die Anfrage angenommen wurde — **nicht**, dass die
Nachricht lesbar ist. Titel, Priorität und Text lassen sich nur am Gerät
beurteilen.

## Status der Prüfung

| Prüfung | Wie | Stand |
|---|---|---|
| Anfrageform, Fehlerfälle, Reihenfolge | automatisiert | ✓ |
| Topic taucht nirgends in Diagnostik auf | automatisiert | ✓ |
| Gescheiterte Zustellung steht im Laufbericht | automatisiert | ✓ |
| ntfy nimmt die Anfrage an | `pnpm alert:test` | ✓ 31.12.2026 |
| Nachricht kommt am Handy an | Hinsehen | ✓ 31.12.2026 |
| Titel und Text sind dort lesbar, ein Tippen öffnet die Seite | Hinsehen | **offen** |

Bestätigt ist, dass die Testnachricht ankam, nicht wie sie aussah. Die letzte
Zeile bleibt deshalb in `openspec/changes/alarm-schicht/tasks.md` als 7.3 offen,
statt sie auf einer Annahme abzuhaken.

## Wenn die Nachricht schlecht aussieht

Titel und Text entstehen in `formatAlertTitle` und `formatAlertBody`, Priorität
und Symbol in `sendAlert` ([ntfy.ts](../../src/lib/notify/ntfy.ts)). Das ist
bewusst getrennt, damit sich die Formulierung ohne den Versandweg testen lässt.

Offen im Design: ob wirklich **jeder** Alarm die Priorität „high“ verdient. Das
lässt sich erst beurteilen, wenn ein paar davon auf einem Handy gelandet sind.
