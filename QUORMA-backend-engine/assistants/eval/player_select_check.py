"""Manual check: which game does search_rules pick from a new chat? Not in pytest/CI.

Needs a running backend with the catalogue (docker compose up backend). A new player plays two challenges by
nickname (against two new players), a ranked series and a matchmaking series; then each question is asked with no
game linked, and the game search_rules picks is compared with the one the question means (built from the real
history). No model: this checks the server's choice only.

    python eval/player_select_check.py
"""
import json, sys, time, urllib.request, urllib.error
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from lorekeeper.core.guard import RateLimiter
from lorekeeper.player.auth import Verifier
from lorekeeper.player.backend import PlayerBackend
from lorekeeper.player.tools import PlayerTools
from lorekeeper.rules.index import RulesEngine
from lorekeeper.rules.tools import Arbitro

B = "http://localhost:8080"
def call(method, path, token=None, body=None):
    req = urllib.request.Request(B + path, method=method, data=None if body is None else json.dumps(body).encode(),
                                 headers={"Content-Type": "application/json", **({"Authorization": f"Bearer {token}"} if token else {})})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            raw = r.read(); return r.status, (json.loads(raw) if raw else None)
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}")

sfx = str(int(time.time()))[-6:]
users = {}
for n in ("io", "luca", "marta"):
    s, b = call("POST", "/auth/register", body={"username": f"{n}{sfx}", "email": f"{n}{sfx}@quorma.it", "password": "password123"})
    assert s == 201, b; users[n] = b["token"]
time.sleep(3)
def decks(tok):
    s, ds = call("GET", "/decks", tok); pick = {}
    for d in ds: pick.setdefault(d["faction"], d["id"])
    return [{"faction": f, "deckId": i} for f, i in pick.items()]
def challenge(opp, faction):
    s, c = call("POST", "/challenges", users["io"], {"opponentUsername": f"{opp}{sfx}", "startingFaction": faction, "decks": decks(users["io"])})
    assert s in (200, 201), c
    s, r = call("POST", f"/challenges/{c['id']}/accept", users[opp], {"decks": decks(users[opp])}); assert s == 200, r
    return c["code"]
code_luca = challenge("luca", "RESISTENZA_UMANA")
code_marta = challenge("marta", "POTENZE_ARTIFICIALI")
s, r = call("POST", "/ranked", users["io"], {"startingFaction": "RESISTENZA_UMANA", "decks": decks(users["io"])}); assert s == 200, r
s, r = call("POST", "/matchmaking", users["io"], {"startingFaction": "POTENZE_ARTIFICIALI", "decks": decks(users["io"])}); assert s == 200, r
s, st = call("POST", "/auth/service-token", users["io"], {"audience": "assistants"}); tok = st["token"]
s, series = call("GET", "/matches?size=10", users["io"])
by = {}
for x in series:
    opp = (x["playerB"] if x["mySeat"] == "A" else x["playerA"])["username"]
    by[x["id"]] = x
    print(f"{x['kind']:12} vs {opp:16} code={x.get('code')} outcome={x['outcome']} seat={x['mySeat']} games=" +
          ",".join(f"{g['gameNumber']}:{g['outcome']}:{g['factionA'] if x['mySeat']=='A' else g['factionB']}" for g in x["games"]))
flat = [(x["id"], g["gameNumber"]) for x in series for g in reversed(x["games"])]
def sid(kind=None, opp=None, code=None):
    for x in series:
        o = (x["playerB"] if x["mySeat"] == "A" else x["playerA"])["username"]
        if (kind is None or x["kind"] == kind) and (opp is None or o == opp) and (code is None or x.get("code") == code):
            return x["id"]
def last(s): return f"{s}:{by[s]['games'][-1]['gameNumber']}"
def won(x, g): return g["outcome"] == f"{x['mySeat']}_WIN"
first_won = next((f"{x['id']}:{g['gameNumber']}" for x in series for g in reversed(x["games"]) if won(x, g)), None)
first_lost = next((f"{x['id']}:{g['gameNumber']}" for x in series for g in reversed(x["games"]) if g["outcome"] not in ("DRAW",) and not won(x, g)), None)
ru = next((f"{x['id']}:{g['gameNumber']}" for x in series for g in reversed(x["games"])
           if (g['factionA'] if x['mySeat']=='A' else g['factionB']) == "RESISTENZA_UMANA"), None)
