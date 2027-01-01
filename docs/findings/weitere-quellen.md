# Weitere Quellen: eBay, Kleinanzeigen, Händlerseite, Testberichte

Stand: 2027-01-01. Grundlage sind drei einzelne Suchen vom 31.12.2026 und ein
ganzer Lauf mit allen Quellen in der Nacht darauf, dazu einmal „Tests und
Bewertungen“. Zusammen waren das neun der 250 kostenlosen Suchen und knapp zwei
US-Cent für die KI-Hilfe. Am 01.01.2027 kamen drei Suchen für die Preise der
Anzeigen und fünf für die Seiten der Angebote dazu.

Die Antworten liegen nicht in `fixtures/`, weil sie Anzeigen von Privatleuten
enthalten. Die Tests arbeiten mit nachgebauten Antworten derselben Form.

Was Google Shopping liefert, steht in
[serpapi-response.md](serpapi-response.md). Zwei Felder daraus sind seitdem in
Gebrauch: Sterne und Zahl der Bewertungen standen in 141 von 160 Treffern.

## Was welche Quelle sagt

Jede kostet eine Suche je Lauf und wird je Produkt eingeschaltet.

| | eBay | Kleinanzeigen | alle Händler eines Produkts |
|---|---|---|---|
| Abfrage bei SerpApi | `ebay` | `google`, `site:kleinanzeigen.de/s-anzeige` | `google_immersive_product` |
| Treffer | 105 | 9 Anzeigen | 13 Händler |
| Preis | 92 genau, 13 von–bis | etwa jede zweite Anzeige | 13 |
| Versand | 83 von 105 | – | 13 |
| Zustand | immer | am Titel | – |
| Verkäufer | Name, Zahl und Anteil guter Bewertungen | – | Sterne des Händlers |

### eBay

- „Privat“ oder „Gewerblich“ steht in jedem Treffer.
- Der Versand kommt als Betrag, als Text („Gratis Lieferung“) oder gar nicht.
  Fehlt er, sagt die Seite „Versand nicht genannt“ und nimmt keine Null an.
- Auktionen sind ausgenommen. Das aktuelle Gebot ist kein Preis, zu dem man
  kaufen kann.
- Bei „von–bis“ stehen mehrere Artikel zu mehreren Preisen hinter einem Titel.
  Das Angebot wird gezeigt und nicht gemessen.

### Kleinanzeigen

Die Nutzungsbedingungen verbieten automatisches Abfragen, und eine Schnittstelle
gibt es nicht. Gefragt wird deshalb nur die Suchmaschine, dazu gibt es einen
fertigen Link, den man selbst öffnet.

- **Fast jeder Betrag im Vorschautext gehört zu einer anderen Anzeige** auf
  derselben Seite. In der ersten Messung war es jeder. Deshalb standen Anzeigen
  zunächst ohne Preis da.
- **Der eigene Preis steht direkt hinter dem eigenen Titel**, dahinter „VB“,
  Abholung oder Versand, Postleitzahl und Ort. Google zeigt diese Zeile, wenn die
  Anfrage auf `"€ VB"` endet: in drei Suchen bei 8 von 10, 5 von 9 und 3 von 10
  Anzeigen. Gelesen wird nur dieser Betrag. Der Titel muss zur Adresse passen,
  dazwischen darf nichts fehlen, und steht davor ein Datum, ist es eine andere
  Anzeige gleichen Namens.
- Die übrigen stehen weiter ohne Preis da. Nennt die Vorschau ihn an einem Tag und
  am nächsten nicht, bleibt der letzte stehen.
- **In den Preisverlauf kommt keine Anzeige.** Sie ist Verhandlungssache und kann
  seit Tagen verkauft sein.
- Manche suchen selbst oder tauschen nur. „Suche …“, „… gesucht“, „Ankauf“ und
  „Tausche …“ werden aussortiert, „Tausch möglich“ nicht.
