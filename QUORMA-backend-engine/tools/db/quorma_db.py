#!/usr/bin/env python3
"""The QUORMA database: a clean production database, the first admin, a dump and a restore.

Works the same on Windows and Linux: Python 3.9+ (standard library only) and Docker with the compose plugin; no local
psql. Two places for the database, the same commands:

- **In the compose project** (default): the `postgres` service, reached with `docker compose exec`, so no port needs
  to be published.
- **An external server** (RDS, another machine, a hosted PostgreSQL): set QUORMA_DATABASE_URL (or pass
  `--database-url`), for example `postgresql://quorma@db.example.internal:5432/quorma?sslmode=require`. psql and
  pg_dump then run in a throwaway `postgres:16` container (`--pg-image` to change it: its major version must be at
  least the server's). The backend's own SPRING_DATASOURCE_URL must point at the same server (production override).

    python tools/db/quorma_db.py init                 # stack up, migrations and catalogue loaded, first admin created
    python tools/db/quorma_db.py init --reset         # the same on a new, empty database (deletes the current one)
    python tools/db/quorma_db.py admin                # create the first admin (or --reset-password for an existing one)
    python tools/db/quorma_db.py dump                 # plain SQL dump into db-export/quorma-<date>-<time>.sql
    python tools/db/quorma_db.py restore FILE --yes   # replace the database with a dump

On Linux use `python3`. Another stack: `-f` with its compose files, relative to where the command runs, for example
production from the repository root: `python3 QUORMA-backend-engine/tools/db/quorma_db.py -f deploy/compose.yaml init`.
On a server whose images are built elsewhere and pulled (`docker compose pull`), use `init --no-build`. In the compose
project the database user and name come from the options, else the environment, else a `.env` file, else `quorma`.
Every setting read from the environment is also read from the `.env` next to the first `-f` file (deploy/.env for
production), then from QUORMA-backend-engine/.env.

Passwords are never command-line arguments (they would show in the process list and the shell history). The admin's
comes from QUORMA_ADMIN_PASSWORD or is asked twice at the terminal; an external server's comes from PGPASSWORD, or
from the database URL, which is read from the environment and whose password is handed to the psql container as an
environment variable, never as part of its command line. Admin username and email: the options, or
QUORMA_ADMIN_USERNAME and QUORMA_ADMIN_EMAIL.
"""
from __future__ import annotations

import argparse
import datetime
import getpass
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.parse
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]          # QUORMA-backend-engine: where docker-compose.yml is
DB_SERVICE = "postgres"
APP_SERVICES = ["engine", "backend"]                # the lorekeeper is not part of the game's database
DB_DATA_DIR = "/var/lib/postgresql/data"           # where the postgres service keeps its data volume
DEFAULT_PG_IMAGE = "postgres:16"
USERNAME = re.compile(r"^[A-Za-z0-9_.-]{3,32}$")    # the users table's CHECK and the registration rule
EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s.]{2,}$")
CATALOGUE_TIMEOUT_S = 300


def default_avatar() -> str:
    """The avatar a new account gets: the first code of data/profile/avatars.json, the list the backend reads too."""
    return json.loads((REPO / "data" / "profile" / "avatars.json").read_text(encoding="utf-8"))["avatars"][0]


class Failure(Exception):
    """Stops the command with a message that says what to do."""


# --- settings ---------------------------------------------------------------------------------------------------------

# The `.env` files read, first match wins: the one next to the first compose file (deploy/.env for the production
# entry files), then the backend's own. main() sets the first from the -f options.
ENV_FILES: list[Path] = [REPO / ".env"]


def env_file_value(name: str) -> str | None:
    """A variable of the `.env` files `docker compose` reads by itself (KEY=VALUE lines, # comments)."""
    for path in ENV_FILES:
        value = read_env_file(path, name) if path.is_file() else None
        if value is not None:
            return value
    return None


def read_env_file(path: Path, name: str) -> str | None:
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
    return os.environ.get(name) or env_file_value(name)


def option_or(value: str | None, name: str, default: str) -> str:
    """A command-line option first, then the setting `name`, then the default: always a string."""
    return value or setting(name) or default


def sql_text(value: str) -> str:
    """A SQL string literal (standard_conforming_strings is on by default: only the quote needs doubling)."""
    if "\x00" in value:
        raise Failure("a value contains a NUL character")
    return "'" + value.replace("'", "''") + "'"


# --- docker compose ---------------------------------------------------------------------------------------------------