L, M = f"luca{sfx}", f"marta{sfx}"
latest = series[0]["id"]
cases = [
    ("Com'è andata la mia ultima partita?", last(latest)),
    ("Spiegami la mia ultima partita", last(latest)),
    ("Perché ho perso?", last(latest)),
    (f"Spiegami la partita contro {L}", last(sid(opp=L))),
    (f"Perché ho perso contro {M}?", last(sid(opp=M))),
    (f"com'è andata con {L}?", last(sid(opp=L))),
    (f"Cosa è successo al turno 2 contro {L}?", last(sid(opp=L)) + " t2"),
    (f"Cosa è successo nella seconda partita contro {M}?", f"{sid(opp=M)}:2"),
    (f"Spiegami la prima partita con {M}", f"{sid(opp=M)}:1"),
    ("Com'è andata la mia ultima classificata?", last(sid(kind="RANKED"))),
    ("Spiegami la mia ultima partita classificata", last(sid(kind="RANKED"))),
    ("Spiegami la mia ultima sfida", last(sid(kind="CHALLENGE"))),
    (f"Spiegami la sfida con {L}", last(sid(opp=L))),
    (f"Spiegami la partita {code_luca}", last(sid(code=code_luca))),
    ("Com'è andata la penultima partita?", f"{flat[1][0]}:{flat[1][1]}"),
    ("Spiegami l'ultima partita che ho vinto", first_won),
    ("Spiegami l'ultima partita che ho perso", first_lost),
    ("Com'è andata l'ultima partita che ho giocato con la Resistenza?", ru),
    (f"Spiegami la partita {sid(opp=M)}", last(sid(opp=M))),
    ("Spiegami la partita contro qualcunoinesistente", "not_found"),
    (f"Fammi vedere la partita vs {L.upper()}", last(sid(opp=L))),
    (f"Com'è andata la serie contro {M}?", last(sid(opp=M))),
    (f"Spiegami la terza partita della serie contro {L}", f"{sid(opp=L)}:3" if len(by[sid(opp=L)]["games"]) > 2 else "not_found"),
    ("Spiegami la mia ultima sconfitta", first_lost),
    ("Com'è andata la mia penultima classificata?", "not_found"),
    (f"Spiegami il replay {code_marta}", last(sid(code=code_marta))),
    ("Spiegami la partita ch-ZZZZ-ZZZZ", "not_found"),
    (f"Perché al turno 2 contro {M} è morta la mia creatura?", last(sid(opp=M)) + " t2"),
    ("Chi vince una partita contro SEKTAC?", "rules"),
    ("Come funziona una sfida?", "rules"),
    ("Quando si gioca la terza partita di una serie?", "rules"),
    ("Contro chi è forte SEKTAC?", "rules"),
    ("Come funziona la classificata?", "rules"),
]
rules = RulesEngine(Path(__file__).resolve().parents[1] / "rules_data" / "rules-pack.it.json"); rules.build()
lim = RateLimiter(max_calls=10000)
a = Arbitro(rules, lim, PlayerTools(rules, Verifier(B), PlayerBackend(B), lim))
ok = 0
for q, want in cases:
    r = a.search_rules(q, token=tok)
    got = r.match or (r.refusal_kind and ("not_found" if "Non trovo" in (r.refusal or "") else r.refusal_kind)) or r.status
    if r.match and r.subject and "turno" in r.subject:
        got += " t" + r.subject.rsplit(" ", 1)[1]
    good = got == want or (want == "rules" and not r.match and r.status in ("notes", "silence"))
    ok += good
    print(("PASS " if good else "FAIL ") + q + ("" if good else f"\n     want {want}\n     got  {got}"))
print(f"{ok}/{len(cases)}")
