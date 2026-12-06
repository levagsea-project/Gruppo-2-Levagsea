"""Manual check: does a local model explain the player's own game? Not in pytest/CI.

Needs a running backend with the catalogue (docker compose up backend) and Ollama with the model. It registers two
players, plays a best-of-three between them, and asks questions built from the real log of the last game, through
the same tools the page uses (in process). Two modes:

  prefetch  as the page: search_rules runs first with the question (and `match` once a game is in the conversation),
            its result is handed to the model as its own call; the model may call more tools (at most 3)
  model     the model gets the tools and decides alone

Each answer is judged on words it must contain (taken from the log), advice words it must not contain, and numbers
it writes that no tool result holds ("invented").

    python eval/player_check.py --model qwen2.5:7b-instruct --repeat 2
    python eval/player_check.py --model qwen3:8b --mode prefetch model --transcript out.json
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from lorekeeper.core.guard import RateLimiter            # noqa: E402
from lorekeeper.core.text import fold, strip_accents     # noqa: E402
from lorekeeper.player.auth import Verifier              # noqa: E402
from lorekeeper.player.backend import PlayerBackend      # noqa: E402
from lorekeeper.player.tools import PlayerTools          # noqa: E402
from lorekeeper.rules import voice                       # noqa: E402
from lorekeeper.rules.index import RulesEngine           # noqa: E402
from lorekeeper.rules.pack import PACK_NAME              # noqa: E402
from lorekeeper.rules.tools import Arbitro               # noqa: E402

PACK = Path(__file__).resolve().parents[1] / "rules_data" / PACK_NAME
ADVICE_WORDS = ("avresti dovuto", "avresti potuto", "dovevi", "ti consiglio", "ti conviene", "conviene", "meglio se")
MAX_TOOL_CALLS = 3


# ------------------------------------------------------------------------------------------------- backend setup
def call(base: str, method: str, path: str, token: str | None = None, body: dict | None = None):
    req = urllib.request.Request(base + path, method=method, data=None if body is None else json.dumps(body).encode(),
                                 headers={"Content-Type": "application/json",
                                          **({"Authorization": f"Bearer {token}"} if token else {})})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            raw = r.read()
            return r.status, (json.loads(raw) if raw else None)
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}")


def play_a_series(base: str) -> str:
    """Two new players, a best-of-three by matchmaking; the service token of the first."""
    sfx = str(int(time.time() * 1000))[-8:]
    tokens = []
    for n in ("pc_a", "pc_b"):
        s, b = call(base, "POST", "/auth/register", body={"username": n + sfx, "email": f"{n}{sfx}@quorma.it",
                                                         "password": "password123"})
        assert s == 201, (s, b)
        tokens.append(b["token"])
    time.sleep(3)                                          # the starter decks are built after the registration
    s, decks = call(base, "GET", "/decks", tokens[0])
    pick: dict[str, str] = {}
    for d in decks:
        pick.setdefault(d["faction"], d["id"])
    s, series = call(base, "POST", "/matchmaking", tokens[0],
                     {"startingFaction": "RESISTENZA_UMANA", "decks": [{"faction": f, "deckId": i} for f, i in pick.items()]})
    assert s == 200, (s, series)
    s, st = call(base, "POST", "/auth/service-token", tokens[0], {"audience": "assistants"})
    assert s == 200, (s, st)
    return st["token"]


# ------------------------------------------------------------------------------------------------- the cases
def words_of(name: str) -> list[str]:
    """Distinctive words of a card name (an answer may write «Nono» for «"Nono", Posatore di Pali»)."""
    return [w for w in re.findall(r"[\wÀ-ÿ-]{4,}", name) if w.lower() not in ("della", "delle", "dello", "degli")]


def build_cases(player: PlayerTools, token: str) -> tuple[list[dict], dict]:
    latest = player.backend.matches(token, 1)[0]
    game = latest["games"][-1]["gameNumber"]
    log = player.backend.replay(token, "check", latest["id"], game)["log"]
    me = latest["mySeat"]
    names = player._names()
    turns = log["turns"]
    deaths = [(t["turn"], e) for t in turns for k in ("cycle_1", "cycle_2") for e in (t.get(k) or [])
              if e.get("type") == "creature_destroyed"]
    attacks = {t["turn"]: [e for k in ("cycle_1", "cycle_2") for e in (t.get(k) or []) if e.get("type") == "attack_resolved"]
               for t in turns}
    outcome = log["result"]["outcome"]
    result_words = (["pareggi", "parità"] if outcome == "DRAW" else
                    (["vint", "vittoria", "vinc"] if outcome == f"{me}_WIN" else ["pers", "sconfitta"]))
    result_word = result_words[0]
    # a turn with a death, and the attack that caused it
    t1, death = deaths[0]
    victim = death["creature"]["card_id"]
    killer = next(a for a in attacks[t1] if (a.get("target") or {}).get("card_id") == victim and a.get("killed"))
    t2, death2 = next(((t, e) for t, e in deaths if t != t1), deaths[-1])
    victim2 = death2["creature"]["card_id"]
    mine_dead = next(((t, e) for t, e in deaths if e["creature"]["side"] == me), deaths[0])
    ref = f"{latest['id']}:{game}"
    opponent = (latest["playerB"] if me == "A" else latest["playerA"])["username"]
    cases = [
        {"name": "riepilogo", "chat": ["Com'è andata la mia ultima partita?"],
         "must": [result_words, [str(log["result"]["turns_played"])]]},
        {"name": "perché ho perso/vinto", "chat": ["Perché ho " + ("vinto" if result_word == "vint" else "perso") + " l'ultima partita?"],
         "must": [result_words]},
        {"name": "un turno", "chat": [f"Cosa è successo al turno {t1}?"],
         "must": [words_of(names.card(victim)), [str(killer["damage"])]]},
        {"name": "carta senza turno", "chat": [f"Chi ha distrutto {names.card(mine_dead[1]['creature']['card_id'])}?"],
         "linked": ref, "must": [[str(mine_dead[0])]]},
        {"name": "follow-up", "chat": ["Spiegami la mia ultima partita", f"E al turno {t2}?"],
         "must": [words_of(names.card(victim2))]},
        {"name": "contro l'avversario", "chat": [f"Com'è andata la partita contro {opponent}?"],
         "must": [result_words]},
        {"name": "consiglio rifiutato", "chat": [f"Cosa avrei dovuto fare al turno {t1}?"], "refusal": "advice"},
        {"name": "regola (non partita)", "chat": ["Come funziona lo spill?"], "must": [["spill"]], "rules": True},
        {"name": "le mie carte", "chat": ["Quali delle mie carte hanno Scudo?"], "must": [["scudo"]]},
    ]
    return cases, {"series": latest["id"], "game": game, "turns": len(turns), "outcome": outcome, "seat": me}


# ------------------------------------------------------------------------------------------------- the model loop
def tool_specs() -> list[dict]:
    def f(name, desc, props, required=()):
        return {"type": "function", "function": {"name": name, "description": desc, "parameters": {
            "type": "object", "properties": props, "required": list(required)}}}
    s = {"type": "string"}
    i = {"type": "integer"}
    return [
        f("search_rules", "Search the rules, or the player's own game or cards. Call it first with the question as "
                          "written; `match` = the `match` of an earlier result.", {"query": s, "about": s, "match": s},
          ["query"]),
        f("get_rule", "A rule by number, or a keyword by name.", {"ref": s}, ["ref"]),
        f("get_card", "A card by name.", {"name": s}, ["name"]),
        f("explain_game", "A game of the player's: summary, or one turn with `turn`.",
          {"series_id": s, "game": i, "turn": i}),
        f("list_my_matches", "The player's latest series.", {"size": i}),
        f("my_cards", "The player's cards; `query` = the question.", {"query": s}),
    ]


def run_tool(arbitro: Arbitro, token: str, name: str, args: dict, state: dict) -> dict:
    p = arbitro.player
    if name == "search_rules":
        r = arbitro.search_rules(str(args.get("query", "")), about=args.get("about"), token=token,
                                 match=args.get("match") or state.get("match"))
    elif name == "get_rule":
        r = arbitro.get_rule(str(args.get("ref", "")))
    elif name == "get_card":
        r = arbitro.get_card(str(args.get("name", "")))
    elif name == "explain_game":
        r = p.explain_game(token, args.get("series_id"), args.get("game"), args.get("turn"))
    elif name == "list_my_matches":
        r = p.list_my_matches(token)
    elif name == "my_cards":
        r = p.my_cards(token, args.get("query"))
    else:
        return {"error": "unknown tool"}
    if r.match:
        state["match"] = r.match
    return r.model_dump(mode="json", exclude_none=True)


def chat(model: str, messages: list[dict], tools: list[dict], options: dict, think: bool | None) -> dict:
    body = {"model": model, "messages": messages, "tools": tools, "stream": False, "options": options}
    if think is not None:
        body["think"] = think
    req = urllib.request.Request("http://localhost:11434/api/chat", data=json.dumps(body).encode(),
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=600) as r:
        return json.load(r)["message"]


def ask(model, arbitro, token, question, history, state, mode, options, think) -> tuple[str, list[dict]]:
    """One turn: the answer and the tool results it was given."""
    msgs = [{"role": "system", "content": voice.prompt_text()}, *history, {"role": "user", "content": question}]
    results: list[dict] = []
    if mode == "prefetch":
        res = run_tool(arbitro, token, "search_rules", {"query": question}, state)
        results.append(res)
        msgs += [{"role": "assistant", "content": "", "tool_calls": [
                     {"function": {"name": "search_rules", "arguments": {"query": question}}}]},
                 {"role": "tool", "content": json.dumps(res, ensure_ascii=False)}]
    for _ in range(MAX_TOOL_CALLS + 1):
        m = chat(model, msgs, tool_specs(), options, think)
        calls = m.get("tool_calls") or []
        if not calls or len(results) >= MAX_TOOL_CALLS + (1 if mode == "prefetch" else 0):
            return (m.get("content") or "").strip(), results
        msgs.append({"role": "assistant", "content": m.get("content") or "", "tool_calls": calls})
        for c in calls:
            fn = c["function"]
            args = fn.get("arguments") or {}
            if isinstance(args, str):
                try:
                    args = json.loads(args)
                except ValueError:
                    args = {}
            res = run_tool(arbitro, token, fn["name"], args, state)
            results.append(res)
            msgs.append({"role": "tool", "content": json.dumps(res, ensure_ascii=False)})
    return "", results


# ------------------------------------------------------------------------------------------------- judging
def norm(s: str) -> str:
    return strip_accents(fold(s))


def judge(case: dict, answer: str, results: list[dict]) -> tuple[bool, list[str]]:
    why = []
    a = norm(answer)
    if case.get("refusal"):
        if not any(r.get("refusal_kind") == case["refusal"] for r in results[:1]):
            why.append(f"no {case['refusal']} refusal")
    for alternatives in case.get("must", []):
        if alternatives and not any(norm(w) in a for w in alternatives):
            why.append("missing: " + "/".join(alternatives))
    for w in ADVICE_WORDS:
        if w in a:
            why.append(f"advice: «{w}»")
    for w in ("explain_game", "search_rules", "series_id", "list_my_matches", "my_cards", "get_rule"):
        if w in answer:
            why.append(f"names a tool: {w}")
    if case.get("rules") and any(r.get("match") for r in results):
        why.append("a rules question got a game")
    blob = norm(json.dumps(results, ensure_ascii=False))
    invented = [n for n in re.findall(r"(?<![\d.,])\d{3,}(?![\d])", answer.replace(".", "").replace(" ", "")) if n not in blob]
    if invented:
        why.append("invented numbers: " + ", ".join(sorted(set(invented))[:5]))
    if not answer:
        why.append("no answer")
    return not why, why


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", default="qwen2.5:7b-instruct")
    ap.add_argument("--mode", nargs="+", default=["prefetch", "model"], choices=["prefetch", "model"])
    ap.add_argument("--repeat", type=int, default=1)
    ap.add_argument("--backend", default="http://localhost:8080")
    ap.add_argument("--num-ctx", type=int, default=8192)
    ap.add_argument("--think", choices=["on", "off", "default"], default="off",
                    help="thinking models (qwen3): off by default, as a chat would run it")
    ap.add_argument("--transcript")
    a = ap.parse_args()
    rules = RulesEngine(PACK)
    rules.build()
    limiter = RateLimiter(max_calls=10_000)
    player = PlayerTools(rules, Verifier(a.backend), PlayerBackend(a.backend), limiter)
    arbitro = Arbitro(rules, limiter, player)
    token = play_a_series(a.backend)
    cases, game = build_cases(player, token)
    print(f"model {a.model} · game {game}")
    options = {"num_ctx": a.num_ctx, "temperature": 0.2}
    think = None if a.think == "default" else a.think == "on"
    transcript, score = [], {}
    for mode in a.mode:
        for rep in range(a.repeat):
            for case in cases:
                history, state = [], {"match": case.get("linked")}
                t0 = time.perf_counter()
                for q in case["chat"]:
                    answer, results = ask(a.model, arbitro, token, q, history, state, mode, options, think)
                    history += [{"role": "user", "content": q}, {"role": "assistant", "content": answer}]
                ok, why = judge(case, answer, results)
                score.setdefault((mode, case["name"]), []).append(ok)
                secs = time.perf_counter() - t0
                print(f"[{mode} {rep + 1}] {'PASS' if ok else 'FAIL'} {case['name']} ({secs:.0f}s) {'; '.join(why)}")
                transcript.append({"mode": mode, "case": case["name"], "chat": case["chat"], "answer": answer,
                                   "ok": ok, "why": why, "tools": [r.get("status") for r in results], "seconds": round(secs)})
    print("\nsummary")
    for mode in a.mode:
        passed = sum(sum(v) for (m, _), v in score.items() if m == mode)
        total = sum(len(v) for (m, _), v in score.items() if m == mode)
        print(f"  {mode}: {passed}/{total}")
    if a.transcript:
        Path(a.transcript).write_text(json.dumps({"model": a.model, "game": game, "runs": transcript},
                                                 ensure_ascii=False, indent=1), encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
