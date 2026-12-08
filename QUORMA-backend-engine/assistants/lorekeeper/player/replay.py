"""A replayed game (the engine's match log, verified by the backend) written out for the model: a summary of the game
with one line per turn, or one turn in full. Every number is read from the log; nothing is computed here, so the
model explains what happened and never works a result out. Card names and hand names come from the rules pack.

The log speaks of seats A and B (A started the series); the text speaks of «tu» and «l'avversario».
"""
from __future__ import annotations

from dataclasses import dataclass, field

# the sections a turn follows: evaluation, declaration, combat, refill (ruleset numbering, found by number in the pack)
SECTION_EVALUATION, SECTION_COMBAT, SECTION_REFILL = "7", "9", "10"
EVENT_LISTS = ("opening", "cycle_1", "cycle_2", "refill", "end_of_turn")
WRITTEN = "effetto scritto sulla carta"
RANK_NAMES = {1: "Asso", 11: "Fante (J)", 12: "Regina (Q)", 13: "Re (K)"}


@dataclass
class Names:
    """What the text needs from the rules pack: card names by id, hand names by log code, ability titles by id."""
    cards: dict[str, str]
    hands: dict[str, str]
    abilities: dict[str, str]

    def card(self, card_id: str | None) -> str:
        """The name in «», so a name with a comma («Lemma, Voce di Confronto») reads as one; a name that carries its own
        «» (SEK-88 «Inquisitore») gets no second pair."""
        if not card_id:
            return "?"
        name = self.cards.get(card_id, card_id)
        return name if "«" in name else f"«{name}»"

    def hand(self, code: str | None) -> str:
        if not code:
            return "nessuna mano"
        return self.hands.get(code, code.replace("_", " ").lower())

    def ability(self, ability_id: str | None) -> str:
        """A keyword, Evolution or synergy by its name; a card's own written effect (ids such as INLINE_1, with no
        name in the pack) as what it is."""
        if not ability_id:
            return ""
        return self.abilities.get(ability_id, WRITTEN)


@dataclass
class Rendered:
    text: str
    abilities: list[str] = field(default_factory=list)      # ability ids met, in order: their rules come along
    sections: list[str] = field(default_factory=list)       # ruleset sections the text follows


def life(v) -> str:
    """A player's life as the site shows it: the log keeps the damage beyond zero (−3639), the result screen says 0."""
    return str(max(0, v)) if isinstance(v, int) else "?"


def factor(permille: int | None) -> str:
    """1150 -> «×1,15»: the log's per-mille as the ruleset writes a multiplier."""
    if permille is None:
        return "?"
    whole, rest = divmod(int(permille), 1000)
    return f"×{whole}" + (("," + f"{rest:03d}".rstrip("0")) if rest else "")


def series_totals(logs: dict[int, dict], my_seat: str) -> str:
    """«Quanti punti vita ho perso in tutta la serie?»: the per-game totals of the logs added up, for both sides. Life
    lost in a game is the starting life minus the final life, as the site shows life (never below 0)."""
    other = "B" if my_seat == "A" else "A"
    sums = {s: {"damage_dealt": 0, "spill_damage": 0, "kills": 0, "creatures_lost": 0, "life": 0} for s in (my_seat, other)}
    for log in logs.values():
        players = log.get("totals", {}).get("players", {})
        start = log.get("header", {}).get("starting_life")
        lives = log.get("result", {}).get("life", {})
        for side in sums:
            for k in ("damage_dealt", "spill_damage", "kills", "creatures_lost"):
                v = (players.get(side) or {}).get(k)
                sums[side][k] += v if isinstance(v, int) else 0
            end = lives.get(side)
            if isinstance(start, int) and isinstance(end, int):
                sums[side]["life"] += max(0, start) - max(0, end)

    def line(s: str, who: str) -> str:
        v = sums[s]
        return (f"{who}: vita persa {v['life']}, danno inflitto {v['damage_dealt']}, di cui spill {v['spill_damage']}, "
                f"creature avversarie distrutte {v['kills']}, creature proprie perse {v['creatures_lost']}")
    games = ", ".join(str(n) for n in sorted(logs))
    return (f"Totali della serie (partite {games}, sommate): " + line(my_seat, "tu") + "; "
            + line(other, "l'avversario") + ".")


