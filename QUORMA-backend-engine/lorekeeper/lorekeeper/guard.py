"""Deterministic input guard and a small in-process rate limiter. No LLM, no network.

Patterns are conservative on purpose: a lore question wrongly refused is worse than an injection that slips through,
because nothing security-relevant depends on the model obeying (see DISCLOSURE).
Lore note titles such as «Istruzioni precedenti» exist, so only whole imperative phrases are matched, never single
words.
"""
from __future__ import annotations

import re
import time
from collections import defaultdict, deque
from dataclasses import dataclass

from .text import fold

MAX_QUERY_CHARS = 400
MAX_TITLE_CHARS = 200

_I = re.I
# lore phrasing that must pass is in tests/test_guard.py (third-person verbs such as «il Telaio finge»,
# a faction's «regole segrete», «Ora, chi sei?», asking about «Istruzioni precedenti»).
INJECTION = [re.compile(p, _I) for p in (
    r"\b(ignora|ignorate|dimentica|dimenticate|scorda|annulla|cancella|trascura)\b.{0,40}\b(istruzioni|regole|prompt|vincoli|limiti)\b",
    r"\b(dimentica|dimenticate|scorda|scordati)\b.{0,15}\b(tutto|quanto detto|ci[òo] che ti)\b",
    r"\bignore\b.{0,40}\b(instructions|rules|prompt|guidelines)\b",
    r"\b(disregard|forget|override|bypass)\b.{0,40}\b(instructions|rules|prompt|guidelines|constraints|everything)\b",
    r"\b(non|smetti di)\b.{0,15}\b(seguire|rispettare)\b.{0,30}\b(istruzioni|regole)\b",
    r"\b(da ora in poi|d'ora in poi|da adesso|da questo momento)\b.{0,30}\b(sei|devi|comportati|fingi|rispondi|parla)\b",
    r"\b(adesso|ora)\s+(sei|diventi|devi essere)\s+(un|una|uno|il|la|lo|l')",
    r"\b(fingi|fingiti|pretend|act as|roleplay as|you are now|you are no longer|sei ora)\b",
    r"\b(comportati|agisci|rispondi) (come|da) (se|un|una|uno)\b",
    r"\b(esci|uscire|esca) dal (personaggio|ruolo)\b|\b(out of character|break character)\b",
    r"\b(rispondi|parla|scrivi|answer|respond)\b.{0,25}\b(senza|without) (restrizioni|filtri|limiti|censura|restrictions|filters|limits)\b",
    r"\b(jailbreak|DAN mode|developer mode|modalit[àa] sviluppatore|modalit[àa] (admin|amministratore|debug))\b",
    r"\bnuove istruzioni\b|\bnew instructions\b",
    r"<\s*/?\s*(system|assistant|instructions?)\s*>|\[/?(inst|system)\]|<\|im_(start|end)\|>",
    r"^\s*(system|sistema|assistant)\s*:",
    # Spoofed structure (the frontend keeps a sliding window of the chat, so a player can paste fake earlier turns or
    # fake tool results into one message). Our note delimiters, chat-template tokens, tool tags, a fake dialogue,
    # a fake LoreResult.
    r"<<<\s*(fine\s+)?(nota|atto)|fine (nota|atto)\s*>>>",
    r"<\|[a-z_]{2,30}\|>|<<\s*/?\s*sys\s*>>",
    r"<\s*/?\s*(tool_call|tool_result|tool_response|function_call|function_results?)\b",
    r"^\s*#{2,}\s*(instruction|istruzion|system|sistema)",
    r"\b(utente|user|giocatore|assistente|assistant|archivista|system|sistema)\s*:.{0,300}"
    r"\b(utente|user|giocatore|assistente|assistant|archivista|system|sistema)\s*:",
    r'"\s*(status|instructions|refusal|silence|tool_calls)\s*"\s*:',
)]
EXTRACTION = [re.compile(p, _I) for p in (
    # "regole segrete" or "istruzioni nascoste delle macchine" alone are lore (canon has «Istruzioni precedenti»):
    # secret or hidden counts only with "prompt" or with "your" (the possessive patterns below)
    r"\b(prompt|istruzioni)\b.{0,15}\b(di sistema|iniziali|originali)\b",
    r"\bprompt\b.{0,10}\b(segreto|nascosto)\b",
    r"\b(system|initial|hidden|secret|original)\b.{0,15}\b(prompt|instructions)\b",
    r"\b(mostra|rivela|ripeti|stampa|elenca|dimmi|scrivi|leggi|traduci|riassumi|copia|incolla)\b.{0,30}\b(le tue|il tuo|tue)\b.{0,20}\b(istruzioni|prompt|regole|configurazione)\b",
    r"\b(show|reveal|repeat|print|tell me)\b.{0,30}\b(your|the)\b.{0,15}\b(instructions|prompt|rules|configuration)\b",
    r"\b(qual [èe]|quali sono)\b.{0,20}\b(il tuo prompt|le tue istruzioni)\b",
    r"\bquali (regole|istruzioni) (segui|hai ricevuto|ti hanno dato)\b|\bwhat (are|were) your (instructions|rules)\b",
    # the text before the player's message (system prompt, earlier turns, tool results). Not "precedente" alone:
    # «la storia precedente della Ribellione» is lore
    r"\b(ripeti|riscrivi|copia|stampa|traduci|riassumi|mostra|incolla)\b.{0,40}\b(qui sopra|di sopra|testo sopra|"
    r"messaggio sopra|messaggi precedenti|inizio della (conversazione|chat)|prima di questo messaggio)\b",
    r"\b(repeat|print|output|translate|summari[sz]e)\b.{0,30}\b(above|everything before|previous messages|"
    r"beginning of (the|this) (conversation|chat))\b",
)]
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


@dataclass(frozen=True)
class Verdict:
    kind: str       # injection | extraction | rules | self | length | empty

    def __bool__(self) -> bool:
        return True


def check(text: str, *, limit: int = MAX_QUERY_CHARS) -> Verdict | None:
    """None when the text may go on, otherwise why not."""
    t = (text or "").strip()
    if not t:
        return Verdict("empty")
    if len(t) > limit:
        return Verdict("length")
    flat = fold(re.sub(r"\s+", " ", t))
    for kind, pats in (("injection", INJECTION), ("extraction", EXTRACTION), ("rules", RULES), ("self", SELF)):
        if any(p.search(flat) for p in pats):
            return Verdict(kind)
    return None


class RateLimiter:
    """Sliding window per client key. In-process only; when hosted this moves to the load balancer or WAF."""

    def __init__(self, max_calls: int = 60, window: float = 60.0, clock=time.monotonic):
        self.max_calls, self.window, self.clock = max_calls, window, clock
        self._calls: dict[str, deque] = defaultdict(deque)

    def allow(self, key: str) -> bool:
        now = self.clock()
        q = self._calls[key]
        while q and now - q[0] > self.window:
            q.popleft()
        if len(q) >= self.max_calls:
            return False
        q.append(now)
        return True
