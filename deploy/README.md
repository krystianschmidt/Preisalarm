# Running it on a server

Every push to `main` goes live without the server being reachable from outside: it follows the branch `deploy` and pulls finished images.

This describes the author's own setup. To simply use Preisalarm, follow the [installation in the main README](../README.md#install-with-docker). To have a server follow your own fork, replace `krystianschmidt/preisalarm` in `docker-compose.yml` and in the [pipeline](../.github/workflows/live.yml) with your own image name.

1. The [pipeline](../.github/workflows/live.yml) checks the code and builds the image. Its tag is the last commit that changed anything about it. If it exists already, nothing is built.
2. [`render.sh`](render.sh) turns [`docker-compose.yml`](../docker-compose.yml) and [`server.yaml`](server.yaml) into the file for the server.
3. [`test.sh`](test.sh) starts the version in use and then the new one over its data. Every page, the worker, the backup and the restore are checked.
4. If all goes well, [`publish.sh`](publish.sh) puts the file on the branch `deploy`.
5. The server looks there every few minutes and updates the stack if the file has changed.

Going back works the same way: take the commit back with `git revert` and push. A change to the database schema stays. If the older version cannot handle it, the [copy from before](#backup) helps.

Fixes for Node and the base system arrive with the next image, so only with the next change to the code. Old images stay on the server. In Portainer the unused ones can be deleted under *Images*.

## Setting up a server

You need Docker, [Portainer](https://www.portainer.io) and a reverse proxy that runs in a Docker network of its own.

> **Preisalarm has no login.** Whoever reaches the address can read, change and delete everything. Who reaches it is decided by the reverse proxy alone.

1. Create an empty folder for the data. It has to be on a disk of the server, not on a network share, and belong to the user the containers run as:

   ```bash
   sudo chown 10001:10001 /path/to/folder
   ```

2. In Portainer, add the repository under *Sources*:

   | Field | Value |
   | --- | --- |
   | Repository URL | `https://github.com/krystianschmidt/Preisalarm` |
   | Authentication | off |
   | Enable polling | on |
   | Fetch interval | `5m` |

   Portainer only starts asking regularly once the stack has started successfully. If the first attempt failed, change the interval once afterwards.

3. Create a stack named `preisalarm` with the build method *Repository*:

   | Field | Value |
   | --- | --- |
   | Source | the one from step 2 |
   | Repository reference | `refs/heads/deploy` |
   | Compose path | `compose.yaml` |

4. Fill in the variables of the stack:

   | Variable | Default | Meaning |
   | --- | --- | --- |
   | `SERPAPI_KEY` | required | Key for searching |
   | `ANTHROPIC_API_KEY` | empty | Key for the chat and the AI help. Without it products are created in the form. |
   | `APP_ORIGINS` | required | The name the proxy offers the app under, such as `preisalarm.example.org`. It refuses any other. |
   | `DATA_DIR` | required | Full path of the folder from step 1 |
   | `PROXY_NETWORK` | `proxy` | Docker network of the reverse proxy |
   | `NTFY_TOPIC` | empty | Topic for messages to the phone. Without it there are none. |

   More are listed in [`.env.example`](../.env.example). `DATABASE_URL` has no effect here.

5. In the reverse proxy, forward the name to `http://preisalarm:3000`.
6. Check once that the lock against a second worker holds on this server. This costs no search as long as there is no product:

   ```bash
   docker exec preisalarm-worker node dist/worker.mjs --once
   ```

   The answer (in German) has to be that another worker is already using this database.

`preisalarm`, `preisalarm-worker` and `preisalarm-backup` are then running. `preisalarm-migrate` has ended, as it should.

## Backup

`preisalarm-backup` copies the database at every start and every night at 2:30 into the subfolder `backup`. `preisalarm-migrate` adds another copy before it changes the schema. Its name ends in `-vor-update`. Copies are deleted after two weeks.

Include the folder `backup` in the server's own backup. The database beside it is in use, and a copy of it may be damaged.

To restore a copy:

```bash
docker stop preisalarm preisalarm-worker
docker exec preisalarm-backup sh -c "cd data &&
  rm -f app.db-wal app.db-shm && cp backup/<file> app.db"
docker start --attach preisalarm-migrate
docker start preisalarm preisalarm-worker
```