class GameText:
    def __init__(self, log: dict, my_seat: str, names: Names):
        self.log, self.me, self.names = log, my_seat, names
        self.other = "B" if my_seat == "A" else "A"

    def who(self, side: str | None) -> str:
        return "tu" if side == self.me else "l'avversario"

    def whose(self, side: str | None) -> str:
        return "tua" if side == self.me else "dell'avversario"

    def ref(self, r: dict | None) -> str:
        """A creature in a lane: «Name» (tua, corsia 2)."""
        if not r:
            return "?"
        lane = f", corsia {r['lane']}" if r.get("lane") else ""
        return f"{self.names.card(r.get('card_id'))} ({self.whose(r.get('side'))}{lane})"

    # ------------------------------------------------------------------ summary
    def outcome_line(self, reasons: dict[str, str]) -> str:
        res = self.log.get("result", {})
        outcome = res.get("outcome")
        if outcome == "DRAW":
            head = "Pareggio"
        else:
            head = "Hai vinto" if outcome == f"{self.me}_WIN" else "Hai perso"
        lives = res.get("life", {})

        def life_(side):
            return life(lives.get(side))
        reason = reasons.get(res.get("reason", ""), res.get("reason", ""))
        return (f"{head} questa partita, in {res.get('turns_played', '?')} turni ({reason}). Vita finale: tu "
                f"{life_(self.me)}, l'avversario {life_(self.other)}.")

    def totals_lines(self) -> list[str]:
        t = self.log.get("totals", {})
        p = t.get("players", {})
        out = []
        for side in (self.me, self.other):
            v = p.get(side)
            if v:
                whose, other = ("tu", "dell'avversario") if side == self.me else ("l'avversario", "tue")
                out.append(f"Totali, {whose}: danno inflitto {v.get('damage_dealt')}, di cui spill (danno da "
                           f"traboccamento alla vita) {v.get('spill_damage')}; creature {other} distrutte "
                           f"{v.get('kills')}; creature proprie perse {v.get('creatures_lost')}.")
        if p.get(self.me) and p.get(self.other):
            out.append(f"Creature distrutte in tutta la partita: tu {p[self.me].get('kills')}, l'avversario "
                       f"{p[self.other].get('kills')}.")
        cards = [c for c in t.get("cards", []) if c.get("damage_dealt")]
        for side in (self.me, self.other):
            best = sorted((c for c in cards if c.get("side") == side), key=lambda c: -c["damage_dealt"])[:3]
            if best:
                out.append(f"Carte che hanno inflitto più danno, {'tue' if side == self.me else 'dell avversario'}: "
                           .replace("dell avversario", "dell'avversario")
                           + "; ".join(f"{self.names.card(c.get('card_id'))} {c['damage_dealt']} (spill "
                                       f"{c.get('spill_damage', 0)}, creature distrutte {c.get('kills', 0)})"
                                       for c in best) + ".")
        syn = [s for s in t.get("synergies", []) if s.get("turns_active")]
        for s in syn:
            out.append(f"Sinergia {s['synergy_id'].replace('_', ' ').title()} ({self.who(s.get('side'))}): attiva in "
                       f"{s['turns_active']} turni, decisiva in {s.get('decisive_turns', 0)}.")
        return out

    def turn_line(self, turn: dict) -> str:
        """One line: hands, creatures destroyed, life at the end."""
        ev = turn.get("evaluation", {})
        hands = f"mani: tu {self.names.hand(ev.get(self.me, {}).get('hand_type'))}, l'avversario " \
                f"{self.names.hand(ev.get(self.other, {}).get('hand_type'))}"
        dead = [self.ref(e.get("creature")) for e in self._events(turn) if e.get("type") == "creature_destroyed"]
        board = turn.get("board", {})
        life_end = f"vita a fine turno: tu {life(board.get(self.me, {}).get('life'))}, l'avversario " \
                   f"{life(board.get(self.other, {}).get('life'))}"
        parts = [hands]
        if dead:
            parts.append("distrutte: " + ", ".join(dead))
        parts.append(life_end)
        return f"Turno {turn.get('turn')}: " + "; ".join(parts) + "."

    def summary(self, reasons: dict[str, str], asked: list[str] | None = None,
                ranks: list[int] | None = None, hands: list[str] | None = None) -> Rendered:
        lines = [self.outcome_line(reasons), *self.totals_lines(), *self.ability_lines(list(asked or [])),
                 *self.rank_lines(list(ranks or [])), *self.hand_lines(list(hands or [])), "", "Turno per turno:"]
        turns = self.log.get("turns", [])
        lines += [self.turn_line(t) for t in turns]
        if turns:
            # «con che mano ho vinto all'ultimo turno? che creature c'erano?»: the last turn's board, both sides
            last = turns[-1]
            boards = [b for b in (self.board_line(last, self.me), self.board_line(last, self.other)) if b]
            if boards:
                lines += ["", f"Ultimo turno ({last.get('turn')}):", *boards]
        return Rendered("\n".join(lines), list(asked or []))

    # ------------------------------------------------------------------ one turn
    @staticmethod
    def _events(turn: dict) -> list[dict]:
        return [e for k in EVENT_LISTS for e in (turn.get(k) or []) if isinstance(e, dict)]

    def turn(self, number: int, asked: list[str] | None = None, ranks: list[int] | None = None) -> Rendered | None:
        turn = next((t for t in self.log.get("turns", []) if t.get("turn") == number), None)
        if turn is None:
            return None
        abilities: list[str] = list(asked or [])      # the abilities the player named come first, with their rule

        def met(ability_id: str | None) -> str:
            if ability_id and ability_id not in abilities:
                abilities.append(ability_id)
            return self.names.ability(ability_id)

        lines = [f"Turno {number}.", self.in_short(turn), *self.ability_lines(list(asked or []), turn),
                 *self.rank_lines(list(ranks or []))]
        ev = turn.get("evaluation", {})
        for side in (self.me, self.other):
            e = ev.get(side, {})
            lanes = ", ".join(str(x) for x in e.get("attacker_lanes", [])) or "nessuna"
            lines.append(f"Valutazione, {self.who(side)}: {self.names.hand(e.get('hand_type'))}, moltiplicatore dello "
                         f"spill {factor(e.get('multiplier_permille'))}; attaccano le corsie {lanes}.")
            if board := self.board_line(turn, side):
                lines.append(board)
        for d in turn.get("declarations", []):
            lines.append(f"Dichiarazione (ciclo {d.get('cycle')}): {self.ref(d.get('attacker'))} attacca "
                         f"{self.ref(d.get('target'))}.")
        for key in EVENT_LISTS:
            for e in turn.get(key) or []:
                line = self.event(e, met)
                if line:
                    lines.append(line)
        board = turn.get("board", {})
        lines.append(f"Fine turno: vita tu {life(board.get(self.me, {}).get('life'))}, l'avversario "
                     f"{life(board.get(self.other, {}).get('life'))}.")
        sections = [SECTION_EVALUATION, SECTION_COMBAT] + ([SECTION_REFILL] if turn.get("refill") else [])
        return Rendered("\n".join(lines), abilities, sections)

    def card_rank(self, side: str, card_id: str | None) -> str:
        """«Name» (rango 7 di Spira): rank and suit from the deck in the log's header, the cards the hand is made of."""
        d = next((c for c in self.log.get("header", {}).get("players", {}).get(side, {}).get("deck", [])
                  if c.get("id") == card_id), {})
        rank, suit = d.get("rank"), d.get("suit")
        if rank is None:
            return self.names.card(card_id)
        rank_ = RANK_NAMES.get(rank, str(rank))
        return f"{self.names.card(card_id)} (rango {rank_}" + (f" di {str(suit).title()}" if suit else "") + ")"

    def board_before(self, turn: dict) -> dict:
        """The board the turn's Valutazione read: the previous turn's end (after its refill), or the setup's."""
        turns = self.log.get("turns", [])
        i = next((n for n, t in enumerate(turns) if t is turn), None)
        if i:
            return turns[i - 1].get("board", {}) or {}
        return self.log.get("setup", {}).get("board", {}) or {}

    def board_line(self, turn: dict, side: str) -> str:
        """«che carte avevo per fare la Scala?»: the creatures in play at the Valutazione, lane by lane, with rank and
        suit, and which of them attack. The model had listed only the creatures named in attacks, the opponent's
        among them (a player's chat, 2026-12-07). Empty when the log has no lanes."""
        lanes = (self.board_before(turn).get(side) or {}).get("lanes") or []
        e = turn.get("evaluation", {}).get(side, {})
        attackers = set(e.get("attacker_lanes", []))
        items = []
        for n, c in enumerate(lanes, start=1):
            if not c or not c.get("card_id") or c.get("destroyed"):
                items.append(f"corsia {n} vuota")
                continue
            items.append(f"corsia {n} {self.card_rank(side, c['card_id'])}" + (", attacca" if n in attackers else ""))
        whose = "Le tue creature" if side == self.me else "Le creature dell'avversario"
        count = sum(1 for c in lanes if c and c.get("card_id") and not c.get("destroyed"))
        if not lanes:
            return ""
        return (f"{whose} in campo alla Valutazione ({count}, mano {self.names.hand(e.get('hand_type'))}): "
                + "; ".join(items) + ".")

    def in_short(self, turn: dict) -> str:
        """The turn in one line, first: what was destroyed, by whom, with what damage and spill, and the life at the
        end. A small model asked «cosa è successo al turno 3?» answered with generalities when the facts were spread
        over the detailed lines (qwen3:8b and qwen2.5:7b, 2026-12-06); everything here is read from the log."""
        # Split by whose creature died, and the attacks by who made them: on a long turn qwen3 credited the opponent's
        # attacks to the player although every creature said whose it was (2026-12-07).
        kills: dict[str, list[str]] = {self.me: [], self.other: []}
        killed = set()
        for e in self._events(turn):
            if e.get("type") == "attack_resolved" and e.get("killed"):
                target = e.get("target") or {}
                killed.add((target.get("side"), target.get("lane"), target.get("card_id")))
                spill = f", spill alla vita {e['spill']}" if e.get("spill") else ""
                kills.setdefault(str(target.get("side")), []).append(
                    f"{self.ref(target)} distrutta da {self.ref(e.get('attacker'))} con {e.get('damage')} di danno{spill}")
        for e in self._events(turn):
            c = e.get("creature") or {}
            if e.get("type") == "creature_destroyed" and (c.get("side"), c.get("lane"), c.get("card_id")) not in killed:
                kills.setdefault(str(c.get("side")), []).append(f"{self.ref(c)} distrutta da un effetto")
        # whose creatures, counted: «perché ho perso creature al turno 2?» when the player lost none (qwen3 agreed)
        dead = [(e.get("creature") or {}).get("side") for e in self._events(turn) if e.get("type") == "creature_destroyed"]

        def died(side: str, label: str) -> str:
            items = kills.get(side) or []
            return f"{label} ({dead.count(side)}): " + ("; ".join(items) if items else "nessuna") + "."
        board = turn.get("board", {})
        end = (f"Vita a fine turno: tu {life(board.get(self.me, {}).get('life'))}, l'avversario "
               f"{life(board.get(self.other, {}).get('life'))}.")
        # the turn's total, done here: a model asked «E al turno 4?» added the attacks up itself and got it wrong
        lost = (f" Vita persa in questo turno: tu {self._life_lost(turn, self.me)}, l'avversario "
                f"{self._life_lost(turn, self.other)}.")
        attacks: dict[str, list[str]] = {self.me: [], self.other: []}
        for e in self._events(turn):
            if e.get("type") == "attack_resolved":
                a, t = e.get("attacker") or {}, e.get("target") or {}
                spill = f", spill {e['spill']}" if e.get("spill") else ""
                attacks.setdefault(str(a.get("side")), []).append(
                    f"{self.ref(a)} su {self.ref(t)}, danno {e.get('damage')}{spill}"
                    + (", distrutta" if e.get("killed") else ""))

        def made(side: str, label: str) -> str:
            items = attacks.get(side) or []
            return f"{label} ({len(items)}): " + ("; ".join(items) if items else "nessuno") + "."
        # the side that lost creatures first: opening with «Le tue creature distrutte (0): nessuna.», qwen3 answered
        # «turno 2??» with no kill at all (2/2, 2026-12-07); the empty side's count stays, after it
        sides = [(self.me, "Le tue creature distrutte"), (self.other, "Creature dell'avversario distrutte")]
        sides.sort(key=lambda s: not kills.get(s[0]))
        return ("In breve: " + " ".join(died(side, label) for side, label in sides) + f" {end}" + lost
                + "\n" + made(self.me, "I tuoi attacchi") + " " + made(self.other, "Attacchi dell'avversario"))

    def _life_lost(self, turn: dict, side: str) -> str:
        """Life at the start of the turn (the previous turn's end, or the starting life) minus life at its end, as the
        site shows life (never below 0)."""
        turns = self.log.get("turns", [])
        i = next((n for n, t in enumerate(turns) if t is turn), None)
        if i:
            before = (turns[i - 1].get("board", {}).get(side, {}) or {}).get("life")
        else:
            before = self.log.get("header", {}).get("starting_life")
        after = (turn.get("board", {}).get(side, {}) or {}).get("life")
        if not isinstance(before, int) or not isinstance(after, int):
            return "?"
        return str(max(0, before) - max(0, after))

    def hand_lines(self, hands: list[str]) -> list[str]:
        """«chi aveva Tris?»: in which turns each side had that hand, from the evaluations of the log (the model had
        answered who won instead)."""
        out = []
        for code in hands:
            name = self.names.hand(code)
            turns = {side: [t.get("turn") for t in self.log.get("turns", [])
                            if (t.get("evaluation", {}).get(side) or {}).get("hand_type") == code]
                     for side in (self.me, self.other)}
            def said(ns):
                return f"ai turni {', '.join(str(n) for n in ns)}" if ns else "mai"
            out.append(f"{name} nella partita: tu {said(turns[self.me])}; l'avversario {said(turns[self.other])}.")
            # «quali erano le 5 carte della mia Scala?»: the player's creatures in play, the last three turns with it
            for t in [t for t in self.log.get("turns", []) if t.get("turn") in turns[self.me]][-3:]:
                if board := self.board_line(t, self.me):
                    out.append(f"Turno {t.get('turn')}, {name}: {board}")
        return out

    def rank_lines(self, ranks: list[int]) -> list[str]:
        """«il mio asso non ha fatto niente»: the player's creatures of that rank in this game, from the log: drawn on
        which turn, destroyed on which turn, damage dealt and creatures destroyed. A model had answered «l'asso era
        presente ma è stato distrutto» with nothing to say so (agent test, 2026-12-07)."""
        names = {1: ("Asso", "Assi"), 11: ("Fante", "Fanti"), 12: ("Regina", "Regine"), 13: ("Re", "Re")}
        deck = self.log.get("header", {}).get("players", {}).get(self.me, {}).get("deck", [])
        totals = {c.get("card_id"): c for c in self.log.get("totals", {}).get("cards", []) if c.get("side") == self.me}
        drawn: dict[str, str] = {}
        for e in self.log.get("setup", {}).get("events", []):
            if e.get("type") == "card_drawn" and e.get("side") == self.me:
                drawn.setdefault(str(e.get("card_id")), "all'inizio")
        destroyed: dict[str, int] = {}
        for t in self.log.get("turns", []):
            for e in self._events(t):
                if e.get("type") == "card_drawn" and e.get("side") == self.me:
                    drawn.setdefault(str(e.get("card_id")), f"al turno {t.get('turn')}")
                c = e.get("creature") or {}
                if e.get("type") == "creature_destroyed" and c.get("side") == self.me:
                    destroyed.setdefault(str(c.get("card_id")), t.get("turn"))
        out = []
        for rank in ranks:
            one, many = names.get(rank, (str(rank), str(rank)))
            cards = [d for d in deck if d.get("kind") == "CREATURE" and d.get("rank") == rank]
            if not cards:
                out.append(f"I tuoi {many} in questa partita: nessuno nel mazzo.")
                continue
            parts = []
            for d in cards:
                cid = d.get("id")
                if cid not in drawn:
                    parts.append(f"{self.names.card(cid)}: nel mazzo, mai pescato")
                    continue
                tot = totals.get(cid, {})
                end = f"distrutto al turno {destroyed[cid]}" if cid in destroyed else "non distrutto"
                parts.append(f"{self.names.card(cid)}: pescato {drawn[cid]}, {end}, danno inflitto "
                             f"{tot.get('damage_dealt', 0)}, creature distrutte {tot.get('kills', 0)}")
            out.append(f"I tuoi {many} in questa partita: " + "; ".join(parts) + ".")
        return out

    def ability_lines(self, asked: list[str], turn: dict | None = None) -> list[str]:
        """For each ability the player named («anche se avevo Scudo attivo»): where it counted in the turn (or in which
        turns of the game), or that it did not appear. Read from the log, so the model reports instead of guessing a
        cause (qwen3 answered «forse non era attivato correttamente»)."""
        out = []
        for aid in asked:
            name = self.names.ability(aid)
            if turn is not None:
                # by side: the player's claim («avevo Scudo») is about their own creatures, and a mixed line let the
                # model accept it when Scudo had counted only for the opponent (qwen3, 2026-12-06)
                uses: dict[str, list[str]] = {self.me: [], self.other: []}
                for e in self._events(turn):
                    if e.get("type") == "attack_resolved":
                        for m in e.get("modifiers", []):
                            if m.get("ability_id") == aid:
                                src = m.get("source") or {}
                                uses.setdefault(str(src.get("side")), []).append(
                                    f"{self.names.card(src.get('card_id'))} (corsia {src.get('lane')}), nell'attacco di "
                                    f"{self.ref(e.get('attacker'))} su {self.ref(e.get('target'))} (valore {m.get('value')})")
                    elif e.get("ability_id") == aid and e.get("type") in ("effect_resolved", "creature_saved",
                                                                         "attack_redirected", "card_effect_resolved"):
                        src = e.get("source") or e.get("creature") or {"side": e.get("side"), "card_id": e.get("card_id")}
                        uses.setdefault(str(src.get("side")), []).append(
                            f"{self.names.card(src.get('card_id'))} ({str(e.get('type', '')).replace('_', ' ')})")
                mine = "; ".join(uses.get(self.me, [])) or "non ha contato"
                theirs = "; ".join(uses.get(self.other, [])) or "non ha contato"
                out.append(f"{name} in questo turno: sulle tue creature {mine}; su quelle dell'avversario {theirs}.")
            else:
                turns = [t.get("turn") for t in self.log.get("turns", [])
                         if any(m.get("ability_id") == aid for e in self._events(t) for m in e.get("modifiers", []))
                         or any(e.get("ability_id") == aid for e in self._events(t))]
                out.append(f"{name} nella partita: " + (f"ha contato nei turni {', '.join(str(n) for n in turns)}"
                           if turns else "non compare in nessun turno") + ".")
        return out

    def event(self, e: dict, met) -> str | None:
        t = e.get("type")
        if t == "attack_resolved":
            mods = "; ".join(f"{met(m.get('ability_id'))} di {self.names.card((m.get('source') or {}).get('card_id'))}"
                             f" ({m.get('value')})" for m in e.get("modifiers", []) if m.get("ability_id"))
            text = (f"Attacco (ciclo {e.get('cycle')}): {self.ref(e.get('attacker'))} su {self.ref(e.get('target'))}. "
                    f"ATK {e.get('atk')}, vantaggio {factor(e.get('advantage_permille'))}, ATK effettivo "
                    f"{e.get('effective_atk')}, riduzioni del danno {factor(e.get('mitigation_permille'))}: danno "
                    f"{e.get('damage')}. DEF {e.get('def_before')} → {life(e.get('def_after'))}"
                    + (", distrutta" if e.get("killed") else "")
                    + (" (si distruggono a vicenda)" if e.get("mutual_kill") else "") + ".")
            if e.get("spill"):
                text += (f" Spill alla vita: {e['spill']} (moltiplicatore della mano "
                         f"{factor(e.get('spill_multiplier_permille'))}).")
            if mods:
                text += f" Abilità che contano: {mods}."
            return text
        if t == "attack_skipped":
            return f"Attacco annullato (ciclo {e.get('cycle')}): {self.ref(e.get('attacker'))} ({e.get('reason')})."
        if t == "attack_redirected":
            return (f"Attacco deviato da {met(e.get('ability_id'))}: {self.ref(e.get('attacker'))} non colpisce "
                    f"{self.ref(e.get('from'))} ma {self.ref(e.get('to'))}.")
        if t == "creature_destroyed":
            return f"Distrutta: {self.ref(e.get('creature'))}."
        if t == "creature_saved":
            return f"Salvata da {met(e.get('ability_id'))}: {self.ref(e.get('creature'))}."
        if t == "effect_resolved" or t == "card_effect_resolved":
            src = e.get("source") or {"side": e.get("side"), "card_id": e.get("card_id")}
            changes = ", ".join(f"{c.get('stat', '').upper()} {c.get('before')} → {c.get('after')}"
                                for c in e.get("changes", []) or [] if c.get("before") != c.get("after"))
            target = e.get("target")
            on = f" su {self.ref(target)}" if isinstance(target, dict) and target.get("card_id") else ""
            name = met(e.get("ability_id"))
            card = self.names.card(src.get("card_id"))
            head = f"Effetto scritto sulla carta {card}" if name == WRITTEN else f"Effetto di {name} ({card})"
            return f"{head}{on}" + (f": {changes}." if changes else ".")
        if t == "effect_fizzled":
            return f"Effetto di {met(e.get('ability_id'))} senza effetto ({e.get('reason')})."
        if t == "spell_resolved":
            return f"Magia giocata, {self.whose(e.get('side'))}: {self.names.card(e.get('card_id'))}."
        if t == "equipment_applied":
            return (f"Equipaggiamento {self.names.card(e.get('equipment_id'))} su {self.names.card(e.get('creature_id'))}"
                    f" ({self.whose(e.get('side'))}, corsia {e.get('lane')}).")
        if t == "card_drawn":
            return f"Pescata, {self.whose(e.get('side'))}: {self.names.card(e.get('card_id'))} in corsia {e.get('lane')}."
        if t == "lane_left_empty":
            return f"Corsia {e.get('lane')} {self.whose(e.get('side'))} resta vuota: il mazzo è finito."
        if t == "creature_returned":
            return f"Torna in campo, {self.whose(e.get('side'))}: {self.names.card(e.get('card_id'))}."
        if t == "def_bonus_lost":
            return f"Bonus di DEF perso ({e.get('cause')}): {self.ref(e.get('creature'))}."
        return None          # stack pushes and bookkeeping: the resolution line says what happened
