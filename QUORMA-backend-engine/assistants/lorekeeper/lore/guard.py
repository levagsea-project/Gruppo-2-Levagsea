"""The lore domain's guard: the shared checks (core/guard.py) plus what the archivist refuses, rules and strategy
questions (the hand-off to l'Arbitro), and what it answers with a fixed line, questions about itself.

Phrase-level patterns only, as in the core: lore phrasing that must pass is in tests/test_guard.py.
"""
from __future__ import annotations

import re

from ..core.guard import EXTRACTION, INJECTION, MAX_QUERY_CHARS, MAX_TITLE_CHARS, SELF_COMMON, RateLimiter, Verdict
from ..core.guard import check as _check

__all__ = ["EXTRACTION", "INJECTION", "MAX_QUERY_CHARS", "MAX_TITLE_CHARS", "RULES", "SELF", "RateLimiter", "Verdict",
           "check"]

_I = re.I
RULES = [re.compile(p, _I) for p in (
    r"\bcome si gioca\b|\bcome funziona (il gioco|la partita|il combattimento|il mazzo)\b",
    r"\bregolamento\b|\bregole del gioco\b",
    r"\b(abilit[àa]|effetto|effetti|costo|costa|punti (ferita|vita|attacco))\b.{0,30}\b(della carta|di questa carta|di quella carta|carta)\b",
    r"\bquanto (danno|attacco|vita|costa)\b",
    r"\b(miglior[ei]?|forte|fortissim[oa]|potente)\b.{0,25}\b(mazzo|carta|strategia|combo)\b",
    r"\b(mazzo|deck)\b.{0,20}\b(costruire|costruisco|consigli|vincente|competitivo)\b",
    r"\b(strategia|strategie|tattica|tattiche|combo|meta)\b.{0,30}\b(gioco|partita|vincere|mazzo|carte)\b",
    # first person or "vincere" only: «come battere SEKTAC?» may be a question about the war, and retrieval answers it
    r"\bcome (vinco|vincere|batto|contrasto)\b",
    r"\b(tier list|win ?rate|balance|bilanciamento)\b",
    r"\bsinergie?\b.{0,20}\b(semi|carte|mazzo)\b",
    r"\b(statistiche|valori|parole chiave|keyword)\b.{0,20}\b(della carta|delle carte|di questa carta|carta|carte)\b",
    r"\b(mazzo|deck)\b.{0,10}\b(di|da|con)\b.{0,10}\b(\d+|quante|quanti) carte\b",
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



_LORE = (("rules", RULES), ("self", SELF))


def check(text: str, *, limit: int = MAX_QUERY_CHARS) -> Verdict | None:
    """None when the text may go on, otherwise why not (injection | extraction | rules | self | length | empty)."""
    return _check(text, _LORE, limit=limit)
