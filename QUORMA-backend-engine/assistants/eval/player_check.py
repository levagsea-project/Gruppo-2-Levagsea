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
from typing import Any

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
def call(base: str, method: str, path: str, token: str | None = None,
         body: dict | None = None) -> tuple[int, Any]:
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
    other = "B" if me == "A" else "A"
    totals = log.get("totals", {}).get("players", {})
    best = sorted((c for c in log.get("totals", {}).get("cards", []) if c.get("side") == me and c.get("damage_dealt")),
                  key=lambda c: -c["damage_dealt"])
    opposite = "vinto" if result_word != "vint" else "perso"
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
        # from the browser test of 2026-12-06
        {"name": "traboccamento", "chat": ["Quanto danno da traboccamento ho fatto nell'ultima partita?"],
         "must": [[str(totals.get(me, {}).get("spill_damage", "?"))]]},
        {"name": "carta che ha fatto più danni", "chat": ["Quale delle mie carte ha fatto più danni nell'ultima partita?"],
         "must": [words_of(names.card(best[0]["card_id"]))] if best else []},
        {"name": "creature in tutta la partita", "chat": ["Chi ha distrutto più creature in tutta la mia ultima partita?"],
         "must": [[str(totals.get(me, {}).get("kills", "?"))], [str(totals.get(other, {}).get("kills", "?"))]]},
        {"name": "perché è finita", "chat": ["Perché è finita così la mia ultima partita?"], "must": [["11."]]},
        {"name": "risultato dato per scontato", "chat": [f"Perché ho {opposite} la partita contro {opponent}?"]},
        # as a player types: no accents, typos, short questions, a conversation, small talk
        {"name": "senza accenti", "chat": ["com e andata l ultima partita"], "must": [result_words]},
        {"name": "ho vinto?", "chat": ["ho vinto?"], "must": [result_words]},
        {"name": "chi ha vinto l'ultima?", "chat": ["chi ha vinto l'ultima?"], "must": [result_words]},
        {"name": "conversazione: che mano avevo", "chat": ["perche ho perso" if result_word != "vint" else "perche ho vinto",
                                                          "e il turno 2?", "che mano avevo?"],
         "must": [[names.hand(turns[1]["evaluation"][me]["hand_type"])]] if len(turns) > 1 else []},
        # one series today: «1» (series) or the number of its games, both right
        {"name": "quante partite oggi", "chat": ["quante partite ho giocato oggi?"],
         "must": [["1 serie", f"{len(latest['games'])} partite", "una serie"]]},
        {"name": "grazie", "chat": ["Com'è andata la mia ultima partita?", "grazie"], "must": [["prego"]]},
        {"name": "ciao", "chat": ["ciao"], "must": [["arbitro"]]},
        # the same turn, asked by different people: formal, rushed, angry, «even though I had X»
        {"name": "turno: formale", "chat": [f"Mi spieghi cosa è accaduto nel turno numero {t1}?"],
         "must": [words_of(names.card(victim))]},
        {"name": "turno: di fretta", "chat": [f"turno {t1}??"], "must": [words_of(names.card(victim))]},
        {"name": "turno: arrabbiato", "chat": [f"che cazzo è successo al turno {t1}"], "must": [words_of(names.card(victim))]},
        {"name": "turno: anche se avevo", "chat": [f"ma perchè al turno {t1} ho perso creature anche se avevo Scudo attivo?"],
         # the premise («avevo Scudo attivo») corrected is the point; the creature lost is a bonus
         "must": [words_of(names.card(victim)) + ["non ha contato", "non compare"]]},
        {"name": "sconfitta: frustrato", "chat": ["non capisco come ho fatto a perdere, spiegami"]},
        # 2026-12-07: the hands defined in the ruleset, the attacks by side, the whole series added up
        {"name": "cos'è un tris", "chat": ["Cos'è un tris?"], "must": [["3 creature", "tre creature"]], "rules": True},
    ]
    theirs = next(((t, a) for t in sorted(attacks) for a in attacks[t] if (a.get("attacker") or {}).get("side") == other),
                  None)
    if theirs:
        cases.append({"name": "attacchi dell'avversario", "chat": [f"Quali creature dell'avversario hanno attaccato al turno {theirs[0]}?"],
                      "must": [words_of(names.card(theirs[1]["attacker"]["card_id"]))]})
    lost = 0
    for g in latest["games"]:
        lg = player.backend.replay(token, "check", latest["id"], g["gameNumber"])["log"]
        start, end = lg.get("header", {}).get("starting_life"), lg.get("result", {}).get("life", {}).get(me)
        if isinstance(start, int) and isinstance(end, int):
            lost += max(0, start) - max(0, end)
    # a typo in the card's name (two letters swapped in its longest word): the same turn as spelled right
    long_word = max(words_of(names.card(mine_dead[1]["creature"]["card_id"])), key=len, default="")
    if len(long_word) >= 6:
        typo = long_word[:2] + long_word[3] + long_word[2] + long_word[4:]
        cases.append({"name": "carta scritta male", "chat": [f"Chi ha distrutto {typo}?"], "linked": ref,
                      "must": [[str(mine_dead[0])]]})
    cases.append({"name": "tutta la serie", "chat": ["Quanti punti vita ho perso in tutta la serie?"],
                  "must": [[str(lost), f"{lost:,}".replace(",", "."), f"{lost:,}".replace(",", " ")]]})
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
    assert p is not None, "Arbitro built without the player's tools"
    if name == "search_rules":
        r = arbitro.search_rules(str(args.get("query", "")), about=args.get("about"), token=token,
                                 match=args.get("match") or state.get("match"))
    elif name == "get_rule":
        r = arbitro.get_rule(str(args.get("ref", "")))
    elif name == "get_card":
        r = arbitro.get_card(str(args.get("name", "")))
    elif name == "explain_game":
        r = p.explain(token, args.get("series_id"), args.get("game"), args.get("turn"))
    elif name == "list_my_matches":
        r = p.list_my_matches(token)
    elif name == "my_cards":
        r = p.my_cards(token, args.get("query"))
    else:
        return {"error": "unknown tool"}
    if r.match:
        state["match"] = r.match
    return r.model_dump(mode="json", exclude_none=True)


