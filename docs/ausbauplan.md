# Ausbauplan

Stand 2027-01-01: Alle drei Stufen sind gebaut. Ziel: ein Preiswächter, der so
flexibel ist wie ein Gespräch mit einer KI, aber von selbst weiterläuft. Man
beschreibt, was man braucht. Die Anwendung sucht passende Modelle heraus, wägt Preis
gegen Qualität ab, schaut auch nach Gebrauchtem und meldet sich, wenn etwas dabei
ist.

Preisportale leisten das nicht: Sie verlangen ein bestimmtes Produkt und zeigen es
dann in zwanzig Varianten.

## Begriffe

- **Produkt**: was jemand sucht, ob „Sony WH-1000XM5“ oder „Gasgrill, 3 Brenner“.
- **Modell**: ein konkretes Gerät, das dabei gefunden wurde. Farben und
  Speichergrößen sind Varianten davon.
- **Angebot**: ein Modell bei einem Händler oder Verkäufer.

## Was gemessen ist

Vier aufgezeichnete Antworten und drei weitere Abfragen vom 2026-12-31.

| Quelle                              | Liefert                                                                                                            | Kostet           |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ---------------- |
| Google Shopping                     | 40 Angebote. Sterne und ihre Anzahl bei 141 von 160, „gebraucht“ bei 40 von 160                                    | 1 je Suchanfrage |
| Produktseite bei Google             | bis zu 13 Händler mit **Versand und Gesamtpreis**, direkte Links, Sterneverteilung, Käuferstimmen, Testvideos      | 1 je Modell      |
| eBay                                | 105 Angebote mit Preis, Zustand, oft Versand, Bewertung des Verkäufers, privat oder gewerblich                     | 1                |
| Kleinanzeigen, gefunden über Google | Titel, Ort und Datum aktueller Anzeigen. Ein Preis nur bei etwa jeder zweiten, siehe die Befunde unten             | 1                |
| Kontingent (Account API)            | übrige Suchen, Grenze, Tag der Erneuerung. Dazu Schlüssel und E-Mail-Adresse, die niemand speichern darf           | nichts           |

- Der Schlüssel zu einer Produktseite galt nach neunzehn Stunden noch. Wie lange
  überhaupt, ist offen.
- Dieselbe Suche innerhalb einer Stunde kostet nichts und bringt nichts Neues.
- Kleinanzeigen verbietet automatisches Abfragen in den Nutzungsbedingungen und
  bietet keine Schnittstelle. Es bleibt der Weg über die Suchmaschine, dazu ein
  fertiger Link, den man selbst öffnet.
- Der Filter vor Stufe 2, geprüft mit erfundenen Titeln: „Galaxy S25 mit Vertrag“
  für 199 € passte und wurde gemeldet, „Ersatzdisplay für Galaxy S25“ ebenso.

Was der erste ganze Lauf mit allen Quellen ergab, steht in
[weitere-quellen.md](findings/weitere-quellen.md).

## So entscheidet die Anwendung

1. **Regeln** für alles, was feststeht: Währung, Monatsrate, Auktion, Preisspanne,
   Zustand, Pflicht- und Ausschlusswörter, Maße, Höchstpreis für Gebrauchtes,
   Mindestbewertung. Ihr Nein gilt.
2. **KI-Hilfe**, wenn sie eingeschaltet ist, für alles, was man lesen muss: Ist das
   ein Gerät oder ein Ersatzteil? Ein Korb oder zwei? Welches Modell, welche Marke,
   welche Variante? Jeder Titel wird **einmal** gelesen und das Urteil behalten.
   Ohne sie entscheiden allein die Regeln.
3. **Die Seite des Angebots**, wenn der Titel etwas offen lässt. Regeln und KI-Hilfe
   urteilen dann noch einmal, mit dem, was dort steht.
4. **Der Mensch** im Zweifel. Seine Antwort steht über allem und lehrt die KI.

Jedes Urteil hat einen Grund, und der steht dabei, auch bei dem, was wegfiel.

Bisher war eine KI hier ausgeschlossen, mit zwei Gründen: Sie liest denselben Titel
und könnte nur raten, und sie kostet. Für fehlende Angaben stimmt der erste noch:
Da wird nicht geraten, sondern nachgesehen und danach gefragt. Dass „Ersatzdisplay“
kein Telefon ist, steht aber im Titel. Und einmal je Titel mit dem kleinsten Modell
sind es Cent im Monat.

## So wird abgewogen

Sortiert wird nicht nach dem Preis, sondern danach, **was ein Angebot wert ist**. Der
Preis wird dafür rechnerisch erhöht oder gesenkt:

- **Bewertung:** Sterne, gewichtet mit ihrer Anzahl. 4,9 bei drei Stimmen zählt
  weniger als 4,6 bei achthundert.
- **Marke:** Wunschmarken zählen mehr. Hat ein Modell keine Bewertung, springt ein,
  wie die Marke sonst abschneidet.
- **Gebraucht** muss spürbar günstiger sein als neu, um gleichauf zu liegen.
- **Verkäufer** ohne gute Bewertung sind ein Risiko.