- Titel, Ort und Tag stimmen. Lange Titel sind abgeschnitten, der Rest steht in
  der Adresse. Ab und zu steht dort statt des Titels die Überschrift einer Liste,
  „… gebraucht kaufen“. Dann gilt die Adresse.
- Die Suchmaschine kennt nur einen Teil der Anzeigen. Der Link führt zu allen.

### Die Produktseite bei Google

- Sie nennt alle Händler mit Versandkosten und direkter Adresse, die Verteilung
  der Sterne, ein paar Meinungen und Videos.
- Gemessen war der günstigste Händler dort 50 € billiger als der günstigste
  Treffer der gewöhnlichen Suche.
- Man braucht einen Schlüssel, der mit jedem Treffer kommt. Nach 19 Stunden galt
  er noch. Wie lange überhaupt, ist offen.

## Der erste ganze Lauf

„Heißluftfritteuse mit zwei Körben“, Zustand egal, Ziel 120 €, Gebrauchtes
höchstens 80 €, eine Suchanfrage, alle Quellen, KI-Hilfe auf „Sparsam“.

| | |
|---|---|
| Dauer | 68 Sekunden, davon etwa 60 für die KI-Hilfe |
| Suchen | 4 |
| Gefunden | 115 Angebote, davon 1 doppelt |
| Passend mit Preis | 73 (63 neu, 10 gebraucht) |
| Anzeigen ohne Preis | 9 |
| Aussortiert | 20 |
| Gefragt | 12 |
| KI-Hilfe | 4 Antworten, 0,9 US-Cent für rund 90 Titel |

Die KI-Hilfe hat Geräte mit einem und mit drei Körben weggelassen und gefragt, wo
der Titel nichts über die Körbe sagt. Das können Regeln nicht.

### Was daran nicht gut war, und was jetzt anders ist

| Vorher | Jetzt |
|---|---|
| Sechs Händler mit demselben Gerät waren sechs Einträge, weil nur ein Titel die Modellnummer nennt | Was auf derselben Produktseite steht, ist ein Eintrag |
| „EY905D“ und „EY905“ für dasselbe Modell, aus zwei Anfragen an die KI-Hilfe | Jede Anfrage kennt die Modelle aus der vorigen |
| „mit 50 Stück Papiereinlagen“ galt als Packung mit 50 Fritteusen | Was nur dabeiliegt, zählt nicht als Menge |
| Empfohlen war ein namenloses Gerät vor einer Marke mit guten Bewertungen, für 6 € weniger | Ein Titel ohne Marke zählt gegen das Angebot |
| Neben einer gebrauchten Empfehlung fehlte das beste neue Gerät | „Lieber neu“ steht immer daneben, und umgekehrt |
| Sechs der zwölf Fragen betrafen Geräte für 196 bis 354 € | Gefragt wird bis zum Anderthalbfachen des Ziels, der Rest steht unter „Aussortiert“ |

Die Wiederholung mit denselben Suchen kam aus dem Zwischenspeicher des Anbieters
und kostete keine.

## Die erste Suche nach einem Handy

2027-01-01, im Betrieb: ein Modell, neu, eine Suchanfrage bei Google Shopping, ohne
KI-Hilfe. Von 40 Angeboten waren **neun** das gesuchte Gerät zu einem Kaufpreis.

| | |
|---|---|
| Der Titel nennt einen Vertrag oder Tarif | 24 |
| Ein Händler, der nur mit Vertrag verkauft, und der Titel sagt es nicht | 2 |
| Das größere Modell gleichen Namens | 5 |
| Das gesuchte Gerät | 9 |

Die Regel kannte nur die Wörter „mit Vertrag“ hintereinander und fand damit sieben.
Zehn waren zu billig, um glaubhaft zu sein. Die übrigen 14 falschen galten als
passend, und das billigste davon, ein Gerät mit Vertrag für ein Drittel des
üblichen Preises, **wurde aufs Handy gemeldet**.

