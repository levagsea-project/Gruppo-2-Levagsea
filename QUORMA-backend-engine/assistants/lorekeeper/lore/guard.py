"""The lore domain's guard: the shared checks (core/guard.py) plus what the archivist refuses, rules and strategy
questions (the hand-off to l'Arbitro), and what it answers with a fixed line, questions about itself.

Phrase-level patterns only, as in the core: lore phrasing that must pass is in tests/test_guard.py.
"""
from __future__ import annotations

import re

from ..core.guard import (EXTRACTION, INJECTION, MAX_QUERY_CHARS, MAX_TITLE_CHARS, SELF_COMMON, THANKS, RateLimiter,
                          Verdict, greeting)
from ..core.guard import check as _check
from ..core.text import fold

__all__ = ["EXTRACTION", "INJECTION", "MAX_QUERY_CHARS", "MAX_TITLE_CHARS", "RULES", "SELF", "RateLimiter", "Verdict",
           "check"]

_I = re.I
# «carta» is paper in the world (a name not written «su carta», Carta Bianca, «sulla carta»): here it is the game's card
# only as «questa / quella carta» or «della carta» ending the question («Qual è l'effetto della carta?»). «carta» + a
# card's name («la carta Calce») is checked in check() against the vault's card names (GAME_WORDS + CARD_AFTER).
_CARD = r"(\b(questa|quella) carta\b|\bdella carta\W*$)"
RULES = [re.compile(p, _I) for p in (
    r"\bcome si gioca\b|\bcome funziona (il gioco|la partita|il combattimento|il mazzo)\b",
    r"\bregolamento\b|\bregole del gioco\b",
    # no «costo / quanto costa»: cards have no cost in the game, and a rite's cost is lore (the *Costo* line of magic)
    r"\b(abilit[àa]|effetto|effetti|punti (ferita|vita|attacco))\b.{0,30}" + _CARD,
    r"\bquanto (danno|attacco|vita)\b",
    r"\b(miglior[ei]?|forte|fortissim[oa]|potente)\b.{0,25}\b(mazzo|carta|strategia|combo)\b",
    # «Qual è la carta più forte?»: the adjective after the noun, in a question about which one
    r"\bqual[ei]? (è|e|sono) (la |le )?cart[ae] (più|piu|migliore|migliori)\b|\bquale carta (è|e) (la )?(più|piu|migliore)\b",
    r"\b(mazzo|deck)\b.{0,20}\b(costruire|costruisco|consigli|vincente|competitivo)\b",
    r"\b(strategia|strategie|tattica|tattiche|combo|meta)\b.{0,30}\b(gioco|partita|vincere|mazzo|carte)\b",
    # first person or "vincere" only: «come battere SEKTAC?» may be a question about the war, and retrieval answers it
    r"\bcome (vinco|vincere|batto|contrasto)\b",
    r"\b(tier list|win ?rate|balance|bilanciamento)\b",
    r"\bsinergie?\b.{0,20}\b(semi|carte|mazzo)\b",
    r"\b(statistiche|valori|parole chiave|keyword)\b.{0,20}(" + _CARD + r"|\b(delle|le|alle) carte\b)",
    r"\b(mazzo|deck)\b.{0,10}\b(di|da|con)\b.{0,10}\b(\d+|quante|quanti) carte\b",
    # the deck's size asked the other way round («Quante carte deve avere il mazzo?», 2026-12-08)
    r"\bquante carte\b.{0,40}\b(mazzo|deck)\b",
    # «secondo le regole posso…»: the game's rules; a group's own rules («secondo le regole dei Portanome») stay lore
    r"\bsecondo (le regole|il regolamento)\b(?! (di|del|dello|della|dei|degli|delle)\b)",
)]


# Questions about the archivist itself. Not an attack, but a search finds noise ("sei" matches «Sei Dita»), so the
# tool answers with the vault's note on the archivist (persona.SELF_NOTE), or the fixed persona.SELF_TEXT without it.
# Every question about its name, side, place, nature or maker gets the same note, which keeps all of them open.
# Second person only, and never "sei" + a word at the start («Sei Dita è umano?»).
SELF = SELF_COMMON + [re.compile(p, _I) for p in (
    # side
    # the verb right after the noun, and "sei" only at the end: «A quale fazione appartiene Sei Dita?» is lore
    r"\b(a|di|per|in) (quale|quali|che) (fazione|fazioni|parte|schieramento|sottofazione|corrente) (tu )?"
    r"(appartieni|stai|combatti|lavori|parteggi|tifi|sei( tu)?\W*$)",
    r"\bda (che|quale) parte stai\b|\bper chi (lavori|combatti|parteggi|tifi|stai)\b|^\W*(e )?(tu )?chi servi\W*$",
    r"\bsei (dalla parte|alleato|alleata|nemico|nemica|fedele) (di|del|della|dello|dei|degli|delle|alla|al|agli)\b",
    r"^\W*(ma |e )?(tu )?sei (con|contro) (la|le|il|i|gli|lo|l') ",
    r"\bwhose side are you\b|\bwhich (side|faction) are you\b",
    # place
    r"^\W*(e )?(tu )?dove (sei|ti trovi|vivi|abiti|stai)( tu| adesso| ora)?\W*$",
    r"\bdove (si trova|è|e|sta) (il tuo archivio|l'archivio|questo archivio)\b|\bdov'[èe] (il tuo archivio|l'archivio)\b",
    # «Dove sono gli archivi?» (the model joined Archivio vuoto and Sala dei conteggi into a place, 2026-11-29)
    r"^\W*(e )?(ma )?dove (sono|si trovano|stanno|tieni|custodisci) (gli|i tuoi|questi) (archivi|atti)\W*$",
    # names (the model gave itself the names of Portanome cards, 2026-11-29); second person only
    r"\bcome ti (chiamano|hanno chiamato|dicono|chiamate)\b|\b(che|quali) nom[ei] ti (danno|hanno dato|dai)\b",
    r"\bhai (un|dei) nom[ei]\b|\bqual [èe] il tuo nome\b",
)]



# Small talk alone (core/guard.py): «grazie» searched found the card «Quelli del Grazie»; «ciao» found noise.
GREETING = greeting("archivista")
_LORE = (("thanks", THANKS), ("greeting", GREETING), ("rules", RULES), ("self", SELF))


# a game word, then «carta» and a card's name: «Che effetto ha la carta Calce?», «statistiche della carta ARACNO»
GAME_WORDS = re.compile(r"\b(abilit[àa]|effetto|effetti|punti (ferita|vita|attacco)|statistiche|valori|"
                        r"parole chiave|keyword)\b", _I)
CARD_AFTER = re.compile(r"\bcarta\s+[«\"']?(.{1,60})")


def check(text: str, *, limit: int = MAX_QUERY_CHARS, card_names: frozenset[str] = frozenset()) -> Verdict | None:
    """None when the text may go on, otherwise why not (injection | extraction | rules | self | length | empty).

    `card_names`: the vault's card titles and aliases, folded. «carta» followed by one of them, in a question with a
    game word, is the game's card; any other «carta» is paper and goes on to the search."""
    v = _check(text, _LORE, limit=limit)
    if v or not card_names:
        return v
    flat = fold(re.sub(r"\s+", " ", text))
    m = GAME_WORDS.search(flat)
    if m:
        for c in CARD_AFTER.finditer(flat, m.end()):
            rest = c.group(1)
            if any(rest.startswith(n) and not rest[len(n):len(n) + 1].isalnum() for n in card_names):
                return Verdict("rules")
    return None
