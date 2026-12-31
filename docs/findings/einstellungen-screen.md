# Einstellungen-Screen: was er zeigt und was er bewusst verschweigt

Stand 2026-07-30. `/einstellungen` zeigt, welche Zugangsdaten hinterlegt sind,
welche Betriebswerte gelten und was die aufgezeichneten Läufe an Suchen
verbraucht haben. Nur lesend.

Anlass: drei der vier Fähigkeiten des Projekts sind ohne Zugangsdaten
wirkungslos, und das stand ausschließlich im Worker-Terminal. Auf dem Schirm
war das Symptom eine Produktliste, die sich nicht ändert — ununterscheidbar von
einem ruhigen Markt.

## Kein Wert, keine Maske, kein Namensrest

Strenger als die übliche Konvention, und der Grund ist projektspezifisch: das
ntfy-Topic **ist** die einzige Zugangskontrolle, die ntfy hat. Wer es kennt,
liest jeden Preisalarm — also wonach jemand sucht und wann. Vier Zeichen eines
selbstgewählten, merkbaren Topics verengen eine Vermutung erheblich, und anders
als eine Logzeile reicht eine gerenderte Seite sie jedem weiter, der hinschaut.

Geprüft mit gepflanzten Werten, in zwei Stufen:

1. `.next/static` nach Wert, Namensrest und Marker durchsucht — 0 Treffer.
2. Die **ausgelieferte Antwort** von `/einstellungen` (35 813 Bytes, also
   inklusive RSC-Payload) nach denselben Mustern durchsucht — 0 Treffer.

Stufe 2 ist die eigentliche Prüfung. Ein Server-Component-Screen packt sein
View-Modell in die RSC-Payload, und die geht an den Browser; ein reiner
Bundle-Grep hätte das nicht erfasst.

## Der Verbrauch ist eine Untergrenze

Nicht enthalten: `pnpm capture:serp`, Läufe vor der `runs`-Tabelle, und
abgebrochene Läufe (die haben Suchen ausgegeben, die niemand gezählt hat — als
Null zu werten wäre dieselbe Untererfassung im Kleinen).

Deshalb steht dort **kein Restguthaben**. Es würde drei Unbekannte zu einem
selbstsicheren Satz verschmelzen: ein Kontingent, das nur aus der Dokumentation
stammt, ein Rücksetzdatum, das niemand kennt (eine Freistufe, die am Jahrestag
der Anmeldung zurücksetzt, ist kein Kalendermonat), und einen unvollständigen
Zähler. Wer dem traut, gibt gegen Spielraum aus, den es womöglich nicht gibt —
und merkt es erst, wenn Suchen fehlschlagen.

Als Untergrenze bleibt die Zahl brauchbar: übersteigt schon sie das
dokumentierte Kontingent, ist der Zeitplan sicher zu eng.

## Was der Screen nicht weiß

- **Er zeigt die Umgebung des App-Prozesses, nicht die des Workers.** Im
  Normalfall lesen beide dieselbe `.env` — Next.js aus dem Arbeitsverzeichnis,
  der Worker aus dem Projektwurzelverzeichnis. Ein Worker, der aus einem
  anderen Verzeichnis oder mit anderen Variablen gestartet wurde, ist hier
  unsichtbar. Gegenmittel ist kein zweiter Mechanismus, sondern das
  Lauf-Protokoll: ein Worker ohne Schlüssel erzeugt Läufe voller Fehler, und
  die Seitenleiste zeigt sie.

  Im Container kennt die App den SerpApi-Schlüssel und das ntfy-Topic gar nicht
  mehr, weil sie beides nicht benutzt. Sie bekommt stattdessen den Vermerk, ob
  der Worker sie hat; der Screen zeigt dort also dieselbe Auskunft, ohne dass
  ein Geheimnis in dem Prozess liegt, der im Netz erreichbar ist.
- **„Hinterlegt" ist nicht „funktioniert".** Ein abgelaufener Schlüssel ist
  gesetzt. Ob er trägt, beantwortet der nächste Lauf; deshalb steht der Satz
  dazu direkt unter der Liste und verweist auf die Seitenleiste.
- **Kein „Verbindung testen".** Ein solcher Knopf gäbe eine Suche aus genau dem
  Kontingent aus, über das derselbe Screen berichtet, um eine Frage zu
  beantworten, die der nächste Lauf kostenlos beantwortet.

## Warum nur lesend

Ein Formular, das `.env` schreibt, hieße Zugangsdaten über einen HTTP-Request
entgegenzunehmen und aus einem Handler auf die Platte zu schreiben — für einen
einzelnen lokalen Nutzer, dessen Editor ohnehin an dieser Datei offen ist. Die
Fehlerfälle sind schlechter als der Komfort gut ist: halber Schreibvorgang,
Wert mit Zeilenumbruch, eine `.env`, die nicht mehr parst — und ein laufender
Worker behält den alten Wert ohnehin, weil er die Datei einmal beim Start
gelesen hat. Der letzte Punkt steht als Satz auf dem Screen.