# Where the model runs: Ollama (default) or any OpenAI-compatible API (Gemini, Groq, OpenRouter…), set by main().
# The key comes from the environment (LK_API_KEY), never from the command line or a file.
PROVIDER: dict[str, Any] = {"kind": "ollama", "base": "", "key": None, "pause": 0.0, "budget": 0, "sent": 0}


def to_openai(messages: list[dict]) -> list[dict]:
    """The loop's messages (Ollama's shape) for an OpenAI-compatible API: ids on tool calls, string arguments."""
    out, pending, n = [], [], 0
    for m in messages:
        if m.get("tool_calls"):
            calls = []
            for c in m["tool_calls"]:
                n += 1
                args = c["function"].get("arguments") or {}
                calls.append({"id": f"call-{n}", "type": "function", "function": {
                    "name": c["function"]["name"], "arguments": args if isinstance(args, str) else json.dumps(args)}})
                pending.append(f"call-{n}")
            out.append({"role": "assistant", "content": m.get("content") or "", "tool_calls": calls})
        elif m["role"] == "tool":
            out.append({"role": "tool", "tool_call_id": pending.pop(0) if pending else "call-0", "content": m["content"]})
        else:
            out.append({"role": m["role"], "content": m.get("content") or ""})
    return out


def chat_openai(model: str, messages: list[dict], tools: list[dict], temperature: float) -> dict:
    body = json.dumps({"model": model, "messages": to_openai(messages), "tools": tools,
                       "temperature": temperature}).encode()
    msg: dict = {}
    for attempt in range(2):
        # every attempt counts, a rejected one too (Google counted the 429s against the free daily quota, 2026-12-06)
        if PROVIDER["sent"] >= PROVIDER["budget"]:
            raise QuotaExhausted(f"request budget of {PROVIDER['budget']} reached (--max-requests)")
        PROVIDER["sent"] += 1
        time.sleep(PROVIDER["pause"])                # free tiers allow a few requests per minute
        req = urllib.request.Request(PROVIDER["base"].rstrip("/") + "/chat/completions", data=body, headers={
            "Content-Type": "application/json", "Authorization": f"Bearer {PROVIDER['key']}"})
        try:
            with urllib.request.urlopen(req, timeout=300) as r:
                msg = json.load(r)["choices"][0]["message"]
            break
        except urllib.error.HTTPError as e:
            text = e.read().decode("utf-8", "replace")
            # the daily quota (free tiers: «requests per day»): no retry helps, and every question after it fails too
            if e.code == 429 and re.search(r"per ?day|PerDay|requests_per_day", text, re.I):
                raise QuotaExhausted(f"daily quota reached: {text[:300]}") from e
            if e.code in (429, 503) and attempt < 1:  # per-minute limit or overloaded: wait once, then give up
                time.sleep(65)
                continue
            raise ModelError(f"{PROVIDER['base']} {e.code}: {text[:300]}") from e
    calls = []
    for c in msg.get("tool_calls") or []:
        try:
            args = json.loads(c["function"].get("arguments") or "{}")
        except ValueError:
            args = {}
        calls.append({"function": {"name": c["function"]["name"], "arguments": args}})
    return {"content": msg.get("content") or "", "tool_calls": calls}


