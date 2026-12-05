#!/usr/bin/env python3
"""The QUORMA database: a dump and a restore. Optional: the stack itself needs only Docker (the backend loads the
catalogue and creates the first admin at its first start).

Works the same on Windows and Linux: Python 3.9+ (standard library only) and Docker with the compose plugin; no local
psql. It reaches the compose `postgres` service with `docker compose exec`, so no port needs to be published.

    python tools/db/quorma_db.py dump                 # plain SQL dump into db-export/quorma-<date>-<time>.sql
    python tools/db/quorma_db.py restore FILE --yes   # replace the database with a dump

On Linux use `python3`. Another stack: `-f` with its compose files, relative to where the command runs, for example
production from the repository root: `python3 QUORMA-backend-engine/tools/db/quorma_db.py -f deploy/compose.yaml dump`.
`setting()` reads the environment, then the `.env` next to the first `-f` file, then QUORMA-backend-engine/.env
(demo_seed.py reads its settings with it).
"""
from __future__ import annotations

import argparse
import datetime
import os
import shutil
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]          # QUORMA-backend-engine: where docker-compose.yml is
DB_SERVICE = "postgres"
DB_USER = DB_NAME = "quorma"                        # the user and database every compose stack creates


class Failure(Exception):
    """Stops the command with a message that says what to do."""


# --- settings ---------------------------------------------------------------------------------------------------------

# The `.env` files read, first match wins: the one next to the first compose file (deploy/.env for the production
# entry files), then the backend's own. main() sets the first from the -f options.
ENV_FILES: list[Path] = [REPO / ".env"]


def read_env_file(path: Path, name: str) -> str | None:
    """A variable of a `.env` file as `docker compose` reads it (KEY=VALUE lines, # comments)."""
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line.startswith("export "):
            line = line[len("export "):].lstrip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        if key.strip() != name:
            continue
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "'\"":
            return value[1:-1]
        return value.split(" #", 1)[0].strip()
    return None


def setting(name: str) -> str | None:
    """The environment first, then the `.env` files (ENV_FILES); None when none sets it."""
    if os.environ.get(name):
        return os.environ[name]
    for path in ENV_FILES:
        value = read_env_file(path, name) if path.is_file() else None
        if value is not None:
            return value
    return None


# --- docker compose ---------------------------------------------------------------------------------------------------

class Compose:
    def __init__(self, files: list[str]):
        self.files = files

    def command(self, *args: str) -> list[str]:
        cmd = ["docker", "compose"]
        for f in self.files:
            cmd += ["-f", f]
        return cmd + list(args)

    def run(self, *args: str, input_bytes: bytes | None = None, capture: bool = False,
            check: bool = True) -> subprocess.CompletedProcess:
        return run(self.command(*args), input_bytes, capture, check)

    def db_tool(self, name: str, *args: str, input_bytes: bytes | None = None,
                check: bool = True) -> subprocess.CompletedProcess:
        """psql or pg_dump inside the postgres container; output captured."""
        return self.run("exec", "-T", DB_SERVICE, name, "-U", DB_USER, "-d", DB_NAME, *args,
                        input_bytes=input_bytes, capture=True, check=check)

    def query(self, sql: str) -> str:
        return self.db_tool("psql", "-X", "-q", "-tA", "-c", sql).stdout.decode("utf-8").strip()


def run(cmd: list[str], input_bytes: bytes | None = None, capture: bool = False, check: bool = True,
        env: dict[str, str] | None = None) -> subprocess.CompletedProcess:
    result = subprocess.run(cmd, cwd=REPO, input=input_bytes, env=env,
                            stdout=subprocess.PIPE if capture else None,
                            stderr=subprocess.PIPE if capture else None)
    if check and result.returncode != 0:
        detail = result.stderr.decode("utf-8", "replace").strip() if capture and result.stderr else ""
        shown = " ".join(cmd[:4])
        raise Failure(f"{shown} ... failed (exit code {result.returncode})" + (f":\n{detail}" if detail else ""))
    return result


