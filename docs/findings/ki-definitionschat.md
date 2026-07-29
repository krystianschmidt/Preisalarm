# KI-Definitionschat — was geprüft ist und was nicht

Stand: 2026-07-29, Change `ki-definitionschat`.

## Geprüft ✓

### Der Schlüssel erreicht den Browser nicht

Das war die eine sicherheitsrelevante Behauptung, und sie ist nachgemessen —
nicht angenommen. Nach `pnpm build` über **alle** Client-Chunks:

```
@anthropic-ai            0 Datei(en)
x-api-key                0 Datei(en)
anthropic-version        0 Datei(en)
AnthropicError           0 Datei(en)
```

> **Ein Fehlalarm dabei, von mir selbst ausgelöst:** Die erste Suche nach
> `ANTHROPIC_API_KEY` meldete einen Treffer. Das war der **Name** der Variable
> im deutschen Hinweistext der eigenen Komponente („Es ist kein
> `ANTHROPIC_API_KEY` hinterlegt") — kein Wert, kein SDK. Ein Suchmuster, das
> auf die eigene Fehlermeldung passt, ist kein Befund.

Das SDK taucht auch in den Server-Chunks nicht auf: Next bettet `node_modules`
serverseitig nicht ein, sondern lädt sie zur Laufzeit. Erwartetes Verhalten.

### Die Absicherung dessen, was das Modell erzeugt

44 neue Tests, davon die wichtigsten:

- **Ein erfundener Pflicht-Attributschlüssel wird abgelehnt und benannt.** Das
  ist die schärfste Fehlerquelle dieses Changes: Ein Schlüssel ohne Matcher
  eskaliert *jedes* Angebot zu `uncertain`, und keine Antwort in der
  Review-Warteschlange hilft, weil die Spezifikation das Unprüfbare ist.
- Optionale Attribute bleiben frei — sie entscheiden keinen Treffer.
- Mehr als 5 Suchanfragen werden abgelehnt, nicht gekürzt. Stilles Kürzen
  ergäbe eine Spezifikation, der niemand zugestimmt hat.
- Nichts wird repariert: Eine abgelehnte Spezifikation liefert gar keine
  zurück.
- Die Seed-Spezifikationen bestehen dieselbe Prüfung — Fixtures und dieser
  Pfad widersprechen sich also nicht.

### Anlegen ist transaktional

Preisziel steht doppelt — in `spec_json` und in den gehobenen Spalten, die
Worker und Liste lesen. Beides in einer Transaktion, mit Test, dass beide
dasselbe sagen. Ein Produkt, dessen Ziel die Oberfläche zeigt und der Worker
nicht sieht, hätte nie funktioniert — es gäbe also kein „vorher ging es noch",
an dem es auffiele.

## Nicht geprüft ✗ — und nur ein Key kann es klären

### Wird das abgeleitete Werkzeug-Schema akzeptiert?

**Die zentrale offene Frage dieses Changes.** `buildProductSpecToolSchema()`
leitet das Schema aus der Zod-Spezifikation ab; es hat einen Unit-Test, aber
**keine einzige echte Anfrage hat es je getragen**. `zodToJsonSchema` kann
Schlüsselwörter erzeugen, die die Werkzeug-API nicht annimmt, und
`productSpecSchema` enthält verschachtelte Objekte und Records.

Nachzuholen mit gesetztem `ANTHROPIC_API_KEY`:

```
pnpm dev   →  http://localhost:3000/produkte/neu
```

Erwartet: eine Rückfrage oder eine Spezifikation. Kommt stattdessen ein
Fehler mit `invalid_request_error` und einem Schema-Hinweis, ist die Ableitung
das Problem — dann `$refStrategy` und `additionalProperties` in
`toolSchema.ts` prüfen.

### Ruft das Modell die Werkzeuge überhaupt auf?

`tool_choice: { type: "any" }` erzwingt es laut Spezifikation der API. Geprüft
ist nur, dass der Parameter gesetzt wird — nicht, dass die API sich daran
hält.

### Konvergiert ein echtes Gespräch?

Ob das Modell nach zwei, drei Fragen eine vollständige Spezifikation liefert
oder in der Schleife bleibt, bis `MAX_TURNS` greift, weiß niemand. Der
Turn-Deckel ist getestet, seine Notwendigkeit nicht.

### Die Bedienbarkeit im Browser

Server-Komponenten, Actions und View-Modell sind getestet, `pnpm build` grün.
Ob sich der Dialog gut anfühlt, hat niemand angesehen.

## Bewusst abgewichen

### Kein progressives Ausfüllen des Spec-Panels

Das Mockup (Abschnitt 4.3) zeigt Felder, die sich **während** des Gesprächs
nach und nach füllen. Der Zwei-Werkzeug-Entwurf funktioniert nicht so: Das
Modell stellt entweder *eine* Frage oder liefert eine *vollständige*
Spezifikation. Es gibt keinen halbgefüllten Zwischenzustand.

Statt einen Fortschritt vorzutäuschen, listet das Panel die Felder und
markiert sie „noch offen", bis eine Spezifikation vorliegt. Das hält das
Versprechen des Mockups — man sieht, wozu man Ja sagt — ohne eine Abfolge zu
erfinden, die das Gespräch nicht hat.

### Keine server-seitigen Fallbacks

Die Referenz empfiehlt, bei diesem Modell den `fallbacks`-Parameter
mitzugeben, damit eine abgelehnte Anfrage automatisch auf einem anderen Modell
erneut läuft. Nicht übernommen: Es ist ein Beta-Parameter, ohne Key nicht
prüfbar, und er würde einem Change, dessen zentrale offene Frage ohnehin die
Schema-Akzeptanz ist, einen zweiten unbewiesenen Mechanismus hinzufügen.

Behandelt wird stattdessen `stop_reason: "refusal"` — **bevor** `content`
gelesen wird, weil eine abgelehnte Anfrage HTTP 200 mit leerem Inhalt liefert
und sonst als „kein Werkzeug aufgerufen" erschiene. Für einen Chat, der
Einkaufs-Spezifikationen definiert, heißt eine Ablehnung „formuliere es neu",
nicht „Vorgang verloren". Neu bewerten, sobald ein Key existiert.
