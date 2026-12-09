"""L'Arbitro's tools on the player's own data: `list_my_matches`, `explain_game`, `my_cards`. Same result as the other
rules tools (`RulesResult`: notes | silence | refusal), so the page's loop and every MCP client serve them alike.

The token is the caller's (`Authorization: Bearer`, a service token from `POST /auth/service-token`); without a valid
one the result is a refusal of kind `login`, and the client offers the login. The rate limit key is the player
(`sub`), so players behind one address do not share a budget.
"""
from __future__ import annotations

import logging
import re
import time

from ..core import guard as core_guard
from ..core.text import fold, stems
from ..rules import voice
from ..rules.index import RulesEngine
from ..rules.tools import MAX_BLOCK_CHARS, RulesResult, RuleView, doc_view
from .auth import Player, Verifier
from .backend import PlayerBackend, PlayerDataError
from . import intent, select
from .intent import PlayerQuestion
from .replay import GameText, Names, series_totals

log = logging.getLogger("lorekeeper")

MAX_MATCHES = 10
MAX_RULES_PER_TURN = 3        # ability entries attached to a turn, besides nothing else (a 7B model reads all of it)
MAX_COLLECTION_LINES = 60
HISTORY = 20                  # series a question from a new chat is matched against («la partita contro Luca»)
UUID_RE = re.compile(r"^[0-9a-fA-F-]{36}$")
# «in tutta la serie», «in totale»: the summary adds the whole series up (every game's replay)
SERIES_TOTAL = re.compile(r"\b(?:(?:tutta|intera) la serie|(?:nella|della|la) serie intera|(?:nella|della) serie|in totale|complessivamente)\b", re.I)
# How a game ended (the log's result.reason) -> the ruleset's rule that says it, attached to the summary so «perché ho
# perso?» is answered with the real rule (without one, qwen2.5:7b invented «7.8 … vince chi ha più vita»). By number:
# a renumbered ruleset loses the attachment (the id is not found), it never attaches another rule.
END_RULES = {"NO_CREATURES": "§11.1", "LIFE_ZERO": "§11.2", "BOTH_LOST": "§11.3", "TURN_50_LIFE": "§11.4",
             "TURN_50_HAND": "§11.4", "TURN_50_DRAW": "§11.4"}


def _metrics(tool: str, t0: float, status: str, kind: str = "") -> None:
    """Metrics only: never the player's id, their cards or their games."""
    log.info("tool=%s status=%s kind=%s ms=%d", tool, status, kind or "-", (time.perf_counter() - t0) * 1000)


