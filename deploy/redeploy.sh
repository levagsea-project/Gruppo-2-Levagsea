#!/usr/bin/env bash
# Redeploy on the server what changed on origin/main, keeping the database. From the repository root (~/quorma):
#
#   bash deploy/redeploy.sh                 # rebuilds only the services changed since the last deploy
#   bash deploy/redeploy.sh caddy backend   # these services (caddy, backend, lorekeeper), even with no new commits
#   bash deploy/redeploy.sh --all           # the whole stack: the manual runbook (asks before engine or compose changes)
#   bash deploy/redeploy.sh --auto          # for the timer: frontend only; waits for a manual run when anything else changed
#   add --dry-run to any of them            # says what it would do, changes nothing
#
# Never down, never a volume. deploy/.freeze stops every mode (event day); deploy/.auto-stopped (written when an
# automatic run fails) stops --auto until a manual run succeeds. Full guide: deploy/README.md, «Gestione».

set -Eeuo pipefail

COMPOSE_FILE=deploy/compose.yaml
BRANCH=main
DEPLOYED=deploy/.deployed        # the last commit whose services were all rebuilt: changes are counted from it
STOPPED=deploy/.auto-stopped     # why --auto stopped; removed by the next successful manual run
FREEZE=deploy/.freeze
LOCK=deploy/.redeploy.lock
CHECK_SECONDS=${CHECK_SECONDS:-240}   # how long the check after a deploy waits for the site (a cold backend takes ~1 min)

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
  domain=$(sed -n 's/^DOMAIN=//p' deploy/.env | tail -n 1 | tr -d "\"' \r")
  [ -n "$domain" ] || fail "no DOMAIN in deploy/.env: cannot check the site"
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

usage() { sed -n '2,11p' "$0" | sed 's/^# \{0,1\}//'; }

# Everything runs from main(), so bash has read the whole file before `git merge` may replace it
main() {
  local services=() s
  for s in "$@"; do
    case "$s" in
      --auto) MODE=auto ;;
      --all) MODE=all ;;
      --dry-run) DRY=1 ;;
      caddy|backend|lorekeeper) services+=("$s") ;;
      -h|--help) usage; exit 0 ;;
      *) usage; exit 2 ;;
    esac
  done
  if [ "$MODE" != changed ] && [ ${#services[@]} -gt 0 ]; then
    echo "--$MODE takes no service names" >&2; exit 2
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
      for s in "${needed[@]}"; do [ "$s" = caddy ] || waiting+=("$s"); done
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

  if [ "$MODE" = all ]; then
    say "To rebuild: the whole stack"
  else
    say "To rebuild: ${services[*]:-none}$([ $vault -eq 1 ] && echo ', then restart lorekeeper (vault notes changed)')"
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
  export ENGINE_VERSION
  [ -n "$ENGINE_VERSION" ] || fail "no version found in QUORMA-backend-engine/pom.xml"

  local assistants=no
  if [ "$MODE" = all ]; then
    say "Rebuilding the whole stack (engine $ENGINE_VERSION)"
    docker compose -f "$COMPOSE_FILE" up -d --build
    assistants=yes
  else
    if [ ${#services[@]} -gt 0 ]; then
      say "Rebuilding ${services[*]} (engine $ENGINE_VERSION untouched)"
      docker compose -f "$COMPOSE_FILE" up -d --build --no-deps "${services[@]}"
    fi
    if [ $vault -eq 1 ]; then
      say "Restarting lorekeeper (it re-embeds only the edited notes)"
      docker compose -f "$COMPOSE_FILE" restart lorekeeper
    fi
    [[ " ${services[*]} " == *" lorekeeper "* || $vault -eq 1 ]] && assistants=yes
  fi
  echo "$new" > "$DEPLOYED"

  check_site "$assistants"
  [ "$MODE" = auto ] || rm -f "$STOPPED"

  say "Cleaning old build layers"
  docker builder prune -f > /dev/null
  docker image prune -f > /dev/null

  say "Done: ${old:0:7} -> ${new:0:7}"
  docker compose -f "$COMPOSE_FILE" ps
  df -h / | tail -n 1
  echo "To go back: git checkout ${old:0:7}, then the same services with --build --no-deps (deploy/README.md)."
}

main "$@"
