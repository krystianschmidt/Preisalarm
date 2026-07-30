# Wie ein Preisziel ohne Einheit überleben konnte

Stand 2026-07-30. Die Produktliste zeigte ein Preisziel als nackte Zahl, direkt
neben einem Ist-Preis, der seine Einheit trug:

```
Winterreifen  512,40 € / für 4 Stück    480,00 €   ← nichts
LED-Lampen      5,49 € / pro Stück        4,50 €   ← nichts
```

`price-presentation` verbietet das wörtlich. Trotzdem stand es monatelang da.

## Zwei Gründe, und keiner davon ist Unachtsamkeit

**Der richtige Weg existierte nicht.** `PriceView` bindet Betrag und Label,
damit sie nicht getrennt werden können, und `Price` rendert das Paar — aber in
genau einer Form: rechtsbündig, gestapelt, fett. Das passt in die
Ist-Preis-Spalte und in den Detail-Header. Eine Ziel-Spalte will eine gedämpfte
Zahl, ein Fließtext will sie inline. Beide griffen deshalb auf `view.formatted`
zu. Der Notausgang wurde genommen, weil der Haupteingang zu schmal war —
`PriceInline` ist jetzt der zweite Eingang.

**Kein Seed-Produkt konnte es zeigen.** Alle vier Produkte nutzten `total`, und
die Reifen waren das einzige mit Menge über eins. Deren Ziel stand auf keinem
Screen so, dass das fehlende Label auffällt. Gefunden wurde es beim ersten
Durchlauf von `seed-schwere-zustaende`, das ein per-Stück-Produkt hinzufügte —
also von genau der Änderung, die das Argument prüfen sollte, Komponenten seien
„durch den Durchlauf gegen die Seed-Datenbank abgedeckt".

## Was die Diagnose zweimal korrigieren musste

- **Es waren zwei Defekte, nicht drei.** Das Banner auf der Detailseite setzte
  Betrag und Label von Hand wieder zusammen und gab den richtigen Text aus. Es
  wurde trotzdem umgestellt: Handmontage ist der Schritt, den die Bindung
  beseitigen soll, und ein korrektes Beispiel davon lässt das nächste
  vernünftig aussehen.
- **Es gab einen zweiten Fall in einer anderen Schicht.** Die KPI-Zeile der
  Detailseite baute „Bester Preis", „Preisziel" und „Tiefstpreis" als nackte
  Strings im View-Modell. Der Grep nach `.formatted` konnte das nicht finden,
  weil dort keine Komponente auspackt — die Einheit war eine Ebene *vor* dem
  Rendern verloren. `KeyFigure` ist deshalb jetzt diskriminiert: `kind:
  "price"` trägt einen `PriceView`, `kind: "text"` einen String. Eine
  Händlerzahl und ein Prozentwert haben keine Einheit zu tragen; Geld schon.

## Die Regel und ihre Prüfung

```
grep -rn "\.formatted" app/ src/components/
```

Außerhalb von `primitives.tsx` und der `Delta`-Ansicht muss das leer sein.
Bewusst keine Lint-Regel — die Position des Projekts zu halb funktionierenden
Regeln steht, und dieser Grep hat keine Falsch-Positiv-Form.

Für Zeichenketten-Kontexte ohne Komponente (die Chart-Beschriftung, die in ein
SVG gezeichnet wird) gibt es `formatPriceWithUnit`. Von Hand
zusammenzusetzen ist die Stelle, an der das Label irgendwann wegfällt.

## Was nicht geprüft werden konnte

Die geänderte Ziel-Zeile auf `/alarme` rendert nicht: der einzige Seed-Alarm
trägt kein aufgezeichnetes Ziel. Sie wird begehbar, sobald
`seed-schwere-zustaende` Gruppe 4 einen Alarm mit vollständiger
Vergleichsrechnung schreibt — dieselbe pausierte Änderung, die den Defekt
gefunden hat.

Ebenso ungesehen: die Karte „Zuletzt erreichte Ziele" auf dem Dashboard mit
einem Mehrmengen-Produkt. Im Seed hat kein solches Produkt sein Ziel erreicht,
also zeigt die Karte nur Sony (Menge 1, kein Label nötig). Der Code-Pfad ist
derselbe `PriceInline`; gesehen wurde er dort nicht.