class Compose:
    def __init__(self, files: list[str]):
        self.files = files

    def command(self, *args: str) -> list[str]:
        cmd = ["docker", "compose"]
        for f in self.files:
            cmd += ["-f", f]
        return cmd + list(args)

    def run(self, *args: str, capture: bool = False) -> subprocess.CompletedProcess:
        return run(self.command(*args), capture=capture)

    def config(self) -> dict:
        return json.loads(self.run("config", "--format", "json", capture=True).stdout)

    def db_volume(self) -> str:
        """The Docker volume of the postgres service in these compose files (the demo override has its own)."""
        cfg = self.config()
        for mount in cfg["services"][DB_SERVICE].get("volumes", []):
            if mount.get("type") == "volume" and mount.get("target") == DB_DATA_DIR:
                key = mount["source"]
                return cfg.get("volumes", {}).get(key, {}).get("name") or f"{cfg['name']}_{key}"
        raise Failure(f"the service '{DB_SERVICE}' has no named volume at {DB_DATA_DIR} in these compose files")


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


# --- the database: in the compose project, or external ----------------------------------------------------------------

class Database:
    """Runs psql and pg_dump against the database, wherever it is."""

    def __init__(self, compose: Compose, url: str | None, db_user: str, db_name: str, pg_image: str):
        self.compose = compose
        self.pg_image = pg_image
        self.env: dict[str, str] = {}               # extra variables for the client container (the password)
        if url:
            self.conninfo, self.label, password = parse_database_url(url)
            password = password or setting("PGPASSWORD")
            if password:
                self.env["PGPASSWORD"] = password
        else:
            self.conninfo = None
            self.label = f"the compose service '{DB_SERVICE}' (database {db_name})"
            self.db_user, self.db_name = db_user, db_name

    @property
    def external(self) -> bool:
        return self.conninfo is not None

    def tool(self, name: str, *args: str, input_bytes: bytes | None = None, capture: bool = True,
             check: bool = True) -> subprocess.CompletedProcess:
        if not self.external:
            cmd = self.compose.command("exec", "-T", DB_SERVICE, name, "-U", self.db_user, "-d", self.db_name, *args)
            return run(cmd, input_bytes, capture, check)
        # `-e NAME` without a value: docker takes the value from this process's environment, so the password never
        # appears on a command line. `-i` only when something is sent on stdin.
        cmd = ["docker", "run", "--rm"] + (["-i"] if input_bytes is not None else [])
        for key in self.env:
            cmd += ["-e", key]
        cmd += [self.pg_image, name, "-d", self.conninfo, *args]
        return run(cmd, input_bytes, capture, check, env={**os.environ, **self.env})

    def psql(self, sql: str, check: bool = True) -> subprocess.CompletedProcess:
        """Runs SQL from stdin in one transaction; stops at the first error. Output: tuples only, unaligned."""
        return self.tool("psql", "-X", "-q", "-tA", "-v", "ON_ERROR_STOP=1", "--single-transaction",
                         input_bytes=sql.encode("utf-8"), check=check)

    def query(self, sql: str) -> str:
        return self.psql(sql).stdout.decode("utf-8").strip()


def parse_database_url(url: str) -> tuple[str, str, str | None]:
    """Splits a database URL into (the URL without its password, a label to show, the password).

    Accepts `postgresql://`, `postgres://` and the JDBC form `jdbc:postgresql://`; the password may be in the user part
    or a `password=` parameter. Everything else (sslmode, options) is passed on as written.
    """
    if url.startswith("jdbc:"):
        url = url[len("jdbc:"):]
    parts = urllib.parse.urlsplit(url)
    if parts.scheme not in ("postgresql", "postgres") or not parts.hostname:
        raise Failure("the database URL must look like postgresql://user@host:5432/database?sslmode=require")
    query = urllib.parse.parse_qsl(parts.query, keep_blank_values=True)    # values come back decoded
    password = urllib.parse.unquote(parts.password) if parts.password else None
    for key, value in query:
        if key == "password":
            password = value
    query = [(k, v) for k, v in query if k != "password"]
    user = parts.username
    if user is None:
        user = next((v for k, v in query if k == "user"), None)
    if not user:
        raise Failure("the database URL names no user: postgresql://<user>@host:5432/database")
    host = parts.hostname if ":" not in parts.hostname else f"[{parts.hostname}]"
    netloc = urllib.parse.quote(urllib.parse.unquote(parts.username), safe="") + "@" if parts.username else ""
    netloc += host + (f":{parts.port}" if parts.port else "")
    clean = urllib.parse.urlunsplit(("postgresql", netloc, parts.path, urllib.parse.urlencode(query), ""))
    database = parts.path.lstrip("/") or user
    label = f"the external server {parts.hostname} (database {database})"
    return clean, label, password


