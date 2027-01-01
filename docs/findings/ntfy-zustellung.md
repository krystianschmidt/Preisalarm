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
Topic, Titel, Text, Priorität, ein Symbol und der Link, den ein Tippen auf die
Nachricht öffnet.

```
Preisalarm: Winterreifen 205/55 R16
365,44 € für 4 Stück bei eBay
2x Continental WinterContact TS860 205/55 R16
Im Angebot: 2 Stück für 182,72 €
Versand nicht genannt
Ziel: 450,00 € für 4 Stück
Sonst um 470,00 € für 4 Stück, jetzt 22 % weniger
```

- **„Im Angebot“ steht nur da, wenn das Angebot eine andere Menge verkauft** als
  gesucht. Der Händler zeigt 182,72 €, und ohne die Zeile sähe der gemeldete Preis
  wie ein Fehler aus.
- **Der Titel des Angebots steht nur bei einer Produktart.** Bei einem bestimmten
  Modell sagt er nichts, was nicht schon darüber steht.
- **Der Link steht nicht im Text.** Echte Adressen sind bis zu 347 Zeichen lang und
  hätten alles andere verdrängt.

Seit Januar 2027 gibt es vier Anlässe. Womit der Preis verglichen wird, hängt davon
ab und steht an erster Stelle:

| Titel | Anlass | Priorität |
|---|---|---|
| Preisalarm | Preisziel erreicht | 4, „high“ |
| Preissturz | weit unter dem üblichen Preis | 4 |
| Tiefstpreis | günstiger als je zuvor | 3 |
| Neu gefunden | neue Angebote oder Kleinanzeigen, bis zu vier mit Namen | 3 |

Dazu kommen zwei Felder, wenn sie gebraucht werden:

- **`actions`**, ein Knopf „Im Preiswächter ansehen“. Nur, wenn in den Einstellungen
  eine Adresse übernommen wurde.
- **`delay`**, der Zeitpunkt der Zustellung in Sekunden seit 1970, wenn gerade
  Ruhezeit ist. ntfy hält die Nachricht bis dahin zurück. Kürzer als zehn Sekunden
  oder länger als drei Tage nimmt der Dienst laut Anleitung nicht an; die kürzeste
  Zeit hier ist eine halbe Minute, die längste unter einem Tag.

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
| ntfy nimmt Knopf und Zeitpunkt an | Testnachricht, erste Nachricht aus der Ruhezeit | **offen** |

Bestätigt ist, dass die Testnachricht ankam, nicht wie sie aussah. Das bleibt
deshalb in `openspec/changes/alarm-schicht/tasks.md` als 7.3 offen, statt es auf
einer Annahme abzuhaken. Knopf und Zeitpunkt sind nach der Anleitung gebaut und nur
an einer Attrappe geprüft, siehe `openspec/changes/bedienen/tasks.md`, Abschnitt 6.

## Wenn die Nachricht schlecht aussieht

Alles, was darin steht, entsteht in `composeAlert`
([message.ts](../../src/lib/alert/message.ts)), der Versand in `sendNotification`
([ntfy.ts](../../src/lib/notify/ntfy.ts)). Das ist bewusst getrennt, damit sich die
Formulierung ohne den Versandweg testen lässt.

Ob die Prioritäten stimmen, lässt sich erst beurteilen, wenn ein paar davon auf
einem Handy gelandet sind.