def require_docker() -> None:
    if not shutil.which("docker"):
        raise Failure("docker is not on the PATH: install Docker (Docker Desktop on Windows) first.")
    probe = subprocess.run(["docker", "info"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    if probe.returncode != 0:
        raise Failure("Docker is not running: start Docker Desktop (or the docker service) and try again.")


# --- dump and restore -------------------------------------------------------------------------------------------------

def cmd_dump(dc: Compose, args: argparse.Namespace) -> None:
    if args.out:
        out = Path(args.out)
    else:
        stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
        out = REPO / "db-export" / f"quorma-{stamp}.sql"
    out.parent.mkdir(parents=True, exist_ok=True)
    # --clean --if-exists: the file replaces the objects it creates, so it restores over an existing database too.
    # --no-owner --no-privileges: it loads into a database whose user has another name.
    # Triggers and constraints come after the data in a plain dump, so the append-only and sealing triggers do not
    # fire while the rows are loaded.
    result = dc.db_tool("pg_dump", "--clean", "--if-exists", "--no-owner", "--no-privileges")
    out.write_bytes(result.stdout)          # bytes as pg_dump wrote them: UTF-8 with LF, on Windows too
    users = dc.query("SELECT count(*) FROM users;")
    print(f"Dump written: {out} ({len(result.stdout) // 1024} KB, users: {users}).")
    print("It contains password hashes and email addresses: keep it out of git and share it only where it must go.")


def cmd_restore(dc: Compose, args: argparse.Namespace) -> None:
    source = Path(args.file)
    if not source.is_file():
        raise Failure(f"no such file: {source}")
    if not args.yes:
        raise Failure("restore replaces the whole database with the dump: add --yes to confirm.")
    print("Stopping the backend (it must not write while the dump loads)...")
    dc.run("stop", "backend")
    dc.run("up", "-d", DB_SERVICE)
    print(f"Loading {source} in one transaction...")
    result = dc.db_tool("psql", "-X", "-q", "-v", "ON_ERROR_STOP=1", "--single-transaction",
                        input_bytes=source.read_bytes(), check=False)
    if result.returncode != 0:
        raise Failure("the dump did not load and the database was left as it was:\n"
                      + result.stderr.decode("utf-8", "replace").strip())
    print("Starting the backend...")
    # `start`, not `up`: it restarts the container stopped above and touches no other service (an `up` without the
    # ENGINE_VERSION of the running stack would recreate the engine with another image tag)
    dc.run("start", "backend")
    print("Restored. Players: " + dc.query("SELECT count(*) FROM users WHERE role = 'PLAYER';"))


# --- command line -----------------------------------------------------------------------------------------------------

def parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description="The QUORMA database: dump and restore.")
    p.add_argument("-f", "--compose-file", action="append", default=[],
                   help="compose file, repeatable, relative to where the command runs (default: the backend's "
                        "docker-compose.yml); production: deploy/compose.yaml")
    sub = p.add_subparsers(dest="command", required=True)

    dump = sub.add_parser("dump", help="plain SQL dump of the database")
    dump.add_argument("--out", help="file to write (default: db-export/quorma-<date>-<time>.sql)")
    dump.set_defaults(run=cmd_dump)

    restore = sub.add_parser("restore", help="replace the database with a dump made by `dump`")
    restore.add_argument("file")
    restore.add_argument("--yes", action="store_true", help="confirm: the current data is replaced")
    restore.set_defaults(run=cmd_restore)
    return p


def main(argv: list[str] | None = None) -> int:
    args = parser().parse_args(argv)
    try:
        # -f paths are relative to where the command runs, as for docker compose (the script itself works in REPO)
        files = [str(Path(f).resolve()) for f in args.compose_file]
        if files:
            ENV_FILES.insert(0, Path(files[0]).parent / ".env")
        require_docker()
        args.run(Compose(files), args)
    except Failure as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        print("\nStopped.", file=sys.stderr)
        return 130
    return 0


if __name__ == "__main__":
    sys.exit(main())