# --- init -------------------------------------------------------------------------------------------------------------

def wait_for_catalogue(db: Database) -> int:
    """Waits until the backend has run the migrations and published the catalogue; returns the number of cards."""
    deadline = time.monotonic() + CATALOGUE_TIMEOUT_S
    print("Waiting for the migrations and the catalogue (up to 5 minutes)...")
    while time.monotonic() < deadline:
        result = db.psql("SELECT (SELECT count(*) FROM active_snapshots), (SELECT count(*) FROM cards);", check=False)
        if result.returncode == 0:
            snapshots, cards = result.stdout.decode().strip().split("|")
            if int(snapshots) > 0:                  # the bootstrap publishes every faction in one transaction
                return int(cards)
        time.sleep(3)
    raise Failure("the catalogue was not loaded within 5 minutes. Check `docker compose logs backend`: the backend "
                  "loads the set files only when CATALOGUE_BOOTSTRAP_PATH names a folder (the compose file mounts "
                  "data/sets), it needs the engine service running, and its SPRING_DATASOURCE_URL must point at "
                  "the same database as this script.")


def confirm_delete(what: str, assume_yes: bool) -> None:
    if assume_yes:
        return
    print(f"This DELETES {what}: every player, collection, deck and match.")
    if input("Type the word DELETE to go on: ").strip() != "DELETE":
        raise Failure("nothing deleted.")


