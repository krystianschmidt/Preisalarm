## Why

Die App findet und wägt ab. Im Alltag fehlte das Drumherum.

**Eine Nachricht kam nur in einem Fall:** Preisziel erreicht, danach Ruhe. Wer jedes passende Angebot sehen will, etwa eine neue Kleinanzeige, musste selbst nachsehen. Ohne Preisziel kam nie etwas.

**Nachts klingelte das Handy.** Gesucht wird, wenn es wenig stört. Gemeldet wurde im selben Moment.

**Stand die Suche still, merkte es niemand.** Aufgebrauchte Suchen oder ein abgelehnter Schlüssel klingen auf dem Handy wie ein Preis, der noch zu hoch ist: gar nicht.

**Ein Kauf hatte keinen Platz.** Pausiert blieb das Produkt überall im Weg, gelöscht war der Verlauf weg.

**Die Startseite zeigte Zahlen, aber nichts Neues.** Was die letzte Suche verändert hatte, stand auf keiner Seite.

**Manche Wörter kamen aus der Werkstatt:** „Worker“, „Lauf“.

## What Changes

- **Je Produkt wählbar, was gemeldet wird:** einmal beim Preisziel oder jedes neue Angebot samt Kleinanzeigen. Dazu, auf Wunsch, neuer Tiefstpreis und Preissturz, auch ohne Preisziel.
- **Eine Ruhezeit.** Gesucht wird trotzdem, die Nachricht kommt danach.
- **Ein Knopf in der Nachricht**, der das Produkt im Preiswächter öffnet.
- **Eine Nachricht, wenn nicht mehr gesucht wird**, einmal je Ursache, und derselbe Hinweis auf der Startseite.
- **„Gekauft“** schließt ein Produkt ab, mit Preis und Händler. Der Verlauf bleibt.
- **„Kopieren“** füllt das Formular mit den Angaben eines Produkts.
- **Neuigkeiten auf der Startseite:** was günstiger wurde, was dazukam.
- **Der Preisverlauf als Tabelle** zum Herunterladen.
- **Ein Symbol für den Startbildschirm** des Handys.
- **Alltagswörter:** „Suchdienst“ und „Suchlauf“.

## Capabilities

### New Capabilities

Keine.

### Modified Capabilities

- `alerting`: vier Anlässe statt einem, zwei Arten zu melden, Ruhezeit, Weg zurück in die App.
- `alert-history-view`: ein Eintrag nennt seinen Anlass und kommt ohne Preis oder Ziel aus.
- `scheduling`: Stillstand wird gemeldet.
- `offer-search`: ohne übrige Suchen wird keine angeboten.
- `product-mutation`: abschließen als gekauft, Meldungen wählen.
- `product-definition`: ein Produkt aus einem anderen.
- `product-list-view`: Neuigkeiten, was nur der Nutzer tun kann, Gekauftes, Hinweis auf Stillstand.
- `product-detail-view`: Karte für die Meldungen, Kauf, Kopie, Tabelle.
- `review-queue`: keine Fragen zu Gekauftem.
- `settings-view`: Ruhezeit und Knopf.
- `price-presentation`: „neu“ und „gebraucht“ nur, wo es jemand gesagt hat.
- `data-persistence`: dritter Zustand eines Produkts, Meldungen ohne Preis oder Ziel.
- `ui-shell`: Startbildschirm, Wörter, Felder auf dem Handy.

## Impact

- **Datenbank:** neue Spalten, und die Tabelle der Meldungen wird neu angelegt, weil eine Meldung jetzt ohne Preis auskommt. Alle Bestände bleiben.
- **Umgebung:** keine neue Variable.
- **Kontingent und Geld:** nichts davon kostet etwas.
- **Vorhandene Produkte** melden wie bisher, bis man es ändert.
- **Wer den Knopf einschaltet**, schickt die Adresse der App mit jeder Nachricht über den Server von ntfy. Deshalb ist er aus.