class PlayerTools:
    def __init__(self, engine: RulesEngine, verifier: Verifier, backend: PlayerBackend,
                 limiter: core_guard.RateLimiter):
        self.engine, self.verifier, self.backend, self.limiter = engine, verifier, backend, limiter

    # ------------------------------------------------------------------ results
    def _refusal(self, kind: str, text: str) -> RulesResult:
        return RulesResult(status="refusal", refusal=text, instructions=voice.REFUSAL_HOW, refusal_kind=kind,
                           version=self.engine.stamp)

    def _silence(self, text: str) -> RulesResult:
        return RulesResult(status="silence", silence=text, instructions=voice.SILENCE_HOW, version=self.engine.stamp)

    def _notes(self, views: list[RuleView], how: str) -> RulesResult:
        return RulesResult(status="notes", notes=views, version=self.engine.stamp,
                           instructions=" ".join([voice.REMINDER, voice.DATA_NOTICE, how]))

    def _gate(self, token: str | None, client: str) -> Player | RulesResult:
        """The player of a valid token, or the refusal to return (rate limit, no login)."""
        player = self.verifier.verify(token)
        if not self.limiter.allow(f"sub:{player.sub}" if player else client):
            return self._refusal("rate", voice.REFUSAL_RATE)
        if player is None:
            return self._refusal("login", voice.LOGIN_TEXT)
        return player

    def _error(self, e: PlayerDataError) -> RulesResult:
        return self._refusal("login" if e.kind == "login" else "unavailable", voice.PLAYER_ERRORS.get(e.kind, voice.PLAYER_ERRORS["other"]))

    def _asked_abilities(self, query: str) -> list[str]:
        """The keywords, Evolutions and synergies the question names («anche se avevo Scudo attivo», «la mia sinergia
        Spira»), by their names in the pack; at most three."""
        idx = self.engine.index
        if not idx:
            return []
        q = fold(query)
        found = [d.id for d in idx.docs if d.kind in ("parola_chiave", "evoluzione")
                 and re.search(r"\b" + re.escape(fold(d.title)) + r"\b", q)]
        if "sinergi" in q:
            for suit in ("vincolo", "frattura", "spira", "vestigio"):
                if suit in q:
                    found += [d.id for d in idx.docs if d.kind == "sinergia" and d.id.lower().startswith(suit + "_")]
        return list(dict.fromkeys(found))[:3]

    def _asked_hands(self, query: str) -> list[str]:
        """The poker hands the question names («Tris», «doppia coppia»), by their names in the pack."""
        q = fold(query)
        names = dict(self.engine.pack.get("hand_names", {}))
        found = [code for code, name in sorted(names.items(), key=lambda kv: -len(kv[1]))
                 if code != "NONE" and re.search(r"(?<![a-z])" + re.escape(fold(name)) + r"(?![a-z])", q)]
        # «doppia coppia» also contains «coppia»: keep the longest names only
        return [c for c in found if not any(fold(names[c]) in fold(names[o]) and c != o for o in found)][:2]

    def _names(self) -> Names:
        idx = self.engine.index
        cards = {c.id: c.name for c in idx.cards.by_id.values()} if idx else {}
        abilities = ({d.id: d.title for d in idx.docs if d.kind in ("parola_chiave", "evoluzione", "sinergia")}
                     if idx else {})
        return Names(cards=cards, hands=dict(self.engine.pack.get("hand_names", {})), abilities=abilities)

    # ------------------------------------------------------------------ tools
    def list_my_matches(self, token: str | None, client: str = "local", size: int = 5,
                        query: str | None = None) -> RulesResult:
        """The player's latest series. With the player's question: only those it names (opponent, kind, day) and the
        counts already done («quante classificate ho vinto?», «ho mai battuto Luca?»), since a small model counts
        lines badly."""
        t0 = time.perf_counter()
        player = self._gate(token, client)
        if isinstance(player, RulesResult):
            _metrics("list_my_matches", t0, "refusal", player.refusal_kind or "")
            return player
        ref = select.read(query) if query else select.Reference()
        ref.outcome = None                   # a count shows wins and losses: «ho mai battuto Luca?» is answered by it
        want = re.search(r"\bultim[ei] (\d{1,2})\b", query or "")
        shown = max(1, min(int(want.group(1)) if want else (MAX_MATCHES if ref.names_a_series else size or 5),
                           MAX_MATCHES))
        try:
            history = self.backend.matches(player.token, HISTORY if (ref.names_a_series or query) else shown)
        except PlayerDataError as e:
            _metrics("list_my_matches", t0, "refusal", e.kind)
            return self._error(e)
        if not history:
            _metrics("list_my_matches", t0, "silence")
            return self._silence(voice.NO_MATCHES_TEXT)
        series = select.filter_series(ref, history)
        if want:                             # «le mie ultime 3 partite»: the counts are of the series shown
            series = series[:shown]
        what = self._what(ref)
        if not series:
            _metrics("list_my_matches", t0, "silence")
            return self._silence(voice.NO_SUCH_GAME_TEXT.format(what=f"una serie {what}".strip()))
        factions = dict(self.engine.pack.get("faction_names", {}))
        lines = [self._totals(series, ref, what)] + [self._series_line(s, factions) for s in series[:shown]]
        if len(series) > shown:
            lines.append(f"(e altre {len(series) - shown} serie)")
        text = ("<<<PARTITA | le tue serie | fonte: storico delle partite>>>\n" + "\n".join(lines)
                + "\n<<<FINE PARTITA>>>")
        _metrics("list_my_matches", t0, "notes")
        return self._notes([RuleView(title="Le tue serie", kind="partita", source="storico delle partite",
                                     text=text)], voice.MATCHES_HOW)

    @staticmethod
    def _what(ref) -> str:
        kind = {"RANKED": "classificate", "CHALLENGE": "sfide", "MATCHMAKING": "partite rapide"}.get(ref.kind or "", "")
        parts = [kind] if kind else []
        if ref.opponent:
            parts.append(f"contro {ref.opponent}")
        if ref.day:
            parts.append({"today": "di oggi", "yesterday": "di ieri"}[ref.day])
        return " ".join(parts)

    @staticmethod
    def _totals(series: list[dict], ref, what: str) -> str:
        """The counts, done here: series, won, lost, drawn, by kind when the question names none, rating points."""
        def count(items):
            o = [select.series_outcome(s) for s in items]
            games = sum(len(s.get("games") or []) for s in items)
            return (f"{len(items)} serie ({games} partite): {o.count('won')} vinte, {o.count('lost')} perse, "
                    f"{o.count('draw')} pari")
        out = f"In tutto ({what or 'le tue ultime serie'}): {count(series)}."
        if not ref.kind:
            names = {"RANKED": "classificate", "CHALLENGE": "sfide", "MATCHMAKING": "partite rapide"}
            by = [f"{names[k]} {count(group)}" for k in names if (group := [s for s in series if s.get("kind") == k])]
            if len(by) > 1:
                out += " Per tipo: " + "; ".join(by) + "."
        points = [s["ratingChange"] for s in series if isinstance(s.get("ratingChange"), int)]
        if points:
            out += f" Punti di classifica in tutto: {sum(points):+d}."
        credits = sum(s.get("creditsEarned") or 0 for s in series)
        if credits:
            out += f" Crediti guadagnati in tutto: {credits}."
        return out

    @staticmethod
    def _series_line(s: dict, factions: dict[str, str]) -> str:
        me = s.get("mySeat", "A")
        other = s.get("playerB" if me == "A" else "playerA") or {}
        outcome = s.get("outcome")
        result = "pareggio" if outcome == "DRAW" else ("vinta" if outcome == f"{me}_WIN" else "persa")
        # the score, counted here (a model wrote «persa 0-2» next to a game won): a win 1, a draw ½ each
        won = sum(1.0 if g.get("outcome") == f"{me}_WIN" else 0.5 if g.get("outcome") == "DRAW" else 0.0
                  for g in s.get("games", []))
        lost = sum(1.0 for g in s.get("games", []) if g.get("outcome") not in (f"{me}_WIN", "DRAW")) + \
            sum(0.5 for g in s.get("games", []) if g.get("outcome") == "DRAW")
        result += f" {_points(won)}-{_points(lost)}"
        games = ", ".join(f"partita {g.get('gameNumber')}: " + (
            "pareggio" if g.get("outcome") == "DRAW" else ("vinta" if g.get("outcome") == f"{me}_WIN" else "persa"))
            + f" (tu {_faction(factions, g.get('factionA') if me == 'A' else g.get('factionB'))})"
            for g in s.get("games", []))
        kind = {"RANKED": "classificata", "MATCHMAKING": "partita rapida", "CHALLENGE": "sfida"}.get(str(s.get("kind")), "")
        day = select.local_day(s.get("finishedAt"))
        extra = ""
        if isinstance(s.get("ratingChange"), int):
            extra += f"; punti di classifica {s['ratingChange']:+d}"
        if s.get("creditsEarned"):
            extra += f"; crediti guadagnati {s['creditsEarned']}"
        # no series id: the model names a game by its opponent, the client keeps the id in `match`
        return (f"- {kind} contro {other.get('username', '?')}, serie {result}"
                f" ({day.strftime('%d/%m/%Y') if day else '?'}); {games}{extra}.")

    def answer(self, asked: PlayerQuestion, query: str, token: str | None, match: str | None,
               client: str = "local") -> RulesResult | None:
        """A question search_rules read as about the player's own data (intent.read). None: answer it as a rules
        question after all (a turn the game does not have: «Cosa succede al turno 50?» with a game linked)."""
        if asked.kind == "collection":
            return self.my_cards(token, query, client)
        if asked.kind == "list":
            return self.list_my_matches(token, client, query=query)
        linked = None
        linked_turn = None
        if match:
            # `<series_id>`, `<series_id>:<game>` or `<series_id>:<game>:<turn>` (the last result was a turn)
            sid, _, rest = match.strip().partition(":")
            n, _, t = rest.partition(":")
            if sid:
                linked = (sid, int(n) if n.isdigit() else None)
                linked_turn = int(t) if t.isdigit() else None
        ref = select.read(query)
        cards = []
        if asked.turn is None and self.engine.index:
            # a typo in the card's name is corrected as in the rules search («chi ha distrutto Inqusitore?»)
            cards = [c.id for c in self.engine.index.cards.named_in(self.engine.index.correct(query))]
        player = self._gate(token, client)
        if isinstance(player, RulesResult):
            return player
        try:
            history = self.backend.matches(player.token, HISTORY)
        except PlayerDataError as e:
            return self._error(e)
        if not history:
            return self._silence(voice.NO_MATCHES_TEXT)
        if not ref.opponent:
            # an opponent named without «contro»: «no, dico pc_b78799883 partita 2» (the agent's correction was ignored)
            ref.opponent = select.opponent_named(query, history)
        if not ref.says_anything and linked:
            turn = asked.turn
            same_game = not asked.game or asked.game == linked[1]
            if (turn is None and not cards and not asked.last_turn and linked_turn is not None and same_game
                    and intent.keeps_turn(query)):
                turn = linked_turn
            return self.explain_game(token, linked[0], asked.game or linked[1], turn, client, cards=cards,
                                     last_turn=asked.last_turn,
                                     fallback=True, abilities=self._asked_abilities(query), ranks=_asked_ranks(query),
                                 query=query)
        chosen = select.choose(ref, history, linked)
        if chosen.missing:
            if not intent.PERSONAL.search(query) and not ref.series_id and not ref.code:
                return None                    # «Chi vince una partita contro SEKTAC?»: a rules question after all
            return self._refusal("unavailable", voice.NO_SUCH_GAME_TEXT.format(what=", ".join(chosen.missing)))
        series = chosen.series or {}
        return self.explain_game(token, str(series.get("id")), chosen.game, asked.turn, client, cards=cards,
                                 last_turn=asked.last_turn, fallback=True, series=series if series.get("games") else None,
                                 abilities=self._asked_abilities(query), ranks=_asked_ranks(query),
                                 query=query)

    def explain(self, token: str | None, series_id: str | None = None, game: int | None = None,
                turn: int | None = None, client: str = "local") -> RulesResult:
        """explain_game as the tool: always a result (a turn the game does not have is a silence)."""
        r = self.explain_game(token, series_id, game, turn, client)
        return r if r is not None else self._silence(voice.NO_TURN_TEXT)

    def explain_game(self, token: str | None, series_id: str | None = None, game: int | None = None,
                     turn: int | None = None, client: str = "local", cards: list[str] | None = None,
                     fallback: bool = False, series: dict | None = None,
                     abilities: list[str] | None = None, ranks: list[int] | None = None,
                     query: str | None = None, last_turn: bool = False) -> RulesResult | None:
        """A game of the player's: the summary (one line per turn), or one turn in full with the rules it follows.
        No series_id: the latest series. No game: the last game of the series. `cards`: no turn asked, but the
        question names these cards: the turn where the first of them was destroyed (else attacked). `fallback`: a
        turn the game does not have gives None instead of a silence."""
        t0 = time.perf_counter()
        player = self._gate(token, client)
        if isinstance(player, RulesResult):
            _metrics("explain_game", t0, "refusal", player.refusal_kind or "")
            return player
        if series_id and not UUID_RE.match(series_id.strip()):
            _metrics("explain_game", t0, "refusal", "not_found")
            return self._refusal("unavailable", voice.PLAYER_ERRORS["not_found"])
        try:
            if series is not None:
                pass
            elif series_id:
                series = self.backend.series(player.token, series_id.strip())
            else:
                latest = self.backend.matches(player.token, 1)
                if not latest:
                    _metrics("explain_game", t0, "silence")
                    return self._silence(voice.NO_MATCHES_TEXT)
                series = latest[0]
            games = series.get("games", [])
            number = int(game) if game else (games[-1]["gameNumber"] if games else 1)
            replay = self.backend.replay(player.token, player.sub, str(series["id"]), number)
        except PlayerDataError as e:
            _metrics("explain_game", t0, "refusal", e.kind)
            return self._error(e)
        log_ = replay.get("log", {})
        # The pack holds one ruleset: a game played on another one is refused, not explained with rules it did not
        # have (decided by the user, 2026-12-09). The version, not the rule pack hash: a balance pass keeps it
        played, current = (log_.get("header") or {}).get("ruleset_version"), self.engine.pack.get("ruleset_version")
        if played and current and played != current:
            _metrics("explain_game", t0, "refusal", "older_rules")
            return self._refusal("unavailable", voice.PLAYER_ERRORS["older_rules"].format(played=played, current=current))
        text = GameText(log_, series.get("mySeat", "A"), self._names())
        context = self._series_line(series, dict(self.engine.pack.get("faction_names", {})))[2:]
        head = f"partita {number} della serie contro {_opponent(series)}"
        ref = f"{series['id']}:{number}"
        if turn is None and cards:
            turn = _turn_of(log_, cards)
        if turn is None and last_turn and log_.get("turns"):
            turn = log_["turns"][-1].get("turn")
        if turn is not None and fallback and not any(t.get("turn") == int(turn) for t in log_.get("turns", [])):
            # a personal question about a turn the game does not have («il mio asso al turno 10 della partita 1», six
            # turns): say how long it lasted. Otherwise it is a rule («cosa succede al turno 50?»): the rules answer.
            if query and (intent.PERSONAL.search(query) or intent.PAST_FIRST.search(query) or intent.OWN.search(query)):
                _metrics("explain_game", t0, "silence")
                return self._silence(voice.TURN_MISSING_TEXT.format(game=number, turns=len(log_.get("turns", [])),
                                                                    turn=turn))
            _metrics("explain_game", t0, "fallback")
            return None
        if turn is None:
            r = text.summary(voice.END_REASONS, abilities, ranks, self._asked_hands(query or ""))
            whole = ""
            if query and SERIES_TOTAL.search(query) and len(games) > 1:
                whole = self._series_totals(player, series, number, log_)
            view = RuleView(title=f"Riepilogo della partita {number}", kind="partita", source="replay verificato",
                            text=f"<<<PARTITA | {head} | fonte: replay verificato>>>\nSerie: {context}\n{whole}"
                                 f"Questa è la partita {number}.\n{r.text}\n<<<FINE PARTITA>>>")
            views = [view]
            end = END_RULES.get(replay.get("log", {}).get("result", {}).get("reason", ""))
            idx = self.engine.index
            for doc_id in ([end] if end else []) + r.abilities[:MAX_RULES_PER_TURN]:
                if idx and (i := idx.by_id.get(doc_id)) is not None:
                    views.append(doc_view(idx.docs[i]))
            out = self._notes(views, voice.GAME_HOW + " " + voice.SUMMARY_HOW)
            out.subject = head
            out.match = ref
            out.more = [f"turno {t.get('turn')}" for t in replay.get("log", {}).get("turns", [])]
            _metrics("explain_game", t0, "notes")
            return out
        r = text.turn(int(turn), abilities, ranks)
        if r is None:
            _metrics("explain_game", t0, "silence")
            return self._silence(voice.NO_TURN_TEXT)
        body = r.text if len(r.text) <= MAX_BLOCK_CHARS * 2 else r.text[:MAX_BLOCK_CHARS * 2].rsplit("\n", 1)[0] + "\n[…]"
        views = [RuleView(title=f"Turno {turn} della partita {number}", kind="partita", source="replay verificato",
                          text=f"<<<PARTITA | {head}, turno {turn} | fonte: replay verificato>>>\nSerie: {context}\n"
                               f"Partita {number}. {body}\n"
                               f"<<<FINE PARTITA>>>",
                          threads=[f"§{s}" for s in r.sections])]
        idx = self.engine.index
        if idx:
            for ability in r.abilities[:MAX_RULES_PER_TURN]:
                i = idx.by_id.get(ability)
                if i is not None:
                    views.append(doc_view(idx.docs[i]))
        out = self._notes(views, voice.GAME_HOW + " " + voice.TURN_HOW)
        out.subject = f"{head}, turno {turn}"
        out.match = f"{ref}:{turn}"      # a follow-up that points back («in quel turno») stays on this turn
        _metrics("explain_game", t0, "notes")
        return out

    def _series_totals(self, player: Player, series: dict, number: int, log_: dict) -> str:
        """The whole series added up (one line before the game's summary), from the replay of every game: up to two more
        backend calls, each cached. A game that cannot be replayed is left out, and the line says which ones it adds."""
        logs = {number: log_}
        for g in series.get("games", []):
            n = g.get("gameNumber")
            if isinstance(n, int) and n not in logs:
                try:
                    logs[n] = self.backend.replay(player.token, player.sub, str(series["id"]), n).get("log", {})
                except PlayerDataError:
                    continue
        return series_totals(logs, series.get("mySeat", "A")) + "\n"

    def my_cards(self, token: str | None, query: str | None = None, client: str = "local") -> RulesResult:
        """The player's cards, one line per card with the copies owned; `query` keeps the cards with a keyword,
        Evolution, suit, subfaction or name it names."""
        t0 = time.perf_counter()
        if query:
            v = core_guard.check(query, limit=400)
            if v:
                _metrics("my_cards", t0, "refusal", v.kind)
                return self._refusal(v.kind, voice.REFUSAL_GUARD)
        player = self._gate(token, client)
        if isinstance(player, RulesResult):
            _metrics("my_cards", t0, "refusal", player.refusal_kind or "")
            return player
        try:
            owned = self.backend.collection(player.token).get("cards", [])
        except PlayerDataError as e:
            _metrics("my_cards", t0, "refusal", e.kind)
            return self._error(e)
        counts: dict[str, int] = {}
        for c in owned:
            counts[c.get("cardCode", "")] = counts.get(c.get("cardCode", ""), 0) + 1
        idx = self.engine.index
        cards = [(idx.cards.by_id[code], n) for code, n in counts.items() if idx and code in idx.cards.by_id]
        if query:
            cards = self._filter(cards, query)
        if not cards:
            _metrics("my_cards", t0, "silence")
            return self._silence(voice.NO_CARDS_TEXT)
        cards.sort(key=lambda cn: cn[0].name)
        lines = []
        titles = self._names().abilities
        for card, n in cards[:MAX_COLLECTION_LINES]:
            sheet = card.sheet.split("\n")
            kind = next((s for s in sheet if s.startswith("Tipo:")), "")
            rank = next((s for s in sheet if s.startswith("Rango:")), "")
            abilities = ", ".join(titles.get(a, a) for a in card.abilities) or "nessuna abilità"
            lines.append(f"- {card.name} ×{n}: {kind}; {rank}; abilità: {abilities}.")
        if len(cards) > MAX_COLLECTION_LINES:
            lines.append(f"(e altre {len(cards) - MAX_COLLECTION_LINES} carte)")
        text = (f"<<<COLLEZIONE | le tue carte ({len(cards)} diverse) | fonte: la tua collezione>>>\n"
                + "\n".join(lines) + "\n<<<FINE COLLEZIONE>>>")
        _metrics("my_cards", t0, "notes")
        return self._notes([RuleView(title="Le tue carte", kind="collezione", source="la tua collezione", text=text)],
                           voice.CARDS_HOW)

    def _filter(self, cards: list, query: str) -> list:
        """Cards with an ability the question names (by its title), else cards whose sheet has every content word
        of the question that some card has (a suit, a subfaction, a name)."""
        q = fold(query)
        titles = self._names().abilities
        wanted = {aid for aid, title in titles.items() if re.search(rf"\b{re.escape(fold(title))}\b", q)}
        if wanted:
            return [(c, n) for c, n in cards if wanted & set(c.abilities)]
        words = set(stems(query))
        sheets = {c.id: set(stems(c.sheet)) for c, _ in cards}
        known = [w for w in words if any(w in s for s in sheets.values())]
        if not known:
            return cards
        return [(c, n) for c, n in cards if all(w in sheets[c.id] for w in known)]


