"""Which of the player's games a question means, from a new chat: the opponent («contro Luca», «con luca»), the kind
(«classificata», «sfida», «partita rapida»), a challenge or room code, a pasted series id, the order («penultima»),
the outcome («l'ultima partita che ho vinto», «l'ultima sconfitta»), the faction played («con la Resistenza») and the
game of a series («la seconda partita contro Marta»). Nothing said: the latest game.

A game is one of a series' games (a series is up to three). The candidates are the player's latest series, newest
first, and their games from the last one played. A reference that matches nothing is said as such
(`Selection.missing`), never answered with another game.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field

UUID = re.compile(r"\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b", re.I)
CODE = re.compile(r"\b(ch|rnd)-[a-z0-9]{4}-[a-z0-9]{4}\b", re.I)
KINDS = [
    (re.compile(r"\b(classificat[ae]|ranked)\b", re.I), "RANKED"),
    (re.compile(r"\b(sfid[ae]|stanz[ae])\b", re.I), "CHALLENGE"),
    (re.compile(r"\b(partit[ae] rapid[ae]|matchmaking|casual[ei]?)\b", re.I), "MATCHMAKING"),
]
FACTIONS = [
    (re.compile(r"\b(la |le )?(resistenza|umani|umana)\b", re.I), "RESISTENZA_UMANA"),
    (re.compile(r"\b(le |la )?(potenze|macchine|artificiali|ia)\b", re.I), "POTENZE_ARTIFICIALI"),
]
WON = re.compile(r"\b(che|in cui) (ho|abbiamo) vinto\b|\b(ultima|mia) vittoria\b", re.I)
LOST = re.compile(r"\b(che|in cui) (ho|abbiamo) perso\b|\b(ultima|mia) sconfitta\b", re.I)
DRAWN = re.compile(r"\b(che|in cui) (ho|abbiamo) pareggiato\b|\b(ultimo|mio) pareggio\b", re.I)
ORDER = {"penultim": 1, "terzultim": 2}
ORDER_RE = re.compile(r"\b(penultim|terzultim)[ao]\b", re.I)
GAME_OF = re.compile(r"\b(prima|seconda|terza) (partita|gara)\b|\b(partita|gara) (?:n\.?\s*|numero\s*)?([123])\b", re.I)
ORDINALS = {"prima": 1, "seconda": 2, "terza": 3}
# who: «contro X», «con X», «vs X» (a username: letters, digits, _ . -)
WHO = re.compile(r"\b(?:contro|con|vs\.?|versus)\s+(?:il |lo |la |l')?([A-Za-z0-9_.-]{3,32})", re.I)
NOT_NAMES = {"la", "le", "il", "lo", "gli", "un", "una", "chi", "cosa", "che", "quale", "quali", "questo", "questa",
             "quella", "quello", "mio", "mia", "miei", "mie", "resistenza", "umani", "potenze", "macchine", "ia",
             "artificiali", "umana", "scudo", "sinergia", "mano", "carte", "carta", "mazzo", "deck", "lui", "lei",
             "loro", "te", "me", "noi", "voi"}


@dataclass
class Reference:
    series_id: str | None = None
    code: str | None = None
    kind: str | None = None
    opponent: str | None = None          # as written: resolved against the history
    outcome: str | None = None           # won | lost | draw
    faction: str | None = None
    game: int | None = None
    skip: int = 0                        # 1 = penultima

    @property
    def names_a_series(self) -> bool:
        return bool(self.series_id or self.code or self.kind or self.opponent)

    @property
    def says_anything(self) -> bool:
        return self.names_a_series or bool(self.outcome or self.faction or self.game or self.skip)


def read(question: str) -> Reference:
    q = question
    ref = Reference()
    if m := UUID.search(q):
        ref.series_id = m.group(0).lower()
    if m := CODE.search(q):
        ref.code = m.group(0).lower()
    for pattern, kind in KINDS:
        if pattern.search(q):
            ref.kind = kind
            break
    for m in WHO.finditer(q):
        word = m.group(1)
        if word.lower() not in NOT_NAMES and not CODE.fullmatch(word) and not UUID.fullmatch(word):
            ref.opponent = word
            break
    who_faction = re.search(r"\b(con|giocando|usando) (la |le )?(resistenza|umani|potenze|macchine|ia)\b", q, re.I)
    if who_faction:
        for pattern, faction in FACTIONS:
            if pattern.search(who_faction.group(0)):
                ref.faction = faction
    ref.outcome = "won" if WON.search(q) else "lost" if LOST.search(q) else "draw" if DRAWN.search(q) else None
    if m := ORDER_RE.search(q):
        ref.skip = ORDER[m.group(1).lower()]
    if m := GAME_OF.search(q):
        ref.game = ORDINALS[m.group(1).lower()] if m.group(1) else int(m.group(4))
    return ref


@dataclass
class Selection:
    series: dict | None = None
    game: int | None = None
    missing: list[str] = field(default_factory=list)     # what the question asked that no game of theirs has


def _opponent(s: dict) -> str:
    other = s.get("playerB" if s.get("mySeat") == "A" else "playerA") or {}
    return other.get("username", "")


def _mine(s: dict, g: dict) -> str | None:
    return g.get("factionA") if s.get("mySeat") == "A" else g.get("factionB")


def _outcome(s: dict, g: dict) -> str:
    o = g.get("outcome")
    return "draw" if o == "DRAW" else ("won" if o == f"{s.get('mySeat')}_WIN" else "lost")


def choose(ref: Reference, history: list[dict], linked: tuple[str, int | None] | None = None) -> Selection:
    """The game the reference means among `history` (the player's series, newest first). `linked`: the game of the
    conversation, used when the question names no game of its own."""
    if not ref.names_a_series and linked:
        sid, n = linked
        series = next((s for s in history if str(s.get("id")) == sid), None) or {"id": sid}
        return Selection(series, ref.game or n)
    series = history
    missing: list[str] = []
    if ref.series_id:
        series = [s for s in series if str(s.get("id")).lower() == ref.series_id]
        missing += [] if series else ["la serie indicata"]
    if ref.code:
        series = [s for s in series if (s.get("code") or "").lower() == ref.code]
        missing += [] if series else [f"il codice {ref.code}"]
    if ref.opponent:
        series = [s for s in series if _opponent(s).lower() == ref.opponent.lower()]
        missing += [] if series else [f"una partita contro «{ref.opponent}»"]
    if ref.kind:
        series = [s for s in series if s.get("kind") == ref.kind]
        missing += [] if series else [{"RANKED": "una classificata", "CHALLENGE": "una sfida",
                                       "MATCHMAKING": "una partita rapida"}[ref.kind]]
    if missing:
        return Selection(missing=missing)
    if ref.game:
        # «la seconda partita (contro Marta)»: that game of the most recent matching series that has it
        for s in series:
            if any(g.get("gameNumber") == ref.game for g in s.get("games", [])):
                return Selection(s, ref.game)
        return Selection(missing=[f"una partita {ref.game} in quella serie"])
    if ref.skip and (ref.kind or ref.opponent) and not (ref.outcome or ref.faction):
        # «la penultima classificata», «la penultima contro Luca»: a series back, its last game
        if len(series) <= ref.skip:
            return Selection(missing=["abbastanza serie di quel tipo"])
        s = series[ref.skip]
        return Selection(s, (s.get("games") or [{}])[-1].get("gameNumber"))
    games = [(s, g) for s in series for g in reversed(s.get("games", []))]
    if ref.outcome:
        games = [(s, g) for s, g in games if _outcome(s, g) == ref.outcome]
    if ref.faction:
        games = [(s, g) for s, g in games if _mine(s, g) == ref.faction]
    if len(games) <= ref.skip:
        what = {"won": "vinta", "lost": "persa", "draw": "pareggiata"}.get(ref.outcome or "", "")
        return Selection(missing=[f"una partita {what}".strip() if what else "abbastanza partite"])
    s, g = games[ref.skip]
    return Selection(s, g.get("gameNumber"))