def reset_database(dc: Compose, db: Database, assume_yes: bool) -> None:
    if db.external:
        confirm_delete(f"everything in the schema 'public' of {db.label}", assume_yes)
        print("Stopping the backend...")
        dc.run("stop", "backend")
        # The schema, not the database: a managed server's user may not drop or create databases. The user must own
        # the schema (it does when it created the tables through the backend's migrations).
        db.psql("DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;")
        print("Schema 'public' emptied.")
        return
    volume = dc.db_volume()
    confirm_delete(f"the database (Docker volume {volume})", assume_yes)
    print("Stopping the backend and the database...")
    dc.run("rm", "--stop", "--force", "backend", DB_SERVICE)
    removed = subprocess.run(["docker", "volume", "rm", volume], stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    if removed.returncode == 0:
        print(f"Deleted {volume}.")
    elif b"no such volume" in removed.stderr.lower():
        print(f"No volume {volume} yet: nothing to delete.")
    else:
        raise Failure(f"could not delete the volume {volume}: {removed.stderr.decode('utf-8', 'replace').strip()}")


def start_app(dc: Compose, db: Database, *services: str, build: bool) -> None:
    """Starts services; with an external database the compose `postgres` service is left stopped (--no-deps)."""
    mode = ["--build"] if build else ["--no-build"]
    if db.external:
        dc.run("up", "-d", *mode, "--no-deps", *services)
    else:
        dc.run("up", "-d", *mode, *services)


def cmd_init(dc: Compose, db: Database, args: argparse.Namespace) -> None:
    print(f"Database: {db.label}.")
    if args.reset:
        reset_database(dc, db, args.yes)
    print("Starting " + ("the engine and the backend..." if db.external else "the database, the engine and the backend..."))
    # --no-build: images built elsewhere and pulled (a small server should not compile the Java images itself)
    start_app(dc, db, *([] if db.external else [DB_SERVICE]), *APP_SERVICES, build=not args.no_build)
    cards = wait_for_catalogue(db)
    print(f"Catalogue loaded: {cards} cards.")
    create_admin(db, args, reset_password=False)
    players = db.query("SELECT count(*) FROM users WHERE role = 'PLAYER';")
    print(f"Ready. Players in the database: {players}.")


# --- admin ------------------------------------------------------------------------------------------------------------

def can_prompt() -> bool:
    """True when a person can type at a terminal. On Windows `isatty()` is also true for NUL (`< nul`, `< /dev/null`),
    where getpass would wait forever on the console: ask the console itself."""
    if sys.stdin is None or not sys.stdin.isatty():
        return False
    if os.name != "nt":
        return True
    import ctypes
    import msvcrt
    mode = ctypes.c_uint32()
    handle = msvcrt.get_osfhandle(sys.stdin.fileno())
    return bool(ctypes.windll.kernel32.GetConsoleMode(handle, ctypes.byref(mode)))  # type: ignore[attr-defined]


def admin_password() -> str:
    password = setting("QUORMA_ADMIN_PASSWORD")
    if not password:
        if not can_prompt():
            raise Failure("no password: set QUORMA_ADMIN_PASSWORD, or run the command in a terminal to type it "
                          "(in Git Bash on Windows: `winpty python ...`).")
        password = getpass.getpass("Admin password (8 to 72 characters): ")
        if getpass.getpass("Again: ") != password:
            raise Failure("the two passwords differ.")
    size = len(password.encode("utf-8"))
    if len(password) < 8 or size > 72:      # the registration rule: BCrypt reads only the first 72 bytes
        raise Failure("the password must be at least 8 characters and at most 72 bytes.")
    return password


def admin_sql(username: str, email: str, password: str, reset_password: bool, has_pgcrypto: bool) -> str:
    """The SQL that creates the admin (or sets a new password), hashed with BCrypt by PostgreSQL's pgcrypto.

    pgcrypto's `crypt(..., gen_salt('bf', 10))` writes a `$2a$` hash with cost 10, the format and cost of the backend's
    BCryptPasswordEncoder. The extension is created and dropped inside the same transaction when the database does
    not have it, so the schema the migrations own is left as it was. pgcrypto is a trusted extension (PostgreSQL 13+):
    a database owner may create it without being superuser, as on RDS.
    """
    u, e, p = sql_text(username), sql_text(email), sql_text(password)
    lines = [] if has_pgcrypto else ["CREATE EXTENSION pgcrypto;"]
    if reset_password:
        # token_version + 1 ends every session opened with the old password, as PUT /me/password does for a player
        lines.append(f"UPDATE users SET password_hash = crypt({p}, gen_salt('bf', 10)), "
                     f"token_version = token_version + 1 WHERE lower(username) = lower({u}) AND role = 'ADMIN' "
                     f"RETURNING 'updated';")
    else:
        lines.append(f"INSERT INTO users (username, email, display_name, avatar, password_hash, role, credits) "
                     f"SELECT {u}, {e}, {u}, {sql_text(default_avatar())}, crypt({p}, gen_salt('bf', 10)), 'ADMIN', 0 "
                     f"WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(username) = lower({u}) "
                     f"OR lower(email) = lower({e})) RETURNING 'created';")
    if not has_pgcrypto:
        lines.append("DROP EXTENSION pgcrypto;")
    return "\n".join(lines) + "\n"


def create_admin(db: Database, args: argparse.Namespace, reset_password: bool) -> None:
    username = option_or(args.username, "QUORMA_ADMIN_USERNAME", "admin")
    if not USERNAME.match(username):
        raise Failure("the username must be 3 to 32 letters, digits, '_', '.' or '-'.")
    if username.lower() == "sistema":
        raise Failure("'sistema' is the backend's own system account: choose another name.")
    existing = db.query(f"SELECT role FROM users WHERE lower(username) = lower({sql_text(username)});")
    if reset_password and existing != "ADMIN":
        raise Failure(f"there is no admin named {username}.")
    if not reset_password and existing:
        # an existing account (for example the demo database's admin) needs no email or password
        print(f"User {username} already exists ({existing}): nothing changed. "
              f"Use `admin --reset-password` to give it a new password.")
        return
    email = option_or(args.email, "QUORMA_ADMIN_EMAIL", "")
    if not reset_password and not EMAIL.match(email):
        raise Failure("give the admin's email with --email or QUORMA_ADMIN_EMAIL (for example admin@<your domain>).")

    has_pgcrypto = db.query("SELECT count(*) FROM pg_extension WHERE extname = 'pgcrypto';") != "0"
    out = db.query(admin_sql(username, email, admin_password(), reset_password, has_pgcrypto))
    if "created" in out:
        print(f"Admin {username} created. It logs in with POST /auth/login and reaches the backoffice (/admin/**).")
    elif "updated" in out:
        print(f"New password set for {username}; its open sessions are closed.")
    else:
        raise Failure(f"the email {email} belongs to another account: nothing changed.")


def cmd_admin(dc: Compose, db: Database, args: argparse.Namespace) -> None:
    create_admin(db, args, reset_password=args.reset_password)


# --- dump and restore -------------------------------------------------------------------------------------------------

def cmd_dump(dc: Compose, db: Database, args: argparse.Namespace) -> None:
    if args.out:
        out = Path(args.out)
    else:
        stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
        out = REPO / "db-export" / f"quorma-{stamp}.sql"
    out.parent.mkdir(parents=True, exist_ok=True)
    # --clean --if-exists: the file replaces the objects it creates, so it restores over an existing database too.
    # --no-owner --no-privileges: it loads into a server whose user has another name or is not superuser (RDS).
    # Triggers and constraints come after the data in a plain dump, so the append-only and sealing triggers do not
    # fire while the rows are loaded.
    options = ["--clean", "--if-exists", "--no-owner", "--no-privileges"]
    if args.schema_only:
        options.append("--schema-only")
    result = db.tool("pg_dump", *options)
    out.write_bytes(result.stdout)          # bytes as pg_dump wrote them: UTF-8 with LF, on Windows too
    users = db.query("SELECT count(*) FROM users;") if not args.schema_only else "-"
    print(f"Dump of {db.label} written: {out} ({len(result.stdout) // 1024} KB, users: {users}).")
    if not args.schema_only:
        print("It contains password hashes and email addresses: keep it out of git and share it only where it must go.")


def cmd_restore(dc: Compose, db: Database, args: argparse.Namespace) -> None:
    source = Path(args.file)
    if not source.is_file():
        raise Failure(f"no such file: {source}")
    if not args.yes:
        raise Failure("restore replaces the whole database with the dump: add --yes to confirm.")
    print(f"Database: {db.label}.")
    print("Stopping the backend (it must not write while the dump loads)...")
    dc.run("stop", "backend")
    if not db.external:
        dc.run("up", "-d", DB_SERVICE)
    print(f"Loading {source} in one transaction...")
    result = db.tool("psql", "-X", "-q", "-v", "ON_ERROR_STOP=1", "--single-transaction",
                     input_bytes=source.read_bytes(), check=False)
    if result.returncode != 0:
        raise Failure("the dump did not load and the database was left as it was:\n"
                      + result.stderr.decode("utf-8", "replace").strip())
    print("Starting the backend...")
    start_app(dc, db, "backend", build=False)
    print("Restored. Players: " + db.query("SELECT count(*) FROM users WHERE role = 'PLAYER';"))


# --- command line -----------------------------------------------------------------------------------------------------

def parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description="The QUORMA database: init, first admin, dump, restore.")
    p.add_argument("-f", "--compose-file", action="append", default=[],
                   help="compose file, repeatable, relative to where the command runs (default: the backend's "
                        "docker-compose.yml); production: deploy/compose.yaml")
    p.add_argument("--database-url",
                   help="an external server instead of the compose service (default: QUORMA_DATABASE_URL); "
                        "prefer the variable when the URL holds a password")
    p.add_argument("--pg-image", help=f"client image for an external server (default: QUORMA_PG_IMAGE, else "
                                      f"{DEFAULT_PG_IMAGE})")
    p.add_argument("--db-user", help="compose service only; default: POSTGRES_USER from the environment or .env, "
                                     "else 'quorma'")
    p.add_argument("--db-name", help="compose service only; default: POSTGRES_DB from the environment or .env, "
                                     "else 'quorma'")
    sub = p.add_subparsers(dest="command", required=True)

    def admin_options(sp: argparse.ArgumentParser) -> None:
        sp.add_argument("--username", help="default: QUORMA_ADMIN_USERNAME, else 'admin'")
        sp.add_argument("--email", help="default: QUORMA_ADMIN_EMAIL")

    init = sub.add_parser("init", help="start the stack, wait for the catalogue, create the first admin")
    init.add_argument("--reset", action="store_true",
                      help="delete the database first: the Docker volume, or on an external server everything in "
                           "the schema 'public' (asks for confirmation)")
    init.add_argument("--yes", action="store_true", help="with --reset: do not ask")
    init.add_argument("--no-build", action="store_true",
                      help="use the images already there (pulled with `docker compose pull`), never build them")
    admin_options(init)
    init.set_defaults(run=cmd_init)

    admin = sub.add_parser("admin", help="create the first admin, or give an admin a new password")
    admin.add_argument("--reset-password", action="store_true", help="new password for an existing admin")
    admin_options(admin)
    admin.set_defaults(run=cmd_admin)

    dump = sub.add_parser("dump", help="plain SQL dump of the database")
    dump.add_argument("--out", help="file to write (default: db-export/quorma-<date>-<time>.sql)")
    dump.add_argument("--schema-only", action="store_true", help="only the schema, no rows")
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
        dc = Compose(files)
        db = Database(dc, args.database_url or setting("QUORMA_DATABASE_URL"),
                      option_or(args.db_user, "POSTGRES_USER", "quorma"),
                      option_or(args.db_name, "POSTGRES_DB", "quorma"),
                      option_or(args.pg_image, "QUORMA_PG_IMAGE", DEFAULT_PG_IMAGE))
        require_docker()
        args.run(dc, db, args)
    except Failure as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        print("\nStopped.", file=sys.stderr)
        return 130
    return 0


if __name__ == "__main__":
    sys.exit(main())
