# Review-Warteschlange — was geprüft ist und was auffiel

Stand: 2026-07-28, Change `review-warteschlange`; überarbeitet 2026-12-30.

## Geprüft ✓

### Die Schleife schließt sich

Das ist die Behauptung, ohne die der ganze Change wertlos wäre: Eine Antwort
muss verhindern, dass dieselbe Frage wiederkommt. Kein einzelner Unit-Test
beobachtet das über zwei Läufe hinweg gegen echte Speicherung, deshalb gibt es
`pnpm review:check` (injizierte Suche, **kein SerpApi-Verbrauch, kein Key**).

```
Lauf 1 : 1 Frage(n), 0 Preispunkt(e), 0 Treffer
Antwort: angenommen, 1 Stück
Lauf 2 : 0 Frage(n), 1 Preispunkt(e), 1 Treffer
Edit   : Pflichtbegriff ergänzt, den kein Angebot erfüllt
Lauf 3 : 0 Frage(n), 0 Preispunkt(e), 0 Treffer

OK  Die beantwortete Frage kommt nicht zurück.
OK  Das bestätigte Angebot wird genau einmal gemessen.
OK  Die Zusammenfassung zählt geschriebene Zeilen, keine Vorkommen.
OK  Nach dem Schärfen wird das früher bestätigte Angebot nicht mehr gemessen.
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

Zurückgenommen wird genau das, was die Antwort angelegt hat: der Preispunkt,
die Entscheidung in `matches` und eine gelernte Regel. Das Produkt steht danach
byte-gleich da wie vorher (Test
`leaves the product exactly as it was before the answer`).

Bis Dezember 2026 ging die Rücknahme in drei Fällen zu weit:

| Fall | Früher | Jetzt |
|---|---|---|
| Der Begriff stand schon vor der Antwort in der Spezifikation | Er wurde entfernt | Er bleibt. Entfernt wird nur eine Regel, die diese Antwort eingetragen hat |
| Der Preis hat einen Alarm ausgelöst | Der Alarm verschwand mit dem Preispunkt | Die Messung wird als zurückgezogen markiert, der Alarm bleibt |
| Die Frage hat sich durch eine Änderung der Spezifikation erledigt | Sie wurde wieder geöffnet | Nicht rücknehmbar: Es gibt keine Antwort, die man zurücknehmen könnte |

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

## Seit 2026-12-31 beantwortet: wie viel ein echter Lauf fragt

`pnpm review:check` injiziert die Suche, die Warteschlange war also nur mit
Angeboten geprüft, wie der Code sie *erwartet*. An 120 echten Angeboten sieht es so
aus: 20 wurden zur Frage, bei der Reifensuche mit Marke 14 von 40, bei den beiden
anderen Suchen je 3. Meist fehlte die Größe im Titel, sonst war die Stückzahl
unklar. Eine Stunde später waren 2 der 40 Angebote neu; der erste Lauf fragt
deshalb am meisten. Einzelheiten in
[serpapi-response.md](serpapi-response.md#was-die-regeln-daraus-machen).

Nicht gemessen ist, wie viele Fragen über Wochen dazukommen.

## Nachtrag 2026-12-30: im Browser durchgespielt

Annehmen mit Stückzahl, Ablehnen, Rücknahme aus der Einblendung und aus der
Antwortliste, der Weg von der Produktfrage in den Editor und zurück, das
Verschwinden der Fragen eines gelöschten Produkts: gegen die Seed-Datenbank, in
Produktions- und Entwicklungsbuild.

Dabei fiel auf, dass **Aufgabe 9.1 abgehakt, aber nie erledigt war**: Die Zahl
offener Fragen am Eintrag „Review“ der Seitenleiste gab es nicht. Die Funktion
dafür war geschrieben und getestet, nur rief sie niemand auf. Sie steht jetzt
dort, und die Seitenleiste lädt nach jedem Seitenwechsel neu. Next behält den
Rahmen sonst, und Zahl wie letzter Lauf blieben auf dem Stand des ersten
Aufrufs.
