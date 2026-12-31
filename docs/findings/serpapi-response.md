# SerpApi: was echte Antworten zeigen

Stand: 2026-12-31. Grundlage sind vier echte Suchen mit zusammen 160 Treffern.
Bis dahin folgte die Zuordnung der Felder der
[Dokumentation des Anbieters](https://serpapi.com/shopping-results). Die
Antworten liegen unverändert in `fixtures/`; Schlüssel und Kontodaten enthalten
sie nicht.

| Zeit (UTC) | Suche | Datei | Treffer | davon gebraucht |
|---|---|---|---|---|
| 01:48 | Winterreifen 205/55 R16 Continental | `serp-winterreifen-continental.json` | 40 | 13 |
| 01:51 | Winterreifen 205/55 R16 | `serp-winterreifen-generic.json` | 40 | 0 |
| 01:52 | Sony WH-1000XM5 | `serp-sony-xm5.json` | 40 | 14 |
| 02:51 | Winterreifen 205/55 R16 Continental | `serp-winterreifen-continental-spaeter.json` | 40 | 13 |

Verbraucht sind damit vier der 250 kostenlosen Suchen des Monats. Eine Antwort
brauchte 0,5 bis 1,4 Sekunden.

## Die Felder

| `RawOffer` | Feld der Antwort | Vorhanden in | |
|---|---|---|---|
| `title`, `rawTitle` | `title` | 160 von 160 | |
| `price` | `extracted_price` | 160 | immer eine Zahl |
| `currency` | gelesen aus `price` | 160 | immer „9.999,99 €“ |
| `merchant` | `source` | 160 | Name des Händlers, bei eBay oft mit Verkäufer |
| `url` | `product_link` | 160 | Googles Seite zum Angebot, mit Leerzeichen in der Adresse |
| `thumbnail` | `thumbnail` | 160 | |
| `secondHand` | `second_hand_condition` | 40 | „gebraucht“ oder „erneuert“, sonst fehlt das Feld |
| `price`, `currency` | `alternative_price` | 2 | der Preis eines Händlers, der in anderer Währung verkauft |
| `monthlyRate` | `installment` | 0 | nur aus der Dokumentation bekannt |

- **`link` kam nie vor.** Es bleibt der Ersatz, falls `product_link` fehlt.
- **Versandkosten kamen nie vor.** Die Dokumentation nennt dafür `delivery`. Die
  Angebotsliste sagt deshalb, dass ihre Preise ohne Versand sind.
- **Neben `alternative_price` ist der Euro-Betrag nur umgerechnet.** Zwei von 40
  Kopfhörer-Angeboten kamen aus Jordanien und Tansania und standen als
  448,05 € und 363,16 € in der Liste. Es zählt der Preis in der Währung des
  Händlers, und die Währungsregel lehnt ihn ab.
- Händler und Bild bleiben im Schema entbehrlich, weil die Dokumentation sie
  nicht zusagt.

## Woran man ein Angebot wiedererkennt

Nicht an der Adresse. Die erste Fassung ging davon aus, und eine zweite Messung
nach einer Stunde hat es widerlegt:

| Von 38 wiedergefundenen Angeboten | hatten dieselbe |
|---|---|
| Adresse | 36 |
| Produktnummer (`product_id`) | 36 |
| Angebotsnummer (`headlineOfferDocid` in der Adresse) | 38 |

Zwei Angebote hatte Google inzwischen einem anderen Produkt zugeordnet. An der
Adresse erkannt, käme ihre beantwortete Frage wieder, und eine Ablehnung gälte
nicht mehr. Die Adresse enthält außerdem die Suchworte: Zwei Suchen desselben
Produkts liefern dasselbe Angebot unter zwei Adressen.

Deshalb gilt die Angebotsnummer ([offer-key.ts](../../src/lib/offer-key.ts)). In
jeder Antwort waren alle 40 verschieden, während sich `product_id` wiederholt (36
verschiedene, bei den Kopfhörern 35).

## Was die Regeln daraus machen

Mit den Spezifikationen, die der Definitionschat dafür liefert: vier neue
Winterreifen von Continental, Michelin oder Goodyear, und ein neuer Kopfhörer.

| | Reifen, Suche mit Marke | Reifen, Suche ohne Marke | Kopfhörer |
|---|---|---|---|
| **Angenommen** | 6 | 0 | 20 |
| Abgelehnt: nicht neu | 15 | 0 | 14 |
| Abgelehnt: andere Marke | 5 | 37 | – |
| Abgelehnt: fremde Währung | 0 | 0 | 2 |
| Abgelehnt: Preis unplausibel | 0 | 0 | 1 |
| Gefragt: Größe steht nicht im Titel | 9 | 3 | – |
| Gefragt: Stückzahl unklar | 5 | 0 | 3 |

Das Urteil über jedes dieser 120 Angebote ist als Test festgehalten
([real-offers.test.ts](../../tests/match/real-offers.test.ts)). Wer eine Regel
ändert, sieht dort, was sie mit echten Titeln macht.

- **Eine Suche ohne Marke ist vergeudet, wenn eine Marke verlangt ist.** Der
  Definitionschat bekommt das gesagt und schreibt eine Suchanfrage je Marke.
- **Bei der Suche mit Marke wird anfangs etwa ein Drittel gefragt**, 14 von 40.
  Eine Stunde später waren 2 der 40 Angebote neu. Beantwortete Fragen kommen
  nicht wieder.
- **Die Größe fehlt oft:** in 10 von 40 Titeln der Suche mit Marke und in 39 von
  40 ohne. So ein Angebot steht meist für alle Größen zum Preis der günstigsten.
- **Die Saison** war in 62 von 80 Reifentiteln zu erkennen. Die übrigen 18 waren
  ebenfalls Winterreifen, nur allein am Modellnamen („IceContact“). Ein
  Sommerreifen war nicht dabei, eine verpasste Ablehnung also auch nicht.
- **Die Preisgrenzen** (das 0,15- bis 5-Fache des Ziels) haben ein Angebot
  aussortiert: 15,71 € für einen Kopfhörer. Eng wurde es an keiner Stelle.

## Was erst echte Titel gezeigt haben

| Titel oder Wert | Vorher | Jetzt |
|---|---|---|
| „2-er Satz Continental …“, 182,72 € | galt als Satz aus vier und damit halb so teuer | zwei Stück, vier kosten 365,44 € |
| „4 Winterreifen Continental …“ | Stückzahl nicht erkannt | vier |
| „Doppelpack“, wo einer gesucht ist | halber Preis | der Preis des Doppelpacks |
| „ContinentalWinter Contact“ | Marke nicht erkannt | Continental |
| „1x 205/55R16 94H … 6-6,5mm“ | neu | gebraucht, denn an neuen Reifen misst niemand das Profil |
| Titel, über 1000 Pixel breit | schob die Spalte daneben aus dem Bild | wird abgeschnitten |
| Adresse mit bis zu 347 Zeichen | stand ausgeschrieben in der Nachricht aufs Telefon | öffnet sich beim Antippen |

Alle Schreibweisen von Stückzahlen stehen in
[price-unit-patterns.md](price-unit-patterns.md).

## Fehler, leer oder aufgebraucht

Laut [Dokumentation](https://serpapi.com/api-status-and-error-codes). Keiner
dieser Fälle ist bisher wirklich eingetreten.

| Was zurückkommt | Was es hier bedeutet |
|---|---|
| `error` bei `search_metadata.status: "Success"`, oder `total_results: 0` | Die Suche lief und fand nichts: null Angebote, kein Fehlschlag |
| `error` bei jedem anderen Status | Fehlschlag, mit dem Text des Anbieters |
| Status 429 mit Text über die monatlichen Suchen | Kontingent aufgebraucht |
| Status 429 mit anderem Text | Für diese Stunde gedrosselt |

Fehlt `shopping_results` ohne einen solchen Hinweis, ist das ein Fehler und kein
leeres Ergebnis. So sähe es aus, wenn der Anbieter das Feld umbenennt.

Zur Grenze je Stunde widersprechen sich die Angaben: Die
[Preisseite](https://serpapi.com/pricing) nennt 50 Suchen, die Kontoabfrage 250.
Der Worker hält sich an 50.

## Was offen bleibt

- **Ob die Angebotsnummer über Tage gleich bleibt.** Gemessen ist eine Stunde.
  Ändert sie sich, kehren beantwortete Fragen zurück. Das wäre im Review sofort
  zu sehen.
- **Ob Googles Link zum richtigen Angebot führt.** Automatisch ließ er sich nicht
  öffnen, Google verlangt dabei einen Menschen.
- **Gebrauchte Ware, die niemand so nennt.** Ein Kopfhörer für 159,99 € mit
  „Ohrpolster NEU“ im Titel war offensichtlich gebraucht und ging als neu durch.
  Solche Angebote lassen sich [ausschließen](falsche-messung-korrigieren.md).