Tarife stehen in vielen Formen im Titel: „mit Handyhelden Vertrag“, „mit otelo
Start“, „mit o2 Mobile Unlimited M“, „Allnet-Flat“, „100GB Datenvolumen“. Erkannt
werden sie jetzt alle, außer der Titel sagt „ohne Vertrag“. Ein Titel, in dem auf den
gesuchten Namen „Max“, „Plus“, „Lite“ oder „FE“ folgt oder aus der 9 eine „9a“ wird,
meint ein anderes Gerät.

Nicht erkannt wird ein Vertrag, den weder Titel noch Händler verraten. Dafür gibt es
die Untergrenze beim Preis, „Passt nicht“ und die KI-Hilfe.

Am selben Tag bei einem anderen Produkt: Ein Pflichtwort mit drei Buchstaben warf 66
von 120 Angeboten weg, acht davon zu Unrecht. Es steckte in der Zusammensetzung, nach
der auch gesucht wurde, und kurze Wörter zählten nur für sich allein. In den Namen,
unter denen das Produkt selbst läuft, zählen sie jetzt auch.

## Drei falsche Meldungen an einem Tag

2027-01-01, im Betrieb, ohne KI-Hilfe: fünf Produkte, vier Meldungen. Drei davon
waren falsch, jede auf eine andere Art, und jede stand ganz oben, weil das Falsche
das Billigste ist.

| Gemeldet wurde | Was fehlte | Seitdem |
|---|---|---|
| ein Handy mit Vertrag | siehe oben | |
| ein Gerät, dem das Wichtigste ausgebaut war, „for parts“, „as is“ | Die Liste für Defektes kannte nur wenige und nur deutsche Wörter | die üblichen in beiden Sprachen, und „ohne“ das, wonach das Produkt heißt |
| ein Bauteil statt des ganzen Geräts | Die Beschreibung aus dem Chat verlangte nur das Bauteil | der Chat verlangt die Sache selbst; für Rechner und Grafikkarte kennt es die Regel auch so |

Daneben:

- **Ein Produkt hatte keinen Preis, obwohl 78 Angebote gefunden waren.** Gesucht war
  nur Gebrauchtes, mit einem Ziel und einer Obergrenze für Gebrauchtes. Alle lagen
  darüber und fielen weg. Die Obergrenze gilt jetzt nur noch neben Neuem; sonst ist
  das Ziel die Grenze.
- „3X 24GB“ wurde als drei mal 24 GB gelesen, weil das X groß war.
- „FE“ galt auch bei Grafikkarten als anderes Modell. Das war die Regel aus derselben
  Nacht. Dort ist es die Ausgabe des Herstellers und derselbe Chip.

**Vorausgedacht statt abgewartet:** Mit erdachten Titeln durchgespielt, was bei einem
gesuchten Computer als Nächstes durchkäme. Es waren Laptops, die sich nur nach ihrer
Baureihe nennen, die Karte mit „PC“ dahinter, der Computer „ohne Grafikkarte“ und
Aufrüst-Kits. Ein Laptop verrät sich am Prozessor (`5800H`, `i7-11800H`) oder an der
Größe des Bildschirms. An 331 echten Titeln dreier Produkte ändert sich dadurch kein
Urteil. Wie oft so etwas vorkommt, ist nicht gemessen.

Welche Wörter noch fehlen, zeigt erst der Betrieb. Eine Liste wird nie vollständig.
Deshalb liegt seit demselben Tag etwas darunter, das ohne Wörter auskommt.

**Der übliche Preis.** Was weniger als ein Fünftel dessen kostet, was dasselbe Ding
sonst kostet, wird nicht mehr geglaubt. Unter der Hälfte steht ein Hinweis daneben,
auch in der Nachricht. An den drei Meldungen nachgerechnet:

| Gemeldet wurde | Anteil am Üblichen | Damit |
|---|---|---|
| das ausgeschlachtete Gerät | 9 % | aussortiert |
| das Handy mit Vertrag | 33 % | gemeldet, mit dem Hinweis |
| das Bauteil statt des Geräts | über 50 % | gemeldet wie zuvor |

