# Lauf-Aufzeichnung: was sie belegt und was nicht

Stand 2026-07-30. Der Worker schreibt jetzt eine Zeile pro Lauf (`runs`) und
eine Zeile pro Fehler (`run_failures`). Die Seitenleiste liest daraus, statt
einen festen Satz anzuzeigen.

## Die Reihenfolge ist der Kern

**Die Zeile entsteht beim Start, nicht am Ende.** Eine nur bei Erfolg
geschriebene Zeile fehlt genau in dem Fall, der interessiert — Absturz, Kill,
schlafender Rechner — und „keine Zeile" ist ununterscheidbar von „der Worker
lief nie". Genau diese Verwechslung ist der Anlass: ein Worker mit abgelaufenem
Schlüssel startet weiter pünktlich, scheitert an jeder Anfrage und sieht aus
wie eine Woche ohne Preisbewegung.

Beim nächsten Start wird jede noch offene Zeile als `interrupted` geschlossen —
vor allem anderen, weil das der einzige Moment ist, in dem nichts sonst läuft.
Bewusst **nicht** über eine Altersschwelle entschieden: jede Schwelle ist für
jeden Zeitplan außer einem falsch.

Verifiziert:

```
#3 interrupted start=16:50:39 ende=16:50:42 suchen=null
#4 completed   start=16:50:42 ende=16:50:42 suchen=5 angebote=0
```

mit der Startmeldung „Ein früherer Lauf wurde nie beendet und ist als
abgebrochen vermerkt."

## Was daran noch nicht bewiesen ist

- **Die offene Zeile stammt nicht aus einem echten Mid-Run-Kill.** Ein Lauf
  ohne `SERPAPI_KEY` ist nach Millisekunden vorbei; das Zeitfenster zum
  Abschießen ist praktisch null. Die Zeile wurde deshalb so erzeugt, wie ein
  Kill sie hinterlässt: `openRun` und Prozessende ohne `closeRun`. Das Ergebnis
  ist zeilengleich, der Weg dahin nicht identisch. Sauber nachweisbar wird das
  erst mit einem Lauf, der lange genug dauert — also mit echtem Schlüssel.
- **Zwei absichtlich gestartete Worker.** `interruptStaleRuns` schließt *jede*
  offene Zeile, also auch die des anderen laufenden Prozesses. Der
  Überlappungsschutz war immer prozess-intern und hat nie etwas anderes
  behauptet. Kein Lock dafür — ein Nutzer, ein Zeitplan.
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

## Was noch fehlt

Ein Screen mit der Lauf-Historie. Die Zeilen sind da und beantworten „welches
Produkt scheitert jede Nacht" — sichtbar ist davon bisher nur der letzte Lauf
in der Seitenleiste. Bewusst nicht in diesem Schritt: erst aufzeichnen, dann
listen, wenn es etwas zu listen gibt.
