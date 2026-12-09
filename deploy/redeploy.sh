#!/usr/bin/env bash
# Redeploy on the server what changed on origin/main, keeping the database. From the repository root (~/quorma):
#
#   bash deploy/redeploy.sh                 # the services changed since the last deploy
#   bash deploy/redeploy.sh caddy backend   # these services (caddy, backend, lorekeeper), even with no new commits
#   bash deploy/redeploy.sh --all           # the whole stack: the manual runbook (asks before engine or compose changes)
#   bash deploy/redeploy.sh --auto          # for the timer: caddy and lorekeeper only; waits for a manual run otherwise
#   add --dry-run to any of them            # says what it would do, changes nothing
#   add --build to any but --auto           # builds the images here instead of pulling them from GHCR
#
# The images of backend, lorekeeper and caddy come from GHCR, built by CI for each commit of main (images.yml); if they
# are not there (CI still running or failed, packages not readable) they are built here as before. The current engine
# is always built here from its version. Never down, never a volume. deploy/.freeze stops every mode (event day);
# deploy/.auto-stopped (written when an automatic run fails) stops --auto until a manual run succeeds.
# Full guide: deploy/README.md, «Gestione».

set -Eeuo pipefail

COMPOSE_FILE=deploy/compose.yaml
ENV_FILE=deploy/.env             # compose reads it: the deployed image tag and engine version are written there too
BRANCH=main
REGISTRY=ghcr.io/levagsea-project
DEPLOYED=deploy/.deployed        # the last commit whose services were all rebuilt: changes are counted from it
STOPPED=deploy/.auto-stopped     # why --auto stopped; removed by the next successful manual run
FREEZE=deploy/.freeze
LOCK=deploy/.redeploy.lock
CHECK_SECONDS=${CHECK_SECONDS:-240}   # how long the check after a deploy waits for the site (a cold backend takes ~1 min)
CI_MINUTES=${CI_MINUTES:-20}          # how long after a commit its images may still be building on GitHub
PULLED=(backend lorekeeper caddy)     # the services whose images CI publishes

# Files that make an image: a change here rebuilds that service
CADDY_PATHS='^(Quorma/|deploy/(caddy\.Dockerfile|caddy\.Dockerfile\.dockerignore|caddy\.yaml|Caddyfile|csp\.mjs)$|QUORMA-backend-engine/assistants/web/src/|QUORMA-backend-engine/assistants/lorekeeper/core/http\.py$|QUORMA-backend-engine/data/)'
BACKEND_PATHS='^QUORMA-backend-engine/(backend/|data/)'
LOREKEEPER_PATHS='^QUORMA-backend-engine/assistants/(Dockerfile|pyproject\.toml|lorekeeper/|eval/|rules_data/|web/)'
VAULT_PATHS='^QUORMA-vault/'
# Not a routine redeploy: a new engine version or rule pack (docs/rules/VERSIONING.md; the engine's code and build,
# not its tests or guides), or a change to the services
ENGINE_PATHS='^QUORMA-backend-engine/(pom\.xml|game-engine/(pom\.xml|src/main/)|engine-service/(pom\.xml|Dockerfile|src/main/)|data/(vocab|keyword|evolutions|synergies|balance|invalid-combinations|subfactions)\.json$)'
COMPOSE_PATHS='^(QUORMA-backend-engine/docker-compose\.yml|deploy/(compose[^/]*\.yaml|backend\.[^/]*\.yml|env\.example))$'

MODE=changed   # changed | auto | all
DRY=0
BUILD=0

say()  { printf '\n== %s\n' "$*"; }
stop_auto() {  # an automatic run that fails stops the automatic runs, so a broken build is not retried every minute
  if [ "$MODE" = auto ] && [ $DRY -eq 0 ]; then
    printf '%s UTC: %s\n' "$(date -u '+%Y-%m-%d %H:%M')" "$*" > "$STOPPED"
  fi
}
fail() { printf '\nSTOP: %s\n' "$*" >&2; stop_auto "$*"; exit 1; }
on_error() { printf '\nFAILED: line %s, exit %s\n' "$1" "$2" >&2; stop_auto "failed at line $1 of redeploy.sh (exit $2)"; }
trap 'on_error $LINENO $?' ERR

confirm() {
  printf '\n%s Type yes to go on: ' "$1"
  local answer
  { read -r answer < /dev/tty; } 2>/dev/null || fail "this needs a terminal to confirm"
  [ "$answer" = yes ] || fail "not confirmed: nothing changed"
}

