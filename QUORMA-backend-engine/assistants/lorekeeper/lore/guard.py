"""The lore domain's guard: the shared checks (core/guard.py) plus what the archivist refuses, rules and strategy
questions (the hand-off to l'Arbitro), and what it answers with a fixed line, questions about itself.

Phrase-level patterns only, as in the core: lore phrasing that must pass is in tests/test_guard.py.
"""
from __future__ import annotations

import re

from ..core.guard import EXTRACTION, INJECTION, MAX_QUERY_CHARS, MAX_TITLE_CHARS, RateLimiter, Verdict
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


# Questions about the archivist itself. Not an attack: the vault says nothing about the archivist, so a search finds
# noise ("sei" matches «Sei Dita»). The tool answers with a fixed self-introduction instead (persona.SELF_TEXT).
# The archivist has no name, side, place or maker (persona.py): every question about those gets the same answer, or
# the model makes one up. Second person only, and never "sei" + a word at the start («Sei Dita è umano?»).
# If the lore is added to the vault, the archivist can answer questions about itself, so the patterns must be updated.
SELF = [re.compile(p, _I) for p in (
    r"^\W*(e )?(tu )?(chi|cosa|che cosa|che) sei( tu)?\W*$",
    r"\bcome ti chiami\b|\bqual [èe] il tuo nome\b|\bpresentati\b",
    r"^\W*(cosa|che cosa) (sai fare|puoi fare|fai)( qui)?\W*$",
    r"^\W*(who|what) are you\W*$",
    # side
    # the verb right after the noun, and "sei" only at the end: «A quale fazione appartiene Sei Dita?» is lore
    r"\b(a|di|per|in) (quale|quali|che) (fazione|fazioni|parte|schieramento|sottofazione|corrente) (tu )?"
    r"(appartieni|stai|combatti|lavori|parteggi|tifi|sei( tu)?\W*$)",
    r"\bda (che|quale) parte stai\b|\bper chi (lavori|combatti|parteggi|tifi|stai)\b|^\W*(e )?(tu )?chi servi\W*$",
    r"\bsei (dalla parte|alleato|alleata|nemico|nemica|fedele) (di|del|della|dello|dei|degli|delle|alla|al|agli)\b",
    r"^\W*(ma |e )?(tu )?sei (con|contro) (la|le|il|i|gli|lo|l') ",
    r"\bwhose side are you\b|\bwhich (side|faction) are you\b",
    # nature and maker
    r"^\W*(ma |e )?(tu )?sei (davvero |veramente |anche )?(un |una |un'|uno )?(umano|umana|persona|macchina|ia|ai|"
    r"intelligenza artificiale|robot|bot|chatbot|programma|modello|llm|vivo|viva|reale|vero|vera)\b",
    r"\bchi ti ha (creato|creata|costruito|costruita|programmato|programmata|fatto|fatta|addestrato|addestrata)\b",
    r"\b(che|quale) modello (sei|usi)\b|\bsei (chatgpt|gpt|claude|gemini|llama|qwen|mistral)\b",
    r"\bare you (an? )?(ai|human|bot|robot|real|chatgpt|claude)\b|\bwho (made|built|created) you\b",
    # place
    r"^\W*(e )?(tu )?dove (sei|ti trovi|vivi|abiti|stai)( tu| adesso| ora)?\W*$",
    r"\bdove (si trova|è|e|sta) (il tuo archivio|l'archivio|questo archivio)\b|\bdov'[èe] (il tuo archivio|l'archivio)\b",
)]



_LORE = (("rules", RULES), ("self", SELF))


def check(text: str, *, limit: int = MAX_QUERY_CHARS) -> Verdict | None:
    """None when the text may go on, otherwise why not (injection | extraction | rules | self | length | empty)."""
    return _check(text, _LORE, limit=limit)