Bei dem ausgeschlachteten Gerät kostet das Übliche das Vierfache des Preisziels. Am
Ziel allein gemessen war dort noch ein Fünfundzwanzigstel davon glaubhaft. Von den
Angeboten dreier Produkte fiel kein richtiges weg; das günstigste davon lag bei 58 %
des Üblichen.

**Die KI-Hilfe**, zur Probe auf „Sparsam“ mit 18 echten Titeln: Das ausgeschlachtete
Gerät und das einzelne Bauteil hat sie erkannt. Den Vertrag konnte sie nicht
erkennen, denn der Titel verrät ihn nicht. Zuerst hielt sie richtige Karten für
andere Modelle, weil gesucht nur der Chip war. Seit sie weiß, dass dann jede Ausgabe
passt, stimmen 17 von 18 Antworten, und bei der letzten fragt sie zu Recht. Das
kostete 0,24 US-Cent.

## Was ein Titel offenlässt, steht meist auf der Seite

2027-01-01, im Betrieb: neun offene Fragen, alle zu einem Produkt und alle dieselbe.
Verlangt war eine Mindestgröße. Die Titel nannten Modelle, die es in einer kleinen und
in einer großen Ausführung gibt, und sagten nicht, in welcher. Die neun Angebote
standen auf sieben Seiten. Drei Seiten bei Google und ein Artikel bei eBay, zum
Nachsehen geöffnet, sagten:

| | Seite 1 | Seite 2 | Seite 3 | eBay |
|---|---|---|---|---|
| Händler, jeder mit eigenem Titel | 13 | 13 | 13 | 1 |
| davon nennen die Größe im Titel | 12 | 12 | 13 | – |
| Merkmale | 10 | 9 | 9 | 13 |
| Beschreibung | ja | nein | nein | kurz |
| Größe laut Merkmalen | groß | beide | groß | – |
| Größe laut Händlern | groß | groß | beide | – |

- **Der Titel des Händlers ist auf der Seite länger** als der in der Trefferliste, bei
  allen fünf, die sich vergleichen ließen. Welcher zu einem Treffer gehört, sagen Name
  und Preis zusammen.
- **Die Seite gehört zum Produkt, nicht zum Händler**, und Google legt mehrere
  Ausführungen auf eine. Die dritte nennt in den Merkmalen nur die große, und zwei der
  dreizehn Händler verkaufen dort die kleine. Deshalb zählt ein Merkmal nur, wenn ihm
  auch kein Händler derselben Seite widerspricht.
- Bei eBay stehen die Angaben des Verkäufers da, auch der Zustand in Worten. Die
  ausführliche Beschreibung liegt auf einer eigenen Seite und wird nicht geholt.
- Jede Seite kostet eine Suche, auch für mehrere Händler darauf.

Für sechs der neun Fragen lag damit die Seite vor. **Fünf davon beantwortet die
KI-Hilfe auf „Sparsam“**, in vier Durchgängen jedes Mal gleich. Die sechste bleibt zu
Recht: Dieser Händler steht mit diesem Preis nicht auf der Seite, und dort gibt es
beide. Bis die Anweisung an die KI-Hilfe so weit war, kostete das Probieren rund
15 US-Cent.

Der günstigste Treffer desselben Produkts nannte seine Größe auch nicht und galt
trotzdem als passend, weil es dieses Modell meistens in der großen gibt. An seinem
Preis hing alles. Deshalb wird der günstigste jetzt auch ohne Zweifel nachgesehen.

Gewählt und nicht gemessen sind die Grenzen: zehn Seiten je Produkt und Lauf, drei
Prüfungen des günstigsten.

## Dasselbe Modell nur einmal

Ohne KI-Hilfe wird ein Modell an seiner Typenbezeichnung erkannt. Bis zum 01.01.2027
galt das nur für Bezeichnungen in einem Stück. Händler schreiben sie aber auch mit
Leerzeichen, „DHP 484 RTJ“, und dann stand dasselbe Modell bis zu sechsmal in der
Liste. An echten Titeln gezählt:

