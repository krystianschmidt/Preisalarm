#!/usr/bin/env bash
# Schreibt die Compose-Datei, die der Server bekommt: docker-compose.yml, ergänzt
# um server.yaml und festgelegt auf ein Image.
#
#   deploy/render.sh ghcr.io/krystianschmidt/preisalarm:<tag> > compose.yaml
set -euo pipefail

image=${1:?Welches Image?}
cd "$(dirname "$0")/.."

echo "# Von der Pipeline erzeugt, aus docker-compose.yml und deploy/server.yaml auf main."
echo "# Änderungen gehören dorthin."

# Die Variablen füllt erst Portainer aus. Darum auch --no-path-resolution: Vor einen
# Ordner, der noch eine Variable ist, setzte Compose sonst den eigenen Pfad. Die
# Blöcke mit x- am Ende sind in den Diensten schon aufgegangen.
docker compose --file docker-compose.yml --file deploy/server.yaml \
  config --no-interpolate --no-path-resolution |
  sed -e '/^x-/,$d' -e "s|^    image: .*|    image: $image|"