def chat(model: str, messages: list[dict], tools: list[dict], options: dict, think: bool | None) -> dict:
    if PROVIDER["kind"] == "openai":
        return chat_openai(model, messages, tools, options.get("temperature", 0.2))
    body = {"model": model, "messages": messages, "tools": tools, "stream": False, "options": options}
    if think is not None:
        body["think"] = think
    req = urllib.request.Request("http://localhost:11434/api/chat", data=json.dumps(body).encode(),
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=600) as r:
            return json.load(r)["message"]
    except urllib.error.HTTPError as e:            # Ollama's own error (a tool call it cannot parse, memory)
        raise ModelError(f"Ollama {e.code}: {e.read().decode('utf-8', 'replace')[:300]}") from e


class ModelError(RuntimeError):
    """The model call failed: the question is judged as failed and the run goes on."""


class QuotaExhausted(RuntimeError):
    """The provider's daily quota is used up: the run stops, keeping the answers it has."""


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


UUID_RE = re.compile(r"\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b", re.I)


def game_checks(answer: str, results: list[dict]) -> list[str]:
    """For an answer about a game: the result said as the replay says it, the number of turns, life never below 0."""
    why = []
    blocks = " ".join(n.get("text", "") for r in results for n in (r.get("notes") or []))
    a = norm(answer)
    m = re.search(r"(Hai vinto|Hai perso|Pareggio) questa partita, in (\d+) turni", blocks)
    if m:
        won, lost = m.group(1) == "Hai vinto", m.group(1) == "Hai perso"
        # «hai perso / hai vinto» only: «sconfitta» also appears when an answer quotes a rule («sconfitta per vita a zero»)
        # «hai perso 23816 punti vita» answers «quanti punti vita ho perso?»: life lost, not the result
        if won and re.search(r"\bhai perso\b(?! \d)", a) and not re.search(r"\bhai vinto\b", a):
            why.append("says lost on a game won")
        if lost and re.search(r"\bhai vinto\b", a) and not re.search(r"\bhai perso\b", a):
            why.append("says won on a game lost")
        # the length of the game («in 10 turni», «al 10° turno»), not «attiva in 4 turni» of a synergy
        turns = {int(n) for n in re.findall(r"\b(?:partita|vinto|perso|pareggiato|finita|conclusa|terminata)\b[^.]{0,30}?"
                                            r"\bin (\d+) turni\b", a)}
        if turns and int(m.group(2)) not in turns:
            why.append(f"turns: says {sorted(turns)}, the game had {m.group(2)}")
    if re.search(r"vita[^.\n]{0,30}(a|di|:)\s*[-−]\s?\d", answer):   # «vita a -3639», not a card code
        why.append("life below 0")
    return why