Wie viel Qualität wiegt, stellt man je Produkt ein: nur der Preis, ausgewogen oder
Qualität zuerst. Jede Empfehlung nennt ihre Gründe. Das Preisziel und die Meldung
rechnen immer mit dem **echten** Preis.

## Stufe 1: Suchen steuern (gebaut)

- „Jetzt suchen“ je Produkt und für alle, mit Zahl der Suchen vorher und Ergebnis
  nachher. Ein neues Produkt wird sofort gesucht.
- Suchplan in den Einstellungen: wie oft am Tag, wann, je Produkt seltener oder nur
  von Hand. Mit Verbrauch im Monat.
- Übrige Suchen, nächste Suche, „sucht gerade“, „meldet sich nicht“.
- Testnachricht.

Gebaut mit einer Tabelle für **Aufträge**: Nur der Worker hat die Schlüssel, also
bittet die App über die Datenbank. Ein Auftrag wartet, bis der laufende Lauf fertig
ist, und ein geplanter Lauf wartet auf eine Suche von Hand. Der Worker meldet sich
jede Minute in der Datenbank und nennt dort, wann er das nächste Mal sucht. So steht
nichts auf der Seite, was die App nur vermutet.

## Stufe 2: Finden und abwägen (gebaut)

- Neue Regeln: ausgeschlossene Wörter und Händler, eins von mehreren Wörtern, Maße
  mit Einheit, Höchstpreis für Gebrauchtes, Mindestbewertung. Nach der ersten Suche
  im Betrieb dazugekommen: Handys mit Vertrag und größere Modelle gleichen Namens.
- Quellen je Produkt: Google Shopping immer, dazu eBay, Händlerliste mit Versand,
  Fundliste von Kleinanzeigen.
- KI-Hilfe, abschaltbar, mit Obergrenze im Monat und sichtbarem Verbrauch. Aus, bis
  man sie einschaltet.
- Die Produktseite zeigt Empfehlung, Modelle mit Bewertung und Preis, neu und
  gebraucht, offene Fragen und alles Aussortierte mit Grund.
- Eine geänderte Regel gilt sofort und rückwirkend, ohne neue Suche. Messungen, die
  ihr widersprechen, zählen nicht mehr und kommen zurück, wenn man sie zurücknimmt.
- Ein Formular für neu, Vorschlag und Bearbeiten. Selbst ausfüllen geht ohne KI und
  kostet nichts. Der Chat füllt dasselbe Formular.
- Mehrere Fragen auf einmal verwerfen.
- Nach den ersten Fragen im Betrieb dazugekommen: **erst nachsehen, dann fragen**.
  Was im Titel fehlt, steht meist auf der Seite des Angebots. Der günstigste Treffer
  wird dort auch ohne Zweifel geprüft. Eine Suche je Seite, nur aus dem, was die
  geplanten Suchen übrig lassen, und abschaltbar.

## Stufe 3: Bedienen (gebaut)

- Auf den Startbildschirm des Handys legbar.
- Kopieren und „Gekauft“ als Abschluss.
- Meldung je Produkt: einmal, bis der Preis wieder steigt, oder bei jedem neuen
  passenden Angebot. Dazu Tiefstpreis und Preissturz, auch ohne Ziel.
- Meldung bei Störung, einmal je Ursache. Ruhezeit.
- Startseite mit Neuigkeiten, klare deutsche Wörter, Preisverlauf als Datei.
- Dazugekommen: ein Knopf in der Nachricht, der das Produkt hier öffnet, und ein
  Hinweis statt des Suchknopfs, wenn keine Suchen mehr übrig sind.

„Neu“ heißt dabei: passt heute und passte beim letzten Mal nicht. Jede Suche bringt
eine andere Auswahl, und ohne diese Regel käme dasselbe Angebot immer wieder. Was
passt, weil man selbst eine Regel geändert hat, wird nicht gemeldet.

## Was sich erst im Betrieb zeigt

- Wie eine Nachricht mit Knopf und eine aus der Ruhezeit auf dem Handy ankommen.
- Ob der fertige Link zu Kleinanzeigen die Suche ausfüllt.
- Ob Tiefstpreis und Preissturz mit den gewählten Zahlen zu oft oder zu selten
  melden. Dafür braucht es ein paar Wochen Preise.
- Was die Stufe „Gründlich“ der KI-Hilfe leistet und kostet.
- Wie viele Suchen das Nachsehen im Monat wirklich braucht, und wie lange sich eine
  Seite bei Google nach der Suche noch öffnen lässt.

## Bewusst nicht

- **Anmeldung.** Die Anwendung ist für das eigene Netz, der Zugang wird davor
  geregelt.
- **Preisportale oder Kleinanzeigen direkt auslesen.** Rechtlich ausgeschlossen.
- **Jeden Betrag neben einer Kleinanzeige übernehmen.** Die meisten gehören zu
  anderen Anzeigen. Gelesen wird nur, was direkt hinter ihrem eigenen Titel steht.
- **Auktionen.** Das aktuelle Gebot ist kein Kaufpreis.
