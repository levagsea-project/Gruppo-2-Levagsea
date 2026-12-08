#!/usr/bin/env bash
# Engines of older versions, to replay the matches they played (docs/rules/VERSIONING.md, section 5). From ~/quorma:
#
#   bash deploy/engine.sh up 1.0.0-beta.1     # starts the engine of that version (pulls its image from GHCR if missing)
#   bash deploy/engine.sh down 1.0.0-beta.1   # stops and removes its container (the image stays)
#   bash deploy/engine.sh rm 1.0.0-beta.1     # the same, and deletes the image too, to free space
#   bash deploy/engine.sh list                # running engines of older versions and the engine images on disk
#   bash deploy/engine.sh down-all            # stops every one of them (before a snapshot or a pause)
#
# Nothing to configure and no restart: the backend sends the replays of a version to http://engine-<version with
# dashes>:8081 (engine.replay-url), the name this script gives the container on the stack's network. Not running: its
# replays answer 409 «another version, not active now». New matches always use the current engine of the stack.

set -euo pipefail

IMAGE=${QUORMA_ENGINE_IMAGE:-ghcr.io/levagsea-project/quorma-engine}
NETWORK=${QUORMA_NETWORK:-quorma_default}   # the network of deploy/compose.yaml (project "quorma")
MEMORY=${QUORMA_ENGINE_MEMORY:-512m}
LABEL=quorma.engine-version

fail() { echo "STOP: $*" >&2; exit 1; }
usage() { sed -n '2,8p' "$0" | sed 's/^# \{0,1\}//'; exit 2; }

slug() { echo "$1" | tr '[:upper:]' '[:lower:]' | sed -E 's/[^a-z0-9]+/-/g'; }

check_version() {
  [[ "$1" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.]+)?$ ]] || fail "'$1' is not an engine version (e.g. 1.0.0-beta.1)"
  local pom current
  pom="$(dirname "$0")/../QUORMA-backend-engine/pom.xml"
  current=$(grep -m1 '<version>' "$pom" | sed 's:.*<version>\(.*\)</version>.*:\1:')
  [ "$1" != "$current" ] || fail "$1 is the current engine: it runs with the stack (docker compose -f deploy/compose.yaml)"
}

up() {
  check_version "$1"
  local name="quorma-engine-$(slug "$1")"
  docker network inspect "$NETWORK" > /dev/null 2>&1 || fail "network $NETWORK not found: is the stack up?"
  if docker container inspect "$name" > /dev/null 2>&1; then
    docker start "$name" > /dev/null
  else
    docker run -d --name "$name" --network "$NETWORK" --network-alias "engine-$(slug "$1")" \
      --label "$LABEL=$1" --memory "$MEMORY" --restart unless-stopped \
      -e JAVA_OPTS="-Dfile.encoding=UTF-8 -XX:MaxRAMPercentage=75" \
      "$IMAGE:$1" > /dev/null
  fi
  echo "engine $1 up as engine-$(slug "$1") ($name): its replays work in a few seconds"
}

down() {
  check_version "$1"
  local name="quorma-engine-$(slug "$1")"
  if docker container inspect "$name" > /dev/null 2>&1; then
    docker rm -f "$name" > /dev/null
    echo "engine $1 stopped: its replays answer «not active now»"
  else
    echo "engine $1 was not running"
  fi
}

rm_image() {
  down "$1"
  if docker image inspect "$IMAGE:$1" > /dev/null 2>&1; then
    docker image rm "$IMAGE:$1" > /dev/null
    echo "image $IMAGE:$1 deleted (bash deploy/engine.sh up $1 pulls it again)"
  fi
}

list() {
  echo "Running engines of older versions:"
  docker ps --filter "label=$LABEL" --format '  {{.Label "'"$LABEL"'"}}  {{.Status}}  ({{.Names}})' | sort || true
  echo "Engine images on disk:"
  docker image ls "$IMAGE" --format '  {{.Tag}}  {{.Size}}' | sort || true
}

down_all() {
  local ids
  ids=$(docker ps -aq --filter "label=$LABEL")
  if [ -n "$ids" ]; then
    # shellcheck disable=SC2086
    docker rm -f $ids > /dev/null
    echo "every engine of an older version stopped"
  else
    echo "no engine of an older version was running"
  fi
}

case "${1:-}" in
  up)       [ $# -eq 2 ] || usage; up "$2" ;;
  down)     [ $# -eq 2 ] || usage; down "$2" ;;
  rm)       [ $# -eq 2 ] || usage; rm_image "$2" ;;
  list)     list ;;
  down-all) down_all ;;
  *)        usage ;;
esac
