# Lauf-Aufzeichnung: was sie belegt und was nicht

Stand 2026-07-30, zuletzt überarbeitet 2026-12-30. Der Worker schreibt eine
Zeile pro Lauf (`runs`) und eine Zeile pro Fehler (`run_failures`). Die Seitenleiste liest daraus, statt
einen festen Satz anzuzeigen.

## Die Reihenfolge ist der Kern

**Die Zeile entsteht beim Start, nicht am Ende.** Eine nur bei Erfolg
geschriebene Zeile fehlt genau in dem Fall, der interessiert — Absturz, Kill,
schlafender Rechner — und „keine Zeile" ist ununterscheidbar von „der Worker
lief nie". Genau diese Verwechslung ist der Anlass: ein Worker mit abgelaufenem
Schlüssel startet weiter pünktlich, scheitert an jeder Anfrage und sieht aus
wie eine Woche ohne Preisbewegung.

Wie ein Lauf endet, entscheidet, wer die Zeile schließt:

| Ende | Was mit der Zeile geschieht |
|---|---|
| Der Lauf kommt durch | `completed` mit seinen Zahlen |
| Strg+C oder `docker stop` | Das laufende Produkt wird fertig, dann sofort `interrupted`, ohne Zahlen |
| Zweites Strg+C, Absturz, Kill | Bleibt offen. Der nächste Start schließt sie als `interrupted` |

Der nächste Start tut das erst, nachdem er die Datenbank exklusiv übernommen
hat. Ohne diesen Beleg war „beim Start läuft nichts anderes“ nur eine Annahme:
Ein zweiter Worker konnte die offene Zeile des ersten schließen. Bewusst
**nicht** über eine Altersschwelle entschieden: jede Schwelle ist für jeden
Zeitplan außer einem falsch.

Geprüft am 2026-12-30 mit einem Worker, der gegen eine langsame lokale Suche
lief und mitten in der vierten Anfrage hart beendet wurde:

```
nach dem Abbruch     #5 offen        suchen=null angebote=null
nach dem Neustart    #5 interrupted  suchen=null angebote=null
                     #6 completed    suchen=11   angebote=22
```

mit der Startmeldung „Ein früherer Lauf wurde nie beendet und ist als
abgebrochen vermerkt.“ Was der abgebrochene Lauf bis dahin gemessen hatte, blieb
erhalten; ein zweiter Worker wurde währenddessen abgewiesen.

## Was daran noch nicht bewiesen ist

- **Der Tastendruck selbst.** Der Umgang mit beiden Signalen ist gegen die
  lokale Suche geprüft, ausgelöst im Prozess. Auf Windows lässt sich einem
  verborgen gestarteten Prozess kein echtes Strg+C zustellen — siehe
  [worker-betrieb.md](worker-betrieb.md).
- **Ein Absturz zwischen `closeRun`-Aufruf und Commit** würde eine Zeile als
  abgebrochen zurücklassen, obwohl die Pipeline durchlief. Das überzeichnet das
  Problem statt es zu verstecken — dieselbe Richtung, die die Alarm-Schicht
  zwischen Senden und Aufzeichnen schon akzeptiert hat.

## Was die Anzeige nicht sagt

- **Keine nächste Laufzeit.** Der Zeitplan sagt, wann ein *laufender* Worker
  als nächstes handeln würde. Dass einer läuft, stellt nichts fest, was die App
  lesen kann. Der Prototyp zeigt „Zuletzt 14:32 · Nächste 18:00"; die zweite
  Hälfte ist genau die beruhigende Erfindung, die die Konventionen verbieten.
- **Der ersetzte Satz war dieselbe Erfindung andersherum.** „Kein Worker läuft.
  Daten stammen aus dem Seed." war richtig, solange es keinen Worker gab, und
  hat dessen Ankunft überlebt, weil eine Untertreibung als Vorsicht gelesen
  wird statt als Behauptung. Sie stand auf dem Schirm, während der Worker lief.
- **Eine offene Zeile heißt „Lauf offen", nicht „läuft gerade".** Ob der
  Prozess noch lebt oder ihn jemand abgeschossen hat, wüsste man nur mit einem
  Heartbeat — und der bräuchte wieder eine Schwelle zur Auslegung.

## Nebenwirkung auf den Build

Das Root-Layout ist jetzt `force-dynamic`, weil die Shell die Datenbank liest.
Vorher wurde `/_not-found` statisch vorgerendert; der Zugriff wäre zur Bauzeit
gegen eine Datei gelaufen, die dort nicht existieren muss. Nach der Änderung
ist keine Route mehr statisch — das war die einzige. Die 404-Seite rendert die
Shell mitsamt echtem Status, was geprüft ist.

`AppShell` fängt sowohl das Öffnen der Datenbank als auch das Lesen ab. Ein
werfendes Layout nimmt jede Seite mit, einschließlich der Fehlerseiten.

## Zwei Worker schließen einander aus

Ein zweiter Worker endet mit Status 1 und einer deutschen Meldung, bevor er
`interruptStaleRuns`, `openRun`, Cron oder die Pipeline erreicht. Er kann also
weder die offene Zeile des ersten schließen noch Suchbudget doppelt ausgeben.

Wer der Besitzer ist, entscheidet eine Sperre des Betriebssystems, nicht mehr
die gespeicherte Prozessnummer. Die Zeile in `worker_ownership` liefert nur
noch den Namen für die Meldung. Der Grund und die Messung dazu stehen in
[worker-sperre.md](worker-sperre.md).

## Was inzwischen gebaut ist

Die Lauf-Historie unter `/laeufe` beantwortet inzwischen „welches Produkt
scheitert jede Nacht“. Die Seitenleiste führt nur dann dorthin, wenn tatsächlich
Läufe aufgezeichnet sind.
