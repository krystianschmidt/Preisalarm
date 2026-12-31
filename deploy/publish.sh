#!/usr/bin/env bash
# Legt die geprüfte Compose-Datei auf den Zweig „deploy“, dem der Server folgt.
# Der Zweig enthält nur diese eine Datei. Hat sich nichts geändert, geschieht nichts.
#
#   deploy/publish.sh compose.yaml "Nachricht"
set -euo pipefail

file=$1
message=$2
branch=deploy

git fetch --quiet origin "+refs/heads/$branch:refs/remotes/origin/$branch" 2> /dev/null || true
parent=$(git rev-parse --quiet --verify "refs/remotes/origin/$branch" || true)

blob=$(git hash-object -w "$file")
tree=$(printf '100644 blob %s\tcompose.yaml\n' "$blob" | git mktree)

if [ -n "$parent" ] && [ "$tree" = "$(git rev-parse "$parent^{tree}")" ]; then
  echo "Der Zweig „$branch“ ist schon auf diesem Stand."
  exit 0
fi

commit=$(git commit-tree "$tree" ${parent:+-p "$parent"} -m "$message")
git push origin "$commit:refs/heads/$branch"
