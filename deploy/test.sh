#!/usr/bin/env bash
# Startet den Stack so, wie der Server ihn bekommt, und prüft ihn.
#
#   deploy/test.sh compose.yaml [bisherige.yaml]
#
# Mit der bisherigen Datei läuft zuerst diese Fassung, und die neue übernimmt ihre
# Daten: Genau das geschieht bei einem Update auf dem Server. Beim ersten Mal gibt es
# keine, oder sie ist leer.
set -euo pipefail

new=$1
old=${2:-}
here=$(dirname "$0")

# Erfunden, und so, dass sie in einer Antwort auffallen würden.
export SERPAPI_KEY=geheim-suche ANTHROPIC_API_KEY=geheim-chat NTFY_TOPIC=geheim-topic
export APP_ORIGINS=preisalarm.example.org
export DATA_DIR=/tmp/preisalarm-test PROXY_NETWORK=preisalarm-test
# Der 29. Februar: Während der Prüfung soll kein Lauf beginnen.
export WORKER_SCHEDULE='0 0 29 2 *'

ok() { echo "ok: $*"; }
fail() {
  echo "Fehlgeschlagen: $*" >&2
  exit 1
}

if docker container inspect preisalarm > /dev/null 2>&1; then
  fail "Hier gibt es schon einen Preisalarm, und diese Prüfung würde ihn ersetzen."
fi

stack() { docker compose --file "$new" "$@"; }
start() { docker compose --file "$1" up --detach --wait --wait-timeout 180; }

image=$(stack config --images | sort --unique)
# Über einen Container, weil der Ordner dem Benutzer 10001 gehören muss.
in_tmp() {
  docker run --rm --user 0 --entrypoint sh --volume /tmp:/host --workdir /host "$image" -c "$1"
}

clean_up() {
  status=$?
  [ "$status" -eq 0 ] || stack logs || true
  stack down --timeout 5 > /dev/null 2>&1 || true
  docker network rm "$PROXY_NETWORK" > /dev/null 2>&1 || true
  in_tmp 'rm -rf preisalarm-test' || true
  exit "$status"
}
trap clean_up EXIT

docker network create "$PROXY_NETWORK" > /dev/null
in_tmp 'rm -rf preisalarm-test && mkdir preisalarm-test && chown 10001:10001 preisalarm-test'

# --- Ein Bestand, und darüber die neue Fassung -------------------------------

if [ -s "$old" ] && start "$old"; then
  ok "die bisherige Fassung läuft"
else
  # Auch wenn die bisherige gar nicht startet: Sie darf die Korrektur nicht aufhalten.
  start "$new"
fi

# An der App vorbei, denn angelegt wird ein Produkt im Gespräch mit dem Modell.
docker exec --interactive preisalarm-worker node - <<'FILL'
const Database = require("better-sqlite3");
const db = new Database(process.env.DATABASE_URL);
const spec = {
  type: "concrete",
  title: "Testgerät",
  category: "Test",
  searchQueries: ["Testgerät"],
  // Ohne ein solches Wort könnte niemand sagen, ob der Preis unten dazugehört.
  matchRules: { mustInclude: ["Testgerät"] },
};
db.prepare("INSERT INTO products (title, type, spec_json) VALUES (?, ?, ?)").run(
  spec.title,
  spec.type,
  JSON.stringify(spec),
);
db.exec(`INSERT INTO price_points
  (product_id, timestamp, source, url, price, raw_title, bundle_count)
  VALUES (1, unixepoch(), 'Laden', 'https://example.org/1', 12345, 'Testgerät', 1)`);
FILL

start "$new"
ok "die neue Fassung läuft"

# --- Die App -----------------------------------------------------------------

docker run --rm --interactive --network "$PROXY_NETWORK" --entrypoint node \
  --env APP_ORIGINS --env SERPAPI_KEY --env ANTHROPIC_API_KEY --env NTFY_TOPIC \
  "$image" --input-type=module - < "$here/smoke-test.mjs"

# --- Der Worker --------------------------------------------------------------

starts() { docker logs preisalarm-worker 2>&1 | grep --count 'Warte auf den Zeitplan' || true; }

[ "$(starts)" -eq 1 ] || fail "der Worker wartet nicht auf seinen Zeitplan"
ok "der Worker wartet auf seinen Zeitplan"

if second=$(stack run --rm --no-deps worker node dist/worker.mjs --once 2>&1); then
  fail "ein zweiter Worker durfte an dieselbe Datenbank"
fi
grep --quiet 'Ein anderer Worker' <<< "$second" || fail "$second"
ok "ein zweiter Worker wird abgewiesen"

docker kill preisalarm-worker > /dev/null
docker start preisalarm-worker > /dev/null
for _ in $(seq 30); do
  [ "$(starts)" -eq 1 ] || break
  sleep 1
done
[ "$(starts)" -eq 2 ] || fail "der Worker kommt nach einem harten Ende nicht zurück"
ok "der Worker kommt nach einem harten Ende zurück"

# --- Sicherung und Rückweg, wie in README.md beschrieben -----------------------

docker exec preisalarm-backup node dist/backup.mjs
docker stop preisalarm preisalarm-worker > /dev/null
for name in preisalarm preisalarm-worker; do
  code=$(docker inspect --format '{{.State.ExitCode}}' "$name")
  [ "$code" -ne 137 ] || fail "$name reagiert nicht auf die Bitte, sich zu beenden"
done
ok "App und Worker beenden sich, wenn sie darum gebeten werden"

docker exec preisalarm-backup sh -c 'echo zerstört > data/app.db'
docker exec preisalarm-backup sh -c '
  cd data && rm -f app.db-wal app.db-shm && cp "$(ls -t backup/*.db | head -n 1)" app.db'
start "$new"
docker exec --interactive preisalarm-worker node - <<'COUNT'
const Database = require("better-sqlite3");
const db = new Database(process.env.DATABASE_URL);
const found = db.prepare("SELECT count(*) FROM price_points").pluck().get();
if (found !== 1) throw new Error(`${found} Preise statt einem`);
COUNT
ok "eine Sicherung lässt sich zurückspielen"
