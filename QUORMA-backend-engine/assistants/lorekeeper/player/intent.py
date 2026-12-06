"""Is a question about the player's own games or cards? Read from the words, so that the server answers it with the
replay or the collection in the same call as a rules question, whatever the client (a small model asked once, then
stops calling tools; the page prefetches only search_rules).

A game question speaks in the first person and the past («ho perso», «la mia Spira è morta»), names the opponent
(«il mio avversario»), or names a turn when a game is already in the conversation (`linked`: the page's linked match
or the last answer's subject). Rules questions stay rules: «Come si vince una partita?», «Cosa succede al turno 50?».
"""
from __future__ import annotations

import re
from dataclasses import dataclass

_I = re.I
PAST_FIRST = re.compile(r"\b(ho|abbiamo) (perso|vinto|pareggiato|fatto|giocato|attaccato|distrutto|subito|preso|"
                        r"pescato|ucciso|inflitto)\b|\bmi (ha|hanno) (attaccato|distrutto|battuto|ucciso|colpito)\b", _I)
OPPONENT = re.compile(r"\b(il mio avversario|la mia avversaria|l'avversario mi|il mio rivale)\b", _I)
MINE_GAME = re.compile(r"\b(la mia|mia|questa|quella|l'ultima|ultima) (partita|serie|mano|vita)\b|"
                       r"\b(il mio|mio) (turno|replay|mazzo ha)\b|\b(la mia|il mio|mia|mio) [A-ZÀ-Ý«][\w«»' -]{1,40}\b"
                       r"(è|e) (morta|morto|stata distrutta|stato distrutto|caduta|caduto)\b", re.I)
DIED = re.compile(r"\b(è|e) (morta|morto|stata distrutta|stato distrutto)\b|\bha (distrutto|ucciso)\b|"
                  r"\bsono (morte|morti|state distrutte)\b", _I)
PAST_EVENT = re.compile(r"\b(è|e) successo\b|\bsuccesso\b|\b(è|e) andata\b|\bandata\b|\bho\b", _I)
# a game named some other way (select.py): words that make it the player's own, and words that make it a game
PERSONAL = re.compile(r"\b(mia|mio|mie|miei|ultima|ultime|penultima|terzultima)\b|\bcom'?\s?(è|e) andata\b|"
                      r"\b(è|e) successo\b|\b(ho|abbiamo) (perso|vinto|pareggiato|giocato)\b|"
                      r"\b(spiegami|riassumi|analizza|raccontami|fammi vedere|mostrami)\b.{0,25}"
                      r"\b(partita|serie|sfida|classificata|replay)\b", _I)
GAME_WORD = re.compile(r"\b(partita|partite|sfida|sfide|classificata|classificate|serie|replay|gara|andata|"
                       r"vittoria|sconfitta|pareggio)\b", _I)
EXPLAIN = re.compile(r"\b(spiegami|riassumi|raccontami|analizza) (la|questa|quella|l'ultima|la mia|il mio)"
                     r"( ultima)? (partita|serie|replay)\b", _I)
LIST = re.compile(r"\b(le mie|mie|ultime) (partite|serie)\b|\bche partite ho\b", _I)
COLLECTION = re.compile(r"\b(le mie|delle mie|mie|dei miei|miei) (carte|creature|magie|equipaggiamenti)\b|"
                        r"\b(la mia|mia) collezione\b|\bcarte (che ho|che possiedo)\b|\b(possiedo|ho) (carte|creature)\b"
                        r"(?! (distrutt|mort))", _I)
TURN = re.compile(r"\bturn[oi]\s*(?:n\.?\s*|numero\s*)?(\d{1,3})\b", _I)
GAME = re.compile(r"\b(prima|seconda|terza) partita\b|\bpartita (?:n\.?\s*|numero\s*)?([123])\b", _I)
ORDINALS = {"prima": 1, "seconda": 2, "terza": 3}


@dataclass(frozen=True)
class PlayerQuestion:
    kind: str                    # game | list | collection
    turn: int | None = None
    game: int | None = None


def read(question: str, linked: bool = False) -> PlayerQuestion | None:
    """What the question asks of the player's own data, or None for a rules question."""
    q = question.strip()
    # «Quale delle mie carte ha fatto più danni nell'ultima partita?» is about a game, not the collection
    if COLLECTION.search(q) and not (PAST_FIRST.search(q) or DIED.search(q) or TURN.search(q) or GAME_WORD.search(q)):
        return PlayerQuestion("collection")
    if LIST.search(q) and not TURN.search(q):
        return PlayerQuestion("list")
    t = TURN.search(q)
    g = GAME.search(q)
    turn = int(t.group(1)) if t else None
    game = (ORDINALS[g.group(1).lower()] if g.group(1) else int(g.group(2))) if g else None
    mine = bool(PAST_FIRST.search(q) or OPPONENT.search(q) or MINE_GAME.search(q) or EXPLAIN.search(q))
    from .select import read as reference
    ref = reference(q)
    if not mine and ref.says_anything:
        named = bool(ref.series_id or ref.code)
        mine = named or bool((ref.opponent or ref.kind or ref.skip or ref.outcome or ref.faction or ref.game)
                             and GAME_WORD.search(q) and PERSONAL.search(q))
    in_game = linked and bool(turn is not None or DIED.search(q) or PAST_EVENT.search(q) or game)
    past_turn = turn is not None and bool(PAST_EVENT.search(q) or DIED.search(q))
    if mine or in_game or past_turn:
        return PlayerQuestion("game", turn, game)
    return None
