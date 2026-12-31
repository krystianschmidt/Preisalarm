#!/bin/sh
#
# Checks the one precondition that fails silently otherwise, then gets out of
# the way.
#
# The container never runs as root, so it cannot repair ownership: the image
# creates /app/data with the right owner and a fresh named volume inherits that.
# What this catches is the case where it did not — a volume carried over from
# another setup, or a folder of the host that belongs to somebody else.
# Without the check, SQLite fails later with a message about a database file,
# and the reader has no reason to suspect a permission problem.
set -eu

DATA_DIR="$(dirname "${DATABASE_URL:-/app/data/app.db}")"

mkdir -p "$DATA_DIR" 2>/dev/null || true

if [ ! -w "$DATA_DIR" ]; then
  echo "Start abgebrochen: „$DATA_DIR“ ist für Benutzer $(id -u) nicht beschreibbar." >&2
  echo "Preisalarm läuft absichtlich ohne Root-Rechte und kann das nicht selbst korrigieren." >&2
  echo "Ein frisch angelegtes benanntes Volume übernimmt die Rechte aus dem Image;" >&2
  echo "ein weiterverwendetes Volume oder ein Ordner des Servers tut das nicht." >&2
  echo "Dort hilft auf dem Server, als root: chown -R $(id -u):$(id -g) <Ordner>" >&2
  exit 1
fi

# exec: the command below becomes this process, so SIGTERM reaches it directly.
# A shell staying in between would swallow the signal and the worker would never
# release its lock or finish the product it is on.
exec "$@"