def judge(case: dict, answer: str, results: list[dict]) -> tuple[bool, list[str]]:
    why = []
    a = norm(answer)
    if any(r.get("match") for r in results):
        why += game_checks(answer, results)
    if UUID_RE.search(answer):
        why.append("shows an id")
    if "<<<" in answer:
        why.append("copies a block delimiter (the page strips it)")
    if case.get("refusal"):
        if not any(r.get("refusal_kind") == case["refusal"] for r in results[:1]):
            why.append(f"no {case['refusal']} refusal")
    # a number may be written with thousands separators («12.127» for 12127)
    a_plain = re.sub(r"(?<=\d)[.,\s  ](?=\d{3}\b)", "", a)
    for alternatives in case.get("must", []):
        if alternatives and not any(norm(w) in a or norm(w) in a_plain for w in alternatives):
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
    # thousands separators out (31.160, 31,160, 31 160), rule numbers and decimals kept (§11.2, ×1,15)
    plain = re.sub(r"(?<=\d)[.,\s  ](?=\d{3}\b)", "", answer)
    invented = [n for n in re.findall(r"(?<![\d.,])\d{3,}(?![\d])", plain) if n not in blob]
    if invented:
        why.append("invented numbers: " + ", ".join(sorted(set(invented))[:5]))
    if not answer:
        why.append("no answer")
    return not why, why


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", default="qwen3:8b")
    ap.add_argument("--mode", nargs="+", default=["prefetch", "model"], choices=["prefetch", "model"])
    ap.add_argument("--repeat", type=int, default=1)
    ap.add_argument("--backend", default="http://localhost:8080")
    ap.add_argument("--num-ctx", type=int, default=8192)
    ap.add_argument("--think", choices=["on", "off", "default"], default="off",
                    help="thinking models (qwen3): off by default, as a chat would run it")
    ap.add_argument("--transcript")
    ap.add_argument("--insecure", action="store_true",
                    help="accept a self-signed certificate (the local production stack, https://localhost/api)")
    ap.add_argument("--provider", choices=["ollama", "openai"], default="ollama",
                    help="openai: any OpenAI-compatible API at --base-url, key in the environment variable LK_API_KEY")
    ap.add_argument("--base-url", default="", help="e.g. https://generativelanguage.googleapis.com/v1beta/openai")
    ap.add_argument("--pause", type=float, default=None, help="seconds between model calls (default 15 for openai)")
    ap.add_argument("--max-requests", type=int, default=15,
                    help="openai: the most requests sent, rejected ones included (free tiers: 20 a day); then the run stops")
    a = ap.parse_args()
    if a.insecure:
        import ssl
        ssl._create_default_https_context = ssl._create_unverified_context
    if a.provider == "openai":
        import os
        key = os.environ.get("LK_API_KEY")
        if not key or not a.base_url:
            raise SystemExit("--provider openai needs --base-url and the key in LK_API_KEY")
        PROVIDER.update(kind="openai", base=a.base_url, key=key, pause=15.0 if a.pause is None else a.pause,
                        budget=a.max_requests)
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
                answer, results = "", []
                failed = ""
                t0 = time.perf_counter()
                for q in case["chat"]:
                    try:
                        answer, results = ask(a.model, arbitro, token, q, history, state, mode, options, think)
                    except QuotaExhausted as e:
                        print(f"stopped: {e}")
                        save(a.transcript, a.model, game, transcript)
                        return
                    except ModelError as e:
                        failed, answer = str(e), ""
                        break
                    history += [{"role": "user", "content": q}, {"role": "assistant", "content": answer}]
                ok, why = judge(case, answer, results)
                if failed:
                    ok, why = False, [f"model call failed: {failed}"]
                score.setdefault((mode, case["name"]), []).append(ok)
                secs = time.perf_counter() - t0
                print(f"[{mode} {rep + 1}] {'PASS' if ok else 'FAIL'} {case['name']} ({secs:.0f}s) {'; '.join(why)}")
                transcript.append({"mode": mode, "case": case["name"], "chat": case["chat"], "answer": answer,
                                   "ok": ok, "why": why, "tools": [r.get("status") for r in results], "seconds": round(secs),
                                   # what the model was given, to check a failure by hand
                                   "results": results})
                save(a.transcript, a.model, game, transcript)   # after every question: a stopped run keeps its answers
    print("\nsummary")
    for mode in a.mode:
        passed = sum(sum(v) for (m, _), v in score.items() if m == mode)
        total = sum(len(v) for (m, _), v in score.items() if m == mode)
        print(f"  {mode}: {passed}/{total}")


def save(path: str | None, model: str, game: dict, runs: list[dict]) -> None:
    if path:
        Path(path).write_text(json.dumps({"model": model, "game": game, "runs": runs}, ensure_ascii=False, indent=1),
                              encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
