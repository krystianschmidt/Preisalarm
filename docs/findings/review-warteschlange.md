# Review-Warteschlange — was geprüft ist und was auffiel

Stand: 2026-07-28, Change `review-warteschlange`.

## Geprüft ✓

### Die Schleife schließt sich

Das ist die Behauptung, ohne die der ganze Change wertlos wäre: Eine Antwort
muss verhindern, dass dieselbe Frage wiederkommt. Kein einzelner Unit-Test
beobachtet das über zwei Läufe hinweg gegen echte Speicherung, deshalb gibt es
`pnpm review:check` (injizierte Suche, **kein SerpApi-Verbrauch, kein Key**).

```
Lauf 1 : 1 Frage(n), 0 Preispunkt(e)
Antwort: angenommen, 1 Stück
Lauf 2 : 0 Frage(n), 3 Preispunkt(e)

OK  Die beantwortete Frage kommt nicht zurück.
OK  Das bestätigte Angebot wird weiter gemessen.
```

Beides zusammen ist der Punkt. Eine Unterdrückung, die auch das Messen
einstellt, hätte das Problem der Warteschlange gelöst, indem sie ein Loch in
den Preisverlauf reißt — beginnend an dem Tag, an dem der Nutzer hilfreich war.

### Gruppierung unscharfer Produkte

Gegen die Seed-Daten:

```
offen gesamt     : 4
Angebots-Fragen  : 2
Spez-Fragen      : 1  (deckt 2 Angebote ab)
```

Die beiden `not-discriminating`-Einträge des Laufschuh-Produkts werden zu
**einer** Frage zusammengefasst. Einzeln beantwortet käme sie beim nächsten
Angebot unverändert wieder — das Produkt ist unscharf, nicht das Angebot.

### Rücknahme

Vollständig: Preispunkt, Entscheidung in `matches` und die gelernte Regel
werden entfernt, das Produkt steht danach byte-gleich da wie vorher (Test
`leaves the product exactly as it was before the answer`).

## Beim Ausführen gefunden

### Die Rücknahme scheiterte am Fremdschlüssel

`review_items.price_point_id` referenziert den Preispunkt. Das im Schema
deklarierte `ON DELETE SET NULL` war **nie in der Datenbank angekommen**:
SQLite kann per `ALTER TABLE` keine Fremdschlüsselklausel nachrüsten, und
drizzle-kit hatte sie beim Generieren stillschweigend weggelassen.

Die Rücknahme löschte den Preispunkt, solange das Item ihn noch referenzierte —
sofortiger Constraint-Fehler, die ganze Transaktion scheiterte. Fünf Tests
fielen gleichzeitig um.

Behoben durch die richtige Reihenfolge (erst Referenz lösen, dann löschen)
statt durch Verlass auf eine Klausel, die nie existierte. Das Schema
deklariert jetzt, was tatsächlich in der Datenbank steht.

**Der Kaskadentest hätte das nie gefunden**, weil er `price_point_id` gar nicht
setzte. Er setzt sie jetzt.

## Aufgefallen — inzwischen behoben

### Ein Angebot in mehreren Suchanfragen erzeugt mehrere Preispunkte

> **Behoben im Change `doppelte-preispunkte` (2026-07-29.)** Der Loop-Check
> meldet jetzt `1 Preispunkt(e), 1 Treffer` statt `3 / 3`, und die zwei
> übersprungenen Wiederholungen erscheinen als eigene Zeile. Der ursprüngliche
> Befund bleibt unten stehen, weil er beschreibt, wie das Verhalten sichtbar
> wurde.
>
> Dabei kam heraus, dass der Befund unten **zu weit ging**: Die Alarm-Dedup
> war nie betroffen. `announcementAlreadySpent` läuft rückwärts bis zum ersten
> Punkt über dem Ziel und findet den bereits alarmierten Punkt weiterhin —
> Duplikate verlängerten den Weg, nicht das Urteil. Die tatsächlichen Folgen
> waren ein Chart, der aus drei identischen Punkten eine Historie machte, und
> eine Zusammenfassung, die drei Treffer für eine geschriebene Zeile meldete.

Im Loop-Check oben: **3 Preispunkte für ein einziges Angebot**, einer je
Suchanfrage der Spezifikation.

**Vorbestehend, nicht durch diesen Change verursacht.** `handleOffer` schreibt
im Accept-Pfad pro Angebot-Vorkommen einen Preispunkt, und
`runPipelineForProduct` durchläuft jede Suchanfrage einzeln. Ein akzeptiertes
Angebot, das in zwei Anfragen auftaucht, verhielt sich immer schon so.
`upsertMatch` dedupliziert den Treffer, aber nichts dedupliziert Preispunkte
innerhalb eines Laufs.

**Warum das zählt:** Der Verlauf zeigt denselben Preis mehrfach zum selben
Zeitpunkt. Für den Chart harmlos, für „niedrigster je gemessener Preis" und
für die Alarm-Dedup nicht offensichtlich harmlos — `decideAlert` läuft über
die Historie.

Sichtbar wurde es erst hier, weil vorher nie zwei Läufe mit derselben
injizierten Antwort gegen dieselbe Datenbank liefen. Gehört in einen eigenen
Change, nicht in diesen.

## Nicht geprüft ✗

### Der echte Suchweg

`pnpm review:check` injiziert die Suche. Ob eine echte SerpApi-Antwort
Angebote liefert, die der Filter als `uncertain` einstuft, ist weiterhin offen
— siehe [serpapi-response.md](serpapi-response.md). Die Warteschlange wurde
also mit Angeboten geprüft, die dem entsprechen, was der Code *erwartet*.

### Die Oberfläche im Browser

Server-Komponenten, Server Actions und das View-Modell sind getestet und
`pnpm build` ist grün. Ob sich die Karten tatsächlich gut bedienen lassen —
Umschalter, Toast, Rücknahme — hat niemand angesehen. Dafür:

```
pnpm db:seed && pnpm dev     → http://localhost:3000/review
```

Erwartet: eine Gruppenkarte „Laufschuhe" mit zwei gelisteten Angeboten und
ohne Ja/Nein-Knöpfe, darunter zwei Einzelkarten — eine davon fragt nach der
Stückzahl, weil ihre Einheit ungeklärt ist.
