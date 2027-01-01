# Betrieb auf einem Server

Jeder Push auf `main` geht live, ohne dass der Server von außen erreichbar sein muss: Er folgt dem Zweig `deploy` und holt sich fertige Images.

1. Die [Pipeline](../.github/workflows/live.yml) prüft den Stand und baut das Image. Sein Tag ist der letzte Commit, der etwas an ihm geändert hat. Gibt es das schon, wird keines gebaut.
2. [`render.sh`](render.sh) macht aus [`docker-compose.yml`](../docker-compose.yml) und [`server.yaml`](server.yaml) die Datei für den Server.
3. [`test.sh`](test.sh) startet die bisherige Fassung und über deren Daten die neue. Geprüft werden jede Seite, der Worker, die Sicherung und das Zurückspielen.
4. Geht alles gut, legt [`publish.sh`](publish.sh) die Datei auf den Zweig `deploy`.
5. Der Server sieht dort alle paar Minuten nach und aktualisiert den Stack, wenn sie sich geändert hat.

Rückgängig machen geht auf demselben Weg: den Commit mit `git revert` zurücknehmen und pushen. Eine Änderung am Datenbankschema bleibt dabei bestehen. Kommt die ältere Fassung damit nicht zurecht, hilft die [Kopie von davor](#sicherung).

Fehlerbehebungen für Node und das Grundsystem kommen mit dem nächsten Image, also erst mit der nächsten Änderung am Code. Alte Images bleiben auf dem Server liegen. In Portainer lassen sich die unbenutzten unter *Images* löschen.

## Einen Server einrichten

Gebraucht werden Docker, [Portainer](https://www.portainer.io) und ein Reverse Proxy, der in einem eigenen Docker-Netz läuft.

> **Preisalarm hat keine Anmeldung.** Wer die Adresse erreicht, kann alles lesen, ändern und löschen. Wer sie erreicht, entscheidet allein der Reverse Proxy.

1. Einen leeren Ordner für die Daten anlegen. Er muss auf einer Festplatte des Servers liegen, nicht auf einer Netzwerkfreigabe, und dem Benutzer gehören, unter dem die Container laufen:

   ```bash
   sudo chown 10001:10001 /pfad/zum/ordner
   ```

2. In Portainer unter *Sources* das Repository eintragen:

   | Feld | Wert |
   | --- | --- |
   | Repository URL | `https://github.com/krystianschmidt/Preisalarm` |
   | Authentication | aus |
   | Enable polling | an |
   | Fetch interval | `5m` |

   Portainer fragt erst dann regelmäßig nach, wenn der Stack einmal erfolgreich gestartet ist. Ging der erste Versuch schief, danach einmal das Intervall ändern.

3. Einen Stack namens `preisalarm` mit der Build method *Repository* anlegen:

   | Feld | Wert |
   | --- | --- |
   | Source | die aus Schritt 2 |
   | Repository reference | `refs/heads/deploy` |
   | Compose path | `compose.yaml` |

4. Die Variablen des Stacks ausfüllen:

   | Variable | Standard | Bedeutung |
   | --- | --- | --- |
   | `SERPAPI_KEY` | Pflicht | Schlüssel für die Suche |
   | `ANTHROPIC_API_KEY` | leer | Schlüssel für das Gespräch beim Anlegen und für die KI-Hilfe. Ohne legt man Produkte im Formular an. |
   | `APP_ORIGINS` | Pflicht | Name, unter dem der Proxy die App anbietet, etwa `preisalarm.example.org`. Unter jedem anderen lehnt sie ab. |
   | `DATA_DIR` | Pflicht | Voller Pfad des Ordners aus Schritt 1 |
   | `PROXY_NETWORK` | `proxy` | Docker-Netz des Reverse Proxys |
   | `NTFY_TOPIC` | leer | Topic für die Nachrichten aufs Telefon. Ohne kommen keine. |

   Weitere stehen in [`.env.example`](../.env.example). `DATABASE_URL` hat hier keine Wirkung.

5. Im Reverse Proxy den Namen an `http://preisalarm:3000` weiterleiten.
6. Einmal prüfen, ob die Sperre gegen einen zweiten Worker auf diesem Server hält. Das kostet keine Suche, solange es kein Produkt gibt:

   ```bash
   docker exec preisalarm-worker node dist/worker.mjs --once
   ```

   Die Antwort muss lauten, dass ein anderer Worker bereits diese Datenbank verwendet.

Es laufen dann `preisalarm`, `preisalarm-worker` und `preisalarm-backup`. `preisalarm-migrate` ist beendet, und das gehört so.

## Sicherung

`preisalarm-backup` kopiert die Datenbank bei jedem Start und jede Nacht um 2:30 Uhr in den Unterordner `backup`. `preisalarm-migrate` legt eine weitere Kopie dazu, bevor es das Schema ändert. Ihr Name endet auf `-vor-update`. Nach zwei Wochen werden Kopien gelöscht.

In die Datensicherung des Servers gehört der Ordner `backup`. Die Datenbank daneben ist in Gebrauch, und eine Kopie davon kann beschädigt sein.

So wird eine Kopie zurückgespielt:

```bash
docker stop preisalarm preisalarm-worker
docker exec preisalarm-backup sh -c "cd data &&
  rm -f app.db-wal app.db-shm && cp backup/<Datei> app.db"
docker start --attach preisalarm-migrate
docker start preisalarm preisalarm-worker
```
