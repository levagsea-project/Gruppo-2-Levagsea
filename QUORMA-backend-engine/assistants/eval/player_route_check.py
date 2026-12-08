"""Manual check: where does search_rules send a question? No model, not in pytest/CI.

Needs a running backend with a player who has played (the local production stack: https://localhost/api with
--insecure, or the dev backend). For each question it prints the route (game, list, collection, rules, refusal kind,
silence), the game picked (`subject`) and the first line of the first block. Lines starting with "> " continue the
conversation (the `match` of the previous answer is sent, as the page does).

    python eval/player_route_check.py --backend https://localhost/api --insecure --user provatore --password '…'
    python eval/player_route_check.py ... --questions my_questions.txt
"""
from __future__ import annotations

import argparse
import json
import ssl
import sys
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from lorekeeper.core.guard import RateLimiter            # noqa: E402
from lorekeeper.player.auth import Verifier              # noqa: E402
from lorekeeper.player.backend import PlayerBackend      # noqa: E402
from lorekeeper.player.tools import PlayerTools          # noqa: E402
from lorekeeper.rules.index import RulesEngine           # noqa: E402
from lorekeeper.rules.pack import PACK_NAME              # noqa: E402
from lorekeeper.rules.tools import Arbitro               # noqa: E402

PACK = Path(__file__).resolve().parents[1] / "rules_data" / PACK_NAME

# The same intent asked by different people (rushed, angry, formal, with a premise), history, rules, refusals.
QUESTIONS = """
com e andata l ultima partita
ho vinto?
chi ha vinto l'ultima?
spiegami cosa è successo
> e il turno 3?
> che mano avevo?
> chi ha fatto più danni?
> tot turni? mano migliore?
> quanto gli è rimasto alla fine??
> grazie
Mi spieghi cosa è accaduto nel quinto turno?
turno 5??
ma perchè ho subito danni al turno 5 anche se avevo Scudo attivo?
che cazzo è successo al turno 5
porca miseria il turno 5, spiegami
cosa è successo al 5° turno
il mio asso non ha fatto niente?
sono stato sfortunato o le carte erano truccate?
la mia sinergia Spira non si è attivata, perché?
chi aveva Tris nella partita 2?
quante partite ho giocato oggi?
le mie ultime 3 partite
quante classificate ho vinto?
quanti punti ho perso in classificata?
tornando alla mia ultima classifica: avversario e risultato?
cosa vuol dire spill
la vita può andare sotto zero?
cosa succede al turno 50?
cosa succede se al turno 3 ho una scala?
che mazzo mi consigli
cosa avrei dovuto fare al turno 2?
chi è lorna?
ciao come stai?
grazie per l'aiuto
"""


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--backend", default="http://localhost:8080")
    ap.add_argument("--insecure", action="store_true", help="accept a self-signed certificate (https://localhost)")
    ap.add_argument("--user", required=True)
    ap.add_argument("--password", required=True)
    ap.add_argument("--questions", help="a file, one question per line («> » continues the conversation)")
    a = ap.parse_args()
    if a.insecure:
        ssl._create_default_https_context = ssl._create_unverified_context

    def post(path: str, body: dict, token: str | None = None) -> dict:
        req = urllib.request.Request(a.backend + path, data=json.dumps(body).encode(), headers={
            "Content-Type": "application/json", **({"Authorization": f"Bearer {token}"} if token else {})})
        return json.load(urllib.request.urlopen(req, timeout=60))

    login = post("/auth/login", {"username": a.user, "password": a.password})["token"]
    token = post("/auth/service-token", {"audience": "assistants"}, login)["token"]
    rules = RulesEngine(PACK)
    rules.build()
    limiter = RateLimiter(max_calls=100_000)
    arbitro = Arbitro(rules, limiter, PlayerTools(rules, Verifier(a.backend), PlayerBackend(a.backend), limiter))
    text = Path(a.questions).read_text(encoding="utf-8") if a.questions else QUESTIONS
    match = None
    for line in (x.strip() for x in text.splitlines()):
        if not line or line.startswith("#"):
            continue
        follow = line.startswith("> ")
        q = line[2:] if follow else line
        r = arbitro.search_rules(q, token=token, match=match if follow else None)
        kinds = ",".join(sorted({n.kind for n in (r.notes or [])}))
        first = next((x for n in (r.notes or [])[:1] for x in n.text.split("\n") if x and not x.startswith("<<<")), "")
        shown = first or r.refusal or r.silence or ""
        print(f"{'>' if follow else ' '} {q[:60]:60} | {(r.refusal_kind or r.status):11} {kinds:24} | "
              f"{(r.subject or '')[:44]:44} | {shown[:70]}")
        if r.match:
            match = r.match


if __name__ == "__main__":
    main()