def _turn_of(log: dict, cards: list[str]) -> int | None:
    """The first turn where one of the cards was destroyed, else the first where it attacked or was attacked."""
    wanted = set(cards)

    def events(turn):
        return [e for k in ("opening", "cycle_1", "cycle_2", "refill", "end_of_turn") for e in (turn.get(k) or [])]
    for test in (lambda e: e.get("type") == "creature_destroyed" and (e.get("creature") or {}).get("card_id") in wanted,
                 lambda e: e.get("type") == "attack_resolved" and wanted & {(e.get("attacker") or {}).get("card_id"),
                                                                           (e.get("target") or {}).get("card_id")}):
        for turn in log.get("turns", []):
            if any(test(e) for e in events(turn)):
                return turn.get("turn")
    return None


def _opponent(series: dict) -> str:
    other = series.get("playerB" if series.get("mySeat") == "A" else "playerA") or {}
    return other.get("username", "?")


def _faction(names: dict[str, str], code: str | None) -> str:
    return names.get(code, code) if code else "?"


def _points(x: float) -> str:
    """A series score as people write it: 2, 1½ (a draw is half a point each)."""
    if x == int(x):
        return str(int(x))
    return f"{int(x)}½" if int(x) else "½"


# «il mio asso», «la regina», «i fanti», «il re»: the ranks of the player's creatures the question asks about
_RANKS = {"asso": 1, "assi": 1, "fante": 11, "fanti": 11, "regina": 12, "regine": 12, "re": 13}
_RANK_RE = re.compile(r"\b(?:mio|mia|miei|mie|il|la|l'|i|le|un|una)\s*(asso|assi|fante|fanti|regina|regine|re)\b|"
                      r"\b(asso|assi|regina|regine|fante|fanti)\b", re.I)


def _asked_ranks(query: str) -> list[int]:
    found = [_RANKS[(m.group(1) or m.group(2)).lower()] for m in _RANK_RE.finditer(query)]
    return list(dict.fromkeys(found))
