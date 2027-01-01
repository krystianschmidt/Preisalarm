## Context

Bis hierher galt „Regeln entscheiden, kein Modell“ ohne Ausnahme, und ein Angebot wurde vergessen, sobald es abgelehnt war. Beides war richtig für eine Suche nach vier Reifen mit Maß und Marke. Für „ein guter Airfryer, gern gebraucht“ reicht es nicht: Ob ein Titel das Gerät meint oder dessen Korb, lässt sich nicht an Wörtern abzählen, und welches Modell dahintersteckt, auch nicht.

## Goals / Non-Goals

**Goals:**

- Wer eine Art von Gerät sucht, sieht Modelle und nicht Titel.
- Die Empfehlung nennt ihre Gründe.
- Gebrauchtes ist gleichwertig dabei, auch von Kleinanzeigen.
- Ohne KI-Hilfe bleibt alles benutzbar und kostenlos.

**Non-Goals:**

- Ein eigenes Urteil des Modells über Produkte. Es fasst zusammen, was gefunden wurde.
- Automatisches Abrufen von Kleinanzeigen. Deren Bedingungen verbieten es.

## Decisions

### D1: Drei haben etwas zu sagen, in fester Reihenfolge

Der Nutzer, dann die Regeln, dann die KI-Hilfe. Das Nein der Regeln steht: Preis, Währung, Zustand und Maße sind Tatsachen. Die KI-Hilfe kann ablehnen, was durchkam, und die Frage erledigen, ob eine zu offene Beschreibung gemeint ist. Eine fehlende Größe kann sie nicht ergänzen, das bleibt eine Frage.

*Verworfen:* **Das Modell entscheidet alles.** Dann wäre ohne Modell nichts entschieden, und niemand könnte sagen, warum. **Kein Modell.** Dann bleibt jedes Zubehör, das die Wortliste nicht kennt, ein Treffer oder eine Frage.

Schützt: „Regeln entscheiden“ dort, wo es um Tatsachen geht, und „im Zweifel fragen“.

### D2: Die KI-Hilfe sieht nur, wie ein Angebot beschrieben ist

Den Titel und, wenn dort nachgesehen wurde, was auf der Seite steht. Keinen Preis, keinen Händler. Ein Urteil wird je Wortlaut gespeichert, damit ihn niemand zweimal bezahlt. Hinge es am Preis, lehnte ein Urteil über die Hülle für 15 € auch das Telefon gleichen Namens ab.

### D3: Jedes Angebot wird gemerkt, auch das abgelehnte

Die Tabelle `offers` hält fest, was gefunden wurde und was daraus wurde. Nach jeder Änderung an Regeln, Antworten oder Modellen wird alles neu beurteilt, ohne Suche. Dadurch wirkt eine Regel sofort, gilt für die Preise von gestern mit und lässt sich samt Wirkung zurücknehmen.

*Verworfen:* **Weiter nur Treffer speichern.** Dann weiß niemand, was eine gelockerte Regel gebracht hätte, und die nächste Suche kostet wieder.

### D4: Ein Ja erledigt, was heute dagegen sprach

Gespeichert wird, welche Einwände der Nutzer beiseitegelegt hat. Kommt morgen ein anderer dazu, etwa weil das Angebot jetzt gebraucht ist, zählt er. Deshalb muss eine Änderung am Produkt keine Antwort mehr wegwerfen.

*Verworfen:* **Wie bisher alle Antworten verwerfen, sobald sich eine Regel ändert.** Es stellte dieselben Fragen noch einmal und brauchte einen Warnhinweis vor dem Speichern.

### D5: Ein Preis ist eine Tatsache, die Abwägung eine Meinung

Gewogen wird nur für Reihenfolge und Empfehlung. Ziel, Verlauf und Nachricht gehen nach dem Preis, wie er ist. Alle Gewichte sind gewählt und nicht gemessen; das steht so auch im Programm.

### D6: Der Preis einer Anzeige steht hinter ihrem eigenen Titel, oder er fehlt

Die Beträge im Auszug bei Google gehören meist zu anderen Anzeigen auf derselben Seite. Nur einer ist der eigene: der direkt hinter dem eigenen Titel. Mit `"€ VB"` in der Anfrage zeigt Google diese Zeile bei etwa jeder zweiten Anzeige. Die übrigen stehen ohne Preis da. Dazu kommt ein fertig ausgefüllter Link, den der Nutzer selbst öffnet.

