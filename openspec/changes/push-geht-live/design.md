## Context

Der Server steht in einem Heimnetz, ist von außen nicht erreichbar und soll es nicht werden, denn die App hat keine Anmeldung. Auf ihm läuft Portainer. Das Repository ist öffentlich. Dasselbe Muster trägt bereits ein zweites Projekt auf demselben Server.

## Goals / Non-Goals

**Goals:**

- Ein Push genügt. Kein Handgriff auf dem Server, kein Zugang von außen.
- Ein Stand, der mit den vorhandenen Daten nicht zurechtkommt, bleibt in der Pipeline hängen.
- Was auf dem Server schiefgeht, lässt sich mit einer Kopie von davor beheben.

**Non-Goals:**

- Unterbrechungsfreie Updates. Für einen Nutzer sind einige Sekunden Pause in Ordnung.
- Automatisches Zurückrollen. Wer zurück will, nimmt den Commit zurück.
- Sicherung auf ein anderes Gerät. Das ist Sache des Servers; hier entsteht nur die Datei, die er mitnehmen kann.

## Decisions

### D1: Der Server fragt nach, niemand ruft ihn an

Portainer liest alle paar Minuten den Zweig `deploy`. Damit bleibt der Server ohne offenen Port.

*Verworfen:* **Webhook von GitHub.** Setzt voraus, dass der Server aus dem Internet erreichbar ist. **Runner von GitHub auf dem Server.** Führt im Heimnetz aus, was ein öffentliches Repository ihm aufträgt. **Ein Programm, das neue Images sucht.** Es tauscht das Image, nicht die Compose-Datei, und überspringt damit genau die Änderungen, die beides betreffen.

### D2: Ein eigener Zweig mit einer einzigen, erzeugten Datei

`deploy` enthält nur `compose.yaml`, mit festem Image-Tag. Der Verlauf dieses Zweigs ist die Liste dessen, was auf dem Server war.

*Verworfen:* **Portainer folgt `main`.** Dort stünde das Tag eines Images, das es noch nicht gibt. **Die Pipeline schreibt das Tag nach `main` zurück.** Jeder Push erzeugte einen zweiten Commit, der wieder eine Pipeline auslöst.

### D3: Eine Compose-Datei, dazu nur die Unterschiede

[deploy/server.yaml](../../../deploy/server.yaml) sagt, was auf dem Server anders ist, und `docker compose config` fügt beides zusammen. Eine Änderung an einem Dienst steht damit an einer Stelle.

*Verworfen:* **Eine zweite, vollständige Datei.** Die beiden liefen auseinander, aus demselben Grund gibt es keine für die Entwicklung. **Portainer beide Dateien zusammenfügen lassen.** Dann wäre das, was der Server startet, nicht das, was die Pipeline geprüft hat.

### D4: Das Tag ist der letzte Commit, der etwas am Image geändert hat

Welche Dateien zum Image gehören, steht in `.dockerignore`, und die Pipeline liest es dort. Nachgemessen: Git zählt mit diesen Mustern dieselben Dateien wie Docker, dazu das Dockerfile. Ein Commit, der nur Texte ändert, baut nichts und startet auf dem Server nichts neu.

*Verworfen:* **Das Tag jedes Pushs.** Jede Korrektur in einer Notiz startete den Stack neu. **Eine Liste der Ordner im Workflow.** Eine zweite Liste, die von der ersten abweichen wird; die Folge wäre ein Push, der nicht ankommt.

### D5: Geprüft wird das Update, nicht nur die neue Fassung

[deploy/test.sh](../../../deploy/test.sh) startet die zuletzt freigegebene Datei, legt ein Produkt mit Preis an und startet darüber die neue. Danach kommen jede Seite, ein zweiter Worker, ein harter Abbruch, das geordnete Ende und eine zurückgespielte Sicherung. Startet die bisherige Fassung nicht, wird die neue allein geprüft, sonst hielte ein Fehler seine eigene Korrektur auf.

Dass die Prüfung anschlägt, ist mit vier Gegenproben belegt: eine Migration, die scheitert, ein Rückweg ohne Kopie und ein zugelassener fremder Name brechen sie ab, eine kaputte bisherige Fassung nicht.