| | Angebote | Einträge vorher | nachher |
|---|---|---|---|
| ein Produkt im Betrieb | 45 | 45 | 32 |
| [Reifen nach Marke](serpapi-response.md) | 40 | 31 | 20 |
| [Kopfhörer](serpapi-response.md) | 40 | 7 | 7 |

Dabei fiel ein schwererer Fehler auf, den noch kein eigenes Produkt getroffen hatte:
**Verschiedene Modelle galten als eins.** „ECAM22.110.B“ und „ECAM22.360.S“ wurden
am Punkt abgeschnitten, von „GSR 18V-55“ und „GSB 18V-55“ blieb nur der Akku, und
„DVB-T2“, „EN14604“ oder „RAL7016“ sahen aus wie Bezeichnungen. Angezeigt worden
wäre das eine zum Preis des anderen, auch mit KI-Hilfe.

Im Betrieb kam am selben Tag mehr davon zum Vorschein: „GDDR6“, „WIN11“ und „INNO3D“
galten auch als Bezeichnung. 26 verschiedene Geräte standen als eines in der Liste,
mit dem Preis des billigsten und den Sternen des besten. Eine Durchsicht von 1219
gesammelten Titeln fand danach noch fünf: „16GB/512GB“, „RAM 3600“, ein Netzteil und
zweimal den Monitor, der einem Rechner beiliegt. Kein richtiges Paar ging verloren.

Im Zweifel bleibt ein Angebot allein. Ein verpasstes Paar steht doppelt in der
Liste, ein falsches nennt einen falschen Preis.

## Tests und Bewertungen

Für ein Modell geholt: 4,5 Sterne aus 1339 Bewertungen mit ihrer Verteilung,
sieben Testberichte, zwei Meinungen, 13 Händler mit Versand, in wenigen Sekunden.
Das waren zwei Suchen und 0,07 US-Cent für die Zusammenfassung.

- Unter den Testberichten stand auch eine Seite von Amazon. Was ein Händler über
  seine Ware schreibt, ist kein Test, und die großen werden jetzt weggelassen.
- Von zwölf Videos waren die meisten in anderen Sprachen oder Werbung. Gezeigt
  werden bis zu vier, die im Titel einen Test versprechen.

## Was die KI-Hilfe kostet

Gemessen auf der Stufe „Sparsam“ mit `claude-haiku-5-5`, nach den Listenpreisen
vom Dezember 2026:

| Wofür | Kosten |
|---|---|
| Erster Lauf eines Produkts mit allen Quellen | rund 1 US-Cent |
| Jeder weitere | nur neue Titel, etwa ein Hundertstel Cent je Titel |
| Tests zu einem Modell zusammenfassen | unter einem Zehntel Cent |

„Gründlich“ ist nicht gemessen. Nach den Listenpreisen kostet dieselbe Menge Text
das Vierzigfache.

## Was offen bleibt

- **Ob der fertige Link zu Kleinanzeigen die Suche richtig ausfüllt.** Ein
  Programm darf ihn nicht öffnen. Das zeigt der erste Klick.
- **Wie viele Anzeigen die Suchmaschine auslässt.** Gemessen ist nur, was sie
  kennt. Ob `"€ VB"` in der Anfrage solche mit festem Preis verdrängt, ist auch
  nicht gemessen.
- **Ob Google Händler unter dem falschen Produkt führt.** Auf den geöffneten
  Seiten ist nichts dergleichen aufgefallen. Nennt ein Titel selbst ein Modell,
  gilt trotzdem dieses.
- **Wie oft eine Seite die offene Angabe enthält.** Geöffnet wurden vier, alle zu
  Dingen mit festen Merkmalen. Bei Möbeln oder Kleidung kann es anders sein.
- **Was die Suchmaschine zu einem abgelaufenen Schlüssel sagt.** Kommt nichts
  zurück, wird die Seite erst nach der nächsten Suche wieder versucht.
- **Die Gewichte der Empfehlung** sind gewählt und nicht gemessen, ebenso das
  Anderthalbfache bei den Fragen und das Fünftel und die Hälfte des üblichen Preises.