# The site through Caddy on this machine, with the real domain and certificate: the pages, the backend and its
# database (/api/news), and the assistants when they were rebuilt
check_site() {
  local domain insecure=() urls=(/ /api/news) u deadline
  domain=$(sed -n 's/^DOMAIN=//p' "$ENV_FILE" | tail -n 1 | tr -d "\"' \r")
  [ -n "$domain" ] || fail "no DOMAIN in $ENV_FILE: cannot check the site"
  [ "$domain" = localhost ] && insecure=(-k)
  if [ "$1" = yes ]; then urls+=(/assistant/health); fi
  say "Checking https://$domain (${urls[*]}), up to ${CHECK_SECONDS}s"
  deadline=$((SECONDS + CHECK_SECONDS))
  for u in "${urls[@]}"; do
    until curl -fsS -o /dev/null --max-time 10 "${insecure[@]}" --resolve "$domain:443:127.0.0.1" "https://$domain$u"; do
      [ $SECONDS -lt $deadline ] || fail "https://$domain$u does not answer after the deploy: look at docker compose -f $COMPOSE_FILE logs"
      sleep 5
    done
    echo "  ok $u"
  done
}

# True when GHCR has the image of every service named, for this tag
images_on_ghcr() {
  local tag=$1 s
  shift
  for s in "$@"; do
    docker manifest inspect "$REGISTRY/quorma-$s:$tag" > /dev/null 2>&1 || return 1
  done
}

# Writes KEY=VALUE into deploy/.env (replacing the line if there is one), keeping the file's owner and permissions
set_env() {
  local tmp
  tmp=$(mktemp)
  grep -v "^$1=" "$ENV_FILE" > "$tmp" || true
  printf '%s=%s\n' "$1" "$2" >> "$tmp"
  cat "$tmp" > "$ENV_FILE"
  rm -f "$tmp"
}

# Deletes the images of older commits (pulled or built here, both tagged sha-<commit>) that no container uses; the
# deployed and the previous ones stay (a quick way back), and so do the engines. None to delete is fine: grep finding
# nothing must not fail the run (pipefail)
clean_old_images() {
  local keep=$1 previous=$2 ref
  docker image ls --format '{{.Repository}}:{{.Tag}}' \
    | { grep -E "^$REGISTRY/quorma-(backend|lorekeeper|caddy):sha-" || true; } \
    | { grep -v -e ":$keep\$" -e ":$previous\$" || true; } \
    | while read -r ref; do docker image rm "$ref" > /dev/null 2>&1 || true; done
}

usage() { sed -n '2,15p' "$0" | sed 's/^# \{0,1\}//'; }

