#!/usr/bin/env python3
"""Builds the demo database: players with collections, friends, trades, matches (ranked too) and news, written as a
dump into deploy/demo/quorma-demo.sql (at the repository root), which deploy/compose.demo.yaml and
deploy/compose.local-demo.yaml load into a new demo volume.

Everything goes through the backend's own API (registration, packs, friends, trades, challenges, matchmaking, ranked,
the admin's credits and news), so the demo data obeys every rule the game enforces; no SQL is written by hand.

    python tools/db/demo_seed.py                 # build: empty demo database, seed it, dump it (on Linux: python3)
    python tools/db/demo_seed.py --keep-going    # the same, but a refused step is reported and skipped

Runs on the local demo stack (deploy/compose.local-demo.yaml: the backend's port 8080 is published): build the dump on
a PC, copy deploy/demo/quorma-demo.sql to the server, and start it there with deploy/compose.demo.yaml. It replaces
the demo volume, never the normal database. Python 3.9+, standard library only, Docker running.

Settings (environment or the repo's `.env`, read by quorma_db.setting): QUORMA_ADMIN_USERNAME / QUORMA_ADMIN_EMAIL /
QUORMA_ADMIN_PASSWORD (the demo database's admin, which the backend creates at its first start on the new volume) and
QUORMA_DEMO_PASSWORD (the password of every demo player; printed at the end). The dump holds the password hashes and
the made-up emails of these accounts only.
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
import quorma_db  # noqa: E402  (same folder: the settings reader, docker compose and the dump)

REPO = quorma_db.REPO
DEPLOY = REPO.parent / "deploy"                    # the shared deployment folder at the repository root
COMPOSE = ["-f", str(DEPLOY / "compose.local-demo.yaml")]
SEED = DEPLOY / "demo" / "quorma-demo.sql"
DEMO_VOLUME = "quorma_quorma_demo_postgres_data"   # project "quorma", volume quorma_demo_postgres_data (backend.demo.yml)
API = "http://localhost:8080"
FACTIONS = ("RESISTENZA_UMANA", "POTENZE_ARTIFICIALI")

# username, display name: made-up players; the avatars are taken in order from data/profile/avatars.json
PLAYERS = [
    ("lucia_r", "Lucia"), ("marco.b", "Marco"), ("giada", "Giada"), ("teo_v", "Teo"),
    ("selene", "Selene"), ("orsola", "Orsola"), ("dario.m", "Dario"), ("nives", "Nives"),
]
CREDITS = 3000              # granted by the admin on top of the 200 of the registration (5 packs cost up to 2,300)
PACKS = ["standard", "advanced", "elite"]


class Api:
    def __init__(self, base: str, keep_going: bool):
        self.base = base.rstrip("/")
        self.keep_going = keep_going
        self.skipped: list[str] = []

    def call(self, method: str, path: str, token: str | None = None, body=None, headers: dict | None = None,
             required: bool = False) -> Any:
        """The JSON answer, or None for an empty one. A refused call stops the run, or with --keep-going is reported
        and gives None; `required` stops the run even then (the next steps need its answer)."""
        data = None if body is None else json.dumps(body).encode("utf-8")
        req = urllib.request.Request(self.base + path, data=data, method=method)
        req.add_header("Accept", "application/json")
        if data is not None:
            req.add_header("Content-Type", "application/json")
        if token:
            req.add_header("Authorization", f"Bearer {token}")
        for k, v in (headers or {}).items():
            req.add_header(k, v)
        try:
            with urllib.request.urlopen(req, timeout=60) as res:
                raw = res.read()
                return json.loads(raw) if raw else None
        except urllib.error.HTTPError as e:
            detail = e.read().decode("utf-8", "replace")
            message = f"{method} {path} -> {e.code} {detail}"
            if self.keep_going and not required:
                print(f"  skipped: {message}")
                self.skipped.append(message)
                return None
            raise quorma_db.Failure(message)

    def need(self, method: str, path: str, token: str | None = None, body=None) -> Any:
        """A call whose answer the next steps read: it never gives None."""
        result = self.call(method, path, token, body, required=True)
        if result is None:
            raise quorma_db.Failure(f"{method} {path} gave an empty answer")
        return result

    def wait_for_catalogue(self, seconds: int = 300) -> None:
        """Waits until the backend answers and has loaded the catalogue (it serves requests before it has)."""
        deadline = time.monotonic() + seconds
        while time.monotonic() < deadline:
            try:
                with urllib.request.urlopen(self.base + "/cards", timeout=5) as res:
                    if json.loads(res.read()).get("cards"):
                        return
            except Exception:
                pass
            time.sleep(3)
        raise quorma_db.Failure(f"the backend at {self.base} had no catalogue within {seconds} s: "
                                f"check `docker compose {' '.join(COMPOSE)} logs backend`")


def setting(name: str, default: str | None = None) -> str:
    value = quorma_db.setting(name) or default
    if not value:
        raise quorma_db.Failure(f"set {name} (environment or .env)")
    return value


def fresh_demo_stack(admin_user: str, admin_email: str, admin_password: str) -> None:
    """Deletes the demo volume and starts the demo stack on a new one: the backend loads the catalogue and creates the
    admin from the QUORMA_ADMIN_* values handed to compose here. The normal database is never touched."""
    compose = ["docker", "compose", *COMPOSE]
    print("Stopping the demo stack and deleting its database...")
    quorma_db.run(compose + ["down"])
    removed = subprocess.run(["docker", "volume", "rm", DEMO_VOLUME], stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    if removed.returncode != 0 and b"no such volume" not in removed.stderr.lower():
        raise quorma_db.Failure(f"could not delete {DEMO_VOLUME}: {removed.stderr.decode('utf-8', 'replace').strip()}")
    print("Starting the database, the engine and the backend...")
    env = {**os.environ, "QUORMA_ADMIN_USERNAME": admin_user, "QUORMA_ADMIN_EMAIL": admin_email,
           "QUORMA_ADMIN_PASSWORD": admin_password}
    quorma_db.run(compose + ["up", "-d", "--build", "postgres", "engine", "backend"], env=env)


def seed(api: Api, admin_user: str, admin_password: str, password: str) -> list[str]:
    avatars = json.loads((REPO / "data" / "profile" / "avatars.json").read_text(encoding="utf-8"))["avatars"]
    admin = api.need("POST", "/auth/login", body={"username": admin_user, "password": admin_password})["token"]

    print("Players: registration, profile, credits, packs...")
    tokens: dict[str, str] = {}
    for i, (name, display) in enumerate(PLAYERS):
        api.call("POST", "/auth/register", body={"username": name, "email": f"{name.replace('.', '')}@demo.quorma.it",
                                                 "password": password})
        tokens[name] = api.need("POST", "/auth/login", body={"username": name, "password": password})["token"]
        api.call("PUT", "/me/profile", tokens[name], {"displayName": display, "avatar": avatars[i % len(avatars)]})
        user = api.need("GET", f"/admin/users?q={name}", admin)["items"][0]
        api.call("POST", f"/admin/users/{user['id']}/credits", admin, {"amount": CREDITS, "reason": "Crediti della demo"})
        for j, pack in enumerate(PACKS + PACKS[: i % 3]):           # 3 to 5 packs each, both factions
            api.call("POST", "/packs/open", tokens[name], {"packType": pack, "faction": FACTIONS[(i + j) % 2]},
                     {"Idempotency-Key": str(uuid.uuid4())})

    def decks(name: str, starting: str) -> tuple[str, list[dict]]:
        mine = api.need("GET", "/decks", tokens[name])
        chosen = {d["faction"]: d["id"] for d in mine if d["defense"]}
        return starting, [{"faction": f, "deckId": chosen[f]} for f in FACTIONS]

    def free_card(name: str) -> str | None:
        """A card from a pack, so neither a starter card nor one in a defense deck: tradeable."""
        cards = api.need("GET", "/collection", tokens[name])["cards"]
        return next((c["cardInstanceId"] for c in cards if c.get("originType") != "STARTER"), None)

    print("Friends...")
    names = [p[0] for p in PLAYERS]
    pairs = [(names[i], names[(i + 1) % len(names)]) for i in range(len(names))] + [(names[0], names[4]), (names[2], names[6])]
    for a, b in pairs:
        api.call("POST", "/friends/requests", tokens[a], {"username": b})
        received = api.call("GET", "/friends/requests", tokens[b]) or {"received": []}
        for r in received["received"]:
            if r["username"] == a:
                api.call("POST", f"/friends/requests/{r['id']}/accept", tokens[b])
    api.call("POST", "/friends/requests", tokens[names[1]], {"username": names[5]})   # left pending

    print("Trades...")
    done = api.call("POST", "/trades", tokens[names[0]], {"recipientUsername": names[1],
                                                          "offer": [free_card(names[0])], "request": [free_card(names[1])]})
    if done:
        api.call("POST", f"/trades/{done['id']}/accept", tokens[names[1]])
    api.call("POST", "/trades", tokens[names[2]], {"recipientUsername": names[3],
                                                   "offer": [free_card(names[2])], "request": [free_card(names[3])]})  # pending

    print("Matches: challenges and matchmaking...")
    for i, (a, b) in enumerate([(names[0], names[1]), (names[2], names[3]), (names[4], names[0]), (names[5], names[6])]):
        start, body = decks(a, FACTIONS[i % 2])
        ch = api.call("POST", "/challenges", tokens[a], {"opponentUsername": b, "startingFaction": start, "decks": body})
        if ch:
            api.call("POST", f"/challenges/{ch['id']}/accept", tokens[b], {"decks": decks(b, start)[1]})
    start, body = decks(names[7], FACTIONS[0])
    api.call("POST", "/challenges", tokens[names[7]], {"opponentUsername": names[2], "startingFaction": start, "decks": body})  # pending
    for i, name in enumerate(names):
        for k in range(2):
            start, body = decks(name, FACTIONS[(i + k) % 2])
            api.call("POST", "/matchmaking", tokens[name], {"startingFaction": start, "decks": body})

    print("Matches: ranked...")
    for i, name in enumerate(names):
        for k in range(1 + i % 2):                                  # 1 or 2 each, so the ratings spread
            start, body = decks(name, FACTIONS[(i + k + 1) % 2])
            api.call("POST", "/ranked", tokens[name], {"startingFaction": start, "decks": body})

    print("News and a contact message...")
    api.call("POST", "/admin/news", admin, {"texts": {
        "it": {"title": "Benvenuti nella beta di QUORMA", "summary": "La beta è aperta: mazzi iniziali, pacchetti, sfide e scambi tra amici.",
               "body": "Ogni nuovo giocatore riceve due mazzi iniziali e 200 crediti. Aprite i pacchetti, costruite i mazzi e sfidate i vostri amici."},
        "en": {"title": "Welcome to the QUORMA beta", "summary": "The beta is open: starter decks, packs, challenges and trades between friends.",
               "body": "Every new player gets two starter decks and 200 credits. Open packs, build decks and challenge your friends."}}})
    api.call("POST", "/admin/news", admin, {"texts": {
        "it": {"title": "La classificata è aperta", "summary": "Le partite classificate muovono il vostro punteggio.", "body": "Giocate una serie classificata: l'avversario è scelto tra i giocatori con il punteggio più vicino al vostro."}}})
    api.call("POST", "/contact", body={"topic": "PROBLEM", "email": "ospite@demo.quorma.it", "subject": "Pacchetto",
                                       "message": "Ho aperto un pacchetto ma non vedo le carte nella collezione."})
    return names


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Build the demo database dump (deploy/demo/quorma-demo.sql).")
    ap.add_argument("--keep-going", action="store_true", help="report and skip a refused step instead of stopping")
    args = ap.parse_args(argv)
    try:
        quorma_db.require_docker()
        admin_user = setting("QUORMA_ADMIN_USERNAME", "admin")
        admin_email = setting("QUORMA_ADMIN_EMAIL")
        admin_password = setting("QUORMA_ADMIN_PASSWORD")
        password = setting("QUORMA_DEMO_PASSWORD")
        api = Api(API, args.keep_going)

        # an empty demo database: the old dump must not be loaded into the new volume
        previous = SEED.with_suffix(".sql.previous")
        if SEED.exists():
            SEED.replace(previous)
        try:
            fresh_demo_stack(admin_user, admin_email, admin_password)
            api.wait_for_catalogue()
            names = seed(api, admin_user, admin_password, password)
            print("Waiting for the statistics (they are added in the background)...")
            time.sleep(10)
            quorma_db.cmd_dump(quorma_db.Compose(COMPOSE[1::2]), argparse.Namespace(out=str(SEED)))
        except BaseException:
            if previous.exists() and not SEED.exists():
                previous.replace(SEED)                          # put the old dump back: nothing half-built is left
            raise
        if previous.exists():
            previous.unlink()
        print(f"\nDemo dump written: {SEED}")
        print(f"Players (password from QUORMA_DEMO_PASSWORD): {', '.join(names)}")
        print(f"Admin: {admin_user} (password from QUORMA_ADMIN_PASSWORD)")
        if api.skipped:
            print(f"{len(api.skipped)} step(s) skipped, see above.")
        return 0
    except quorma_db.Failure as e:
        print(f"Error: {e}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