*Verworfen:* **Die neue Fassung über einer leeren Datenbank starten.** Das tut schon der Bau des Images, und es findet weder eine scheiternde Migration noch verlorene Zeilen.

### D6: `VACUUM INTO`, von einem eigenen Dienst

Die Anweisung liest einen einzigen Stand, während App und Worker weiterschreiben, und hinterlässt eine Datei ohne Beidateien. Ihren Namen bekommt die Kopie erst, wenn sie ganz auf der Platte ist und `integrity_check` sie gelesen hat.

Der Dienst ist eine Shell, die schläft und Node nur für den Augenblick startet, und braucht im Leerlauf weniger als 1 MB.

*Verworfen:* **Die Datei kopieren.** Bei WAL stehen die letzten Schreibvorgänge in einer zweiten Datei. **Die Sicherung im Worker.** Fällt er aus, fehlen Preise und Sicherungen zugleich. **Ein Eintrag im Zeitplaner des Servers.** Er stünde außerhalb des Stacks und in keiner Prüfung.

### D7: Fremdschlüssel aus während der Migration, danach nachzählen

So beschreibt es SQLite für den [Umbau einer Tabelle](https://www.sqlite.org/lang_altertable.html#otheralter). Abgeschaltet wird vor der Transaktion, weil die Anweisung darin nicht wirkt. Danach listet `foreign_key_check` auf, was ins Leere verweist, und dann scheitert die Migration.

*Verworfen:* **Die erzeugten Dateien von Hand ändern.** Die nächste ist wieder falsch, und niemand sieht es ihr an. **`defer_foreign_keys`.** Verschiebt nur die Prüfung; gelöscht wird trotzdem.

### D8: Auf dem Server ein Ordner statt eines Volumes

Die Datensicherung eines NAS nimmt freigegebene Ordner mit und benannte Volumes nicht. Der Einwand gegen einen Bind-Mount in [container-auslieferung D4](../container-auslieferung/design.md) gilt der Brücke ins Windows-Dateisystem; hier liegt der Ordner auf einer Platte desselben Linux. Die ausgelieferte Compose-Datei behält das Volume, denn sie läuft auch dort, wo es diese Brücke gibt.

Schützt die Invariante „SQLite braucht WAL“: Dass die Sperren auf dem Dateisystem des Servers halten, ist dort einmal nachzuprüfen, siehe [deploy/README.md](../../../deploy/README.md).

### D9: Kein `init: true`

Die Prozesse beantworten die Bitte, sich zu beenden, selbst; gemessen dauert es unter einer halben Sekunde. Der zusätzliche Prozess kommt aus der Docker-Installation des Servers, und auf manchen NAS fehlt er. Dann startet der Stack nicht.

### D10: Wie spät ein Lauf noch beginnen darf, ist nicht begrenzt

Höchstens einer wird nachgeholt, also kostet es nie mehr Suchen als geplant.

*Verworfen:* **Eine Grenze von einer Stunde.** Sie wäre für jeden Zeitplan falsch außer dem, für den sie gewählt ist; dieselbe Begründung schließt eine Altersschwelle bei der Sperre aus. **Beim Start nachholen, was in der Zwischenzeit fällig war.** Ein Neustart gäbe dann Suchen aus, und jedes Update ist ein Neustart.

## Risks / Trade-offs

- **[Eine Migration scheitert erst an den echten Daten]** → Der Probelauf kennt nur ein Produkt. Auf dem Server bleiben App und Worker dann stehen, die Datenbank ist unverändert, und die Kopie von davor liegt bereit. Ausprobiert: Der nächste gute Stand startet von selbst wieder.
- **[Zurück auf eine ältere Fassung heißt nicht zurück zum alten Schema]** → Die ältere läuft dann auf dem neueren Schema. Mit einer zusätzlichen Spalte geht das; wo nicht, hilft die Kopie.
- **[Fehlerbehebungen am Grundimage kommen erst mit der nächsten Änderung]** → Die wöchentliche Prüfung baut das Image zwar, veröffentlicht es aber nicht.
- **[Portainer fragt erst nach, wenn der erste Start gelungen ist]** → Steht in der Anleitung.
- **[Alte Images bleiben liegen]** → Steht in der Anleitung.