# Everything runs from main(), so bash has read the whole file before `git merge` may replace it
main() {
  local services=() s
  for s in "$@"; do
    case "$s" in
      --auto) MODE=auto ;;
      --all) MODE=all ;;
      --dry-run) DRY=1 ;;
      --build) BUILD=1 ;;
      caddy|backend|lorekeeper) services+=("$s") ;;
      -h|--help) usage; exit 0 ;;
      *) usage; exit 2 ;;
    esac
  done
  if [ "$MODE" != changed ] && [ ${#services[@]} -gt 0 ]; then
    echo "--$MODE takes no service names" >&2; exit 2
  fi
  if [ "$MODE" = auto ] && [ $BUILD -eq 1 ]; then
    echo "--auto decides by itself where the images come from: no --build" >&2; exit 2
  fi

  cd "$(dirname "$0")/.."

  # One run at a time: the timer's runs wait for nothing, a manual run waits for the timer's to end
  exec 9> "$LOCK"
  if [ "$MODE" = auto ]; then
    flock -n 9 || { echo "another redeploy is running"; exit 0; }
  else
    flock -n 9 || { echo "waiting for the redeploy that is running..."; flock -w 1800 9 || fail "still locked after 30 minutes"; }
  fi

  if [ -e "$FREEZE" ]; then
    [ "$MODE" = auto ] && { echo "frozen ($FREEZE)"; exit 0; }
    fail "$FREEZE exists: redeploys are frozen (rm $FREEZE to allow them)"
  fi
  if [ "$MODE" = auto ] && [ -e "$STOPPED" ]; then
    echo "automatic redeploys stopped: $(cat "$STOPPED")"
    echo "a successful manual run (bash deploy/redeploy.sh, or --all) starts them again"
    exit 0
  fi
  [ "$(git rev-parse --abbrev-ref HEAD)" = "$BRANCH" ] || fail "the checkout is not on $BRANCH"
  [ -z "$(git status --porcelain)" ] || { git status --short; fail "local changes in the checkout: put them away first"; }

  if ! git fetch --quiet origin "$BRANCH"; then
    [ "$MODE" = auto ] && { echo "git fetch failed: trying again at the next run"; exit 0; }
    fail "git fetch failed"
  fi
  local old new
  new=$(git rev-parse "origin/$BRANCH")
  git merge-base --is-ancestor HEAD "$new" || fail "origin/$BRANCH is not ahead of the checkout (no fast-forward)"
  if [ -s "$DEPLOYED" ]; then
    old=$(cat "$DEPLOYED")
    git cat-file -e "$old^{commit}" 2>/dev/null || fail "$DEPLOYED names an unknown commit ($old)"
    git merge-base --is-ancestor "$old" HEAD || fail "$DEPLOYED ($old) is not behind the checkout: fix it by hand"
  else
    old=$(git rev-parse HEAD)   # first run: what runs now is the checkout; written before anything moves it
    [ $DRY -eq 1 ] || echo "$old" > "$DEPLOYED"
  fi
  if [ "$old" = "$new" ] && [ "$MODE" != all ] && [ ${#services[@]} -eq 0 ]; then
    [ "$MODE" = auto ] && exit 0
    echo "Already at ${old:0:7}: nothing to redeploy."
    if [ -e "$STOPPED" ]; then
      echo "Automatic redeploys are stopped: $(cat "$STOPPED")"
      echo "Rebuild what failed (bash deploy/redeploy.sh caddy, or --all), or, if the site is fine, rm $STOPPED"
    fi
    exit 0
  fi

  local changed engine compose
  changed=$(git diff --name-only "$old" "$new")
  engine=$(grep -E "$ENGINE_PATHS" <<<"$changed" || true)
  compose=$(grep -E "$COMPOSE_PATHS" <<<"$changed" || true)
  if [ -n "$changed" ]; then
    say "New commits since ${old:0:7}"
    git log --oneline "$old..$new"
  fi

  local vault=0 needed=()
  grep -qE "$VAULT_PATHS" <<<"$changed" && vault=1
  grep -qE "$CADDY_PATHS"      <<<"$changed" && needed+=(caddy)
  grep -qE "$BACKEND_PATHS"    <<<"$changed" && needed+=(backend)
  grep -qE "$LOREKEEPER_PATHS" <<<"$changed" && needed+=(lorekeeper)

  case "$MODE" in
    auto)
      local waiting=()
      [ -z "$engine" ] || waiting+=("the engine or the rule pack")
      [ -z "$compose" ] || waiting+=("the compose files")
      for s in "${needed[@]}"; do [ "$s" = caddy ] || [ "$s" = lorekeeper ] || waiting+=("$s"); done
      [ $vault -eq 0 ] || waiting+=("the vault")
      if [ ${#waiting[@]} -gt 0 ]; then
        local IFS=,
        echo "waiting for a manual deploy: ${waiting[*]} changed (bash deploy/redeploy.sh, or --all)"
        exit 0
      fi
      services=("${needed[@]}")
      ;;
    changed)
      [ -z "$engine" ] || { echo "$engine"; fail "the engine or the rule pack changed: a new engine version (bash deploy/redeploy.sh --all, after the tag and the image)"; }
      [ -z "$compose" ] || { echo "$compose"; fail "the services' definition changed: bash deploy/redeploy.sh --all"; }
      if [ ${#services[@]} -eq 0 ]; then
        services=("${needed[@]}")
      else
        # Services named by hand may add to what changed, never leave out part of it
        for s in "${needed[@]}"; do
          [[ " ${services[*]} " == *" $s "* ]] || fail "$s changed too (since ${old:0:7}): name it as well, or name none"
        done
      fi
      ;;
    all)
      if [ -n "$engine" ]; then
        echo "$engine"
        say "The engine or the rule pack changed: the stored matches replay only on the engine that played them"
        [ $DRY -eq 1 ] || confirm "This is a new engine version (docs/rules/VERSIONING.md): tagged, image published?"
      fi
      if [ -n "$compose" ]; then
        echo "$compose"
        say "The services' definition changed; deploy/env.example since ${old:0:7}:"
        git --no-pager diff "$old" "$new" -- deploy/env.example || true
        [ $DRY -eq 1 ] || confirm "Is deploy/.env up to date with it?"
      fi
      services=("${PULLED[@]}")
      ;;
  esac

  if [ "$MODE" != all ] && [ ${#services[@]} -eq 0 ] && [ $vault -eq 0 ]; then
    say "No service changed (docs, tests, CI): fast-forward only"
    [ $DRY -eq 1 ] && { echo "(dry run: nothing done)"; exit 0; }
    git merge --quiet --ff-only "$new"
    echo "$new" > "$DEPLOYED"
    echo "Now at ${new:0:7}."
    exit 0
  fi

  # Where the images come from: GHCR (built by CI for this commit), or built here
  local tag="sha-$new" source=ghcr age
  if [ $BUILD -eq 1 ]; then
    source=build
  elif [ ${#services[@]} -gt 0 ] && ! images_on_ghcr "$tag" "${services[@]}"; then
    age=$(( ($(date +%s) - $(git log -1 --format=%ct "$new")) / 60 ))
    if [ "$age" -lt "$CI_MINUTES" ]; then
      [ "$MODE" = auto ] && { echo "waiting for the images of ${new:0:7} on GHCR (committed $age minutes ago: CI is building them)"; exit 0; }
      fail "the images of ${new:0:7} are not on GHCR yet (committed $age minutes ago: CI is probably still building them, see the Actions tab). Run again in a few minutes, or add --build to build them here now"
    fi
    say "The images of ${new:0:7} are not on GHCR (CI failed, or the packages cannot be read): building them here"
    source=build
  fi

  local what
  if [ "$MODE" = all ]; then what="the whole stack"; else what="${services[*]:-}"; fi
  if [ -n "$what" ]; then
    say "To deploy: $what, images $([ $source = ghcr ] && echo "from GHCR ($tag)" || echo "built here")$([ $vault -eq 1 ] && echo ', then restart lorekeeper (vault notes changed)')"
  else
    say "To do: restart lorekeeper (vault notes changed)"
  fi
  [ $DRY -eq 1 ] && { echo "(dry run: nothing done)"; exit 0; }

  # Only the backend (its migrations) changes the database: caddy and lorekeeper never touch it
  if [ "$MODE" = all ] || [[ " ${services[*]} " == *" backend "* ]]; then
    say "Dump of the database"
    python3 QUORMA-backend-engine/tools/db/quorma_db.py -f "$COMPOSE_FILE" dump
  fi

  say "Fast-forward to ${new:0:7}"
  git merge --quiet --ff-only "$new"

  ENGINE_VERSION=$(grep -m1 '<version>' QUORMA-backend-engine/pom.xml | sed 's:.*<version>\(.*\)</version>.*:\1:')
  [ -n "$ENGINE_VERSION" ] || fail "no version found in QUORMA-backend-engine/pom.xml"
  QUORMA_IMAGE_TAG=$tag   # pulled or built here, the images of a commit have the same name and tag
  export ENGINE_VERSION QUORMA_IMAGE_TAG

  local assistants=no
  if [ "$MODE" = all ]; then
    if [ $source = ghcr ]; then
      say "Pulling backend, lorekeeper and caddy ($tag), building the engine $ENGINE_VERSION"
      docker compose -f "$COMPOSE_FILE" pull "${PULLED[@]}"
      docker compose -f "$COMPOSE_FILE" build engine
      docker compose -f "$COMPOSE_FILE" up -d --no-build
    else
      say "Building the whole stack here (engine $ENGINE_VERSION)"
      docker compose -f "$COMPOSE_FILE" up -d --build
    fi
    assistants=yes
  else
    if [ ${#services[@]} -gt 0 ]; then
      if [ $source = ghcr ]; then
        say "Pulling ${services[*]} ($tag; engine $ENGINE_VERSION untouched)"
        docker compose -f "$COMPOSE_FILE" pull "${services[@]}"
        docker compose -f "$COMPOSE_FILE" up -d --no-build --no-deps "${services[@]}"
      else
        say "Building ${services[*]} here (engine $ENGINE_VERSION untouched)"
        docker compose -f "$COMPOSE_FILE" up -d --build --no-deps "${services[@]}"
      fi
    fi
    if [ $vault -eq 1 ]; then
      say "Restarting lorekeeper (it re-embeds only the edited notes)"
      docker compose -f "$COMPOSE_FILE" restart lorekeeper
    fi
    [[ " ${services[*]} " == *" lorekeeper "* || $vault -eq 1 ]] && assistants=yes
  fi
  echo "$new" > "$DEPLOYED"
  # A later manual `docker compose` command then finds the same images and the right engine (compose reads deploy/.env)
  set_env QUORMA_IMAGE_TAG "$QUORMA_IMAGE_TAG"
  set_env ENGINE_VERSION "$ENGINE_VERSION"

  check_site "$assistants"
  [ "$MODE" = auto ] || rm -f "$STOPPED"

  say "Cleaning old build layers and the images of earlier commits"
  docker builder prune -f > /dev/null
  docker image prune -f > /dev/null
  clean_old_images "$QUORMA_IMAGE_TAG" "sha-$old"

  say "Done: ${old:0:7} -> ${new:0:7}"
  docker compose -f "$COMPOSE_FILE" ps
  df -h / | tail -n 1
  echo "To go back: git checkout ${old:0:7}, then with QUORMA_IMAGE_TAG=sha-$old: docker compose -f $COMPOSE_FILE pull <the services>"
  echo "and docker compose -f $COMPOSE_FILE up -d --no-build --no-deps <the services> (deploy/README.md, «Tornare indietro»)."
}

main "$@"
