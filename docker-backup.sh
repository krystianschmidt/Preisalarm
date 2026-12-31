#!/bin/sh
#
# Copies the database at every start, and then every night at half past two.
#
# A shell that sleeps, with Node only for the moment it takes: a Node process
# waiting all day would hold some 50 MB for one second of work.
set -eu

# The first process of a container ignores a request to stop unless it says
# otherwise, and would then be killed ten seconds later.
trap 'exit 0' TERM INT

while true; do
  # A failure leaves the older copies where they are, and the next attempt comes
  # tomorrow. By then the health check in docker-compose.yml has reported it.
  node dist/backup.mjs || true

  # Counted back from noon: in the night the clocks go forward there is no half
  # past two, and `date` refuses to name a time that does not exist.
  now=$(date +%s)
  next=$(($(date -d 12:00 +%s) - 34200))
  if [ "$next" -le "$now" ]; then
    next=$(($(date -d 'tomorrow 12:00' +%s) - 34200))
  fi

  # In the background, because a shell reacts to a signal only between commands.
  sleep $((next - now)) &
  wait $!
done