Der Preis wird gezeigt, sortiert und gemeldet, aber nicht gemessen. Er ist Verhandlungssache, und niemand sieht nach, ob es die Anzeige noch gibt. Im Verlauf stünde sonst ein Tiefstpreis, den es nicht mehr gibt.

*Verworfen:* **Irgendeinen Betrag aus dem Auszug nehmen.** In der ersten Messung war er jedes Mal falsch. **Die Seite abrufen.** Verboten. **Anzeigen in den Verlauf aufnehmen.** Siehe oben.

### D7: Ohne Limit keine KI-Hilfe

Sie ist aus, bis jemand sie einschaltet. Der Verbrauch wird je Antwort mitgeschrieben und nach der Preisliste gerechnet, das Limit gilt für den Kalendermonat. Ist es erreicht, entscheiden wieder die Regeln, und die App sagt warum.

### D8: Kein teures Angebot wird mehr abgelehnt

Es gab eine Obergrenze beim Fünffachen des Ziels. Wer sein Ziel senkte, sah deshalb plötzlich eine leere Seite. Ein teures Angebot sagt selbst, dass es teuer ist, und wird nie gemeldet. Unten bleibt die Grenze: Was unglaubwürdig billig ist, ist meist etwas anderes.

### D9: Was üblich ist, sagen die Angebote und nicht das Preisziel

Das Preisziel ist ein Wunsch. Liegt es weit unter dem Markt, geht auch durch, was ein Zehntel des Üblichen kostet, und wird als Schnäppchen gemeldet. Deshalb zählt zusätzlich, was dasselbe zuletzt gekostet hat: Unter einem Fünftel davon wird ein Angebot nicht geglaubt, unter der Hälfte steht ein Hinweis daneben und in der Nachricht.

Verglichen wird nur Gleiches, also dasselbe Modell oder dieselbe Variante und Gebrauchtes mit Gebrauchtem. Was verschwunden ist, zählt zwei Monate weiter mit. Jede Suche bringt eine andere Auswahl, und sonst kippte ein Urteil von Lauf zu Lauf.

*Verworfen:* **Eine Grenze bei der Hälfte.** Das echte Schnäppchen wäre weg, bevor es jemand sieht. **Nur der Hinweis.** Dann bliebe das ausgeschlachtete Gerät der beste Preis und der Tiefstpreis. **Der Durchschnitt.** Ein einzelner Mondpreis verschiebt ihn.

### D10: Erst nachsehen, dann fragen

Im Betrieb betrafen neun von neun Fragen dieselbe Angabe, und meistens stand sie auf der Seite des Angebots. Diese Seite kostet eine Suche. Geöffnet wird sie deshalb nur, wo sonst gefragt würde, und für den günstigsten Treffer: Nach seinem Preis richtet man sich, und was etwas anderes ist, kostet weniger. Was dort steht, bleibt beim Angebot und wird kein zweites Mal geholt.

Die Seite gehört zum Produkt und nicht zum Händler. Nennt sie einen Wert, gilt er für alle darauf. Nennt sie mehrere, entscheidet der Titel des Händlers, und sagt der auch nichts, wird gefragt.

Geplante Suchen gehen vor. Sonst wäre das Kontingent Mitte des Monats für Nachfragen verbraucht, und niemand suchte mehr.

*Verworfen:* **Jede Seite öffnen.** Das wären vierzig Suchen je Lauf. **Was das Modell über das Gerät zu wissen meint.** Oft stimmt es, aber niemand könnte nachsehen, woher es kommt. **Den Shop selbst aufrufen.** Gesucht wird nur über den Suchanbieter.

## Risks / Trade-offs

- **Ein Modellname aus einem Titel kann falsch sein.** Ohne KI-Hilfe wird nur gruppiert, was eine Typenbezeichnung trägt; im Zweifel bleibt ein Angebot allein.
- **Mehr Quellen verbrauchen mehr Suchen.** Das Formular zählt mit, bevor man speichert, und der Suchplan rechnet es auf den Monat hoch.
- **Nachsehen macht einen Lauf teurer, als vorher feststeht.** Am Knopf steht deshalb eine Spanne, und es lässt sich ausschalten.
- **Die Preisliste im Programm kann veralten.** Der Verbrauch ist eine Schätzung und wird so genannt. Was wirklich abgerechnet wird, steht beim Anbieter.
