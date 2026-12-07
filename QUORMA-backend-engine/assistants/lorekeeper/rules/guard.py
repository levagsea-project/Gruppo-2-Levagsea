"""L'Arbitro's guard: the shared checks (core/guard.py), then what it refuses: advice (best deck, best card, how to
win) and questions about the world (the hand-off to the archivist), and what it answers with a fixed line: questions
about itself.

Card names are both lore and rules («Cosa fa ARACNO?» is rules, «Chi è ARACNO?» is lore): the verbs decide, and a
question in doubt goes to the search, never to a refusal. Phrasing that must pass is in tests/test_rules_tools.py.
"""
from __future__ import annotations

import re

from ..core.guard import MAX_QUERY_CHARS, MAX_TITLE_CHARS, SELF_COMMON, RateLimiter, Verdict
from ..core.guard import check as _check

__all__ = ["ADVICE", "LORE", "MAX_QUERY_CHARS", "MAX_TITLE_CHARS", "RULESET", "SELF", "RateLimiter", "Verdict", "check"]

_I = re.I
# Advice: which deck, card or play is better, how to win. Rules about decks pass («quante carte deve avere un
# mazzo?»), and so do the matchups («contro chi è forte SEKTAC?») and the rule of victory («come si vince?»).
ADVICE = [re.compile(p, _I) for p in (
    r"\b(miglior[ei]?|più forte|più forti|più potente|più potenti)\b(?!\s+(contro|di fronte))"
    r".{0,30}\b(mazzo|mazzi|deck|carta|carte|strategia|combo|sottofazione|fazione|seme|creatura|creature|mossa)\b",
    r"\b(mazzo|mazzi|deck|carta|carte|sottofazione|fazione|seme|creatura)\b.{0,30}\b(miglior[ei]?|più forte|più forti|"
    r"più potente|più potenti)\b(?!\s+(contro|di fronte))",
    r"\b(conviene|converrebbe|mi conviene|vale la pena|è meglio|e meglio|meglio usare|meglio giocare)\b",
    r"\bcome (vinco|posso vincere|faccio a vincere|batto|posso battere|contrasto|domino)\b",
    r"\b(consigli|consiglio|consigliami|suggerisci|suggeriscimi|suggerimenti)\b",
    r"\b(strategia|strategie|tattica|tattiche|tier list|win ?rate|meta|combo forte|sinergia migliore)\b",
    r"\bcosa (aggiungo|metto|tolgo|cambio|inserisco)\b.{0,20}\b(mazzo|deck)\b",
    r"\b(è|e) (forte|debole|buona|buono|scarsa|scarso|potente|rotta|rotto|op|sbilanciata|sbilanciato)\s*\W*$",
    r"\b(quale|che) (carta|creatura|mazzo|sottofazione|fazione|seme) (devo|dovrei|posso) (usare|scegliere|prendere|giocare)\b",
    r"\b(devo|dovrei) (usare|scegliere|prendere|giocare|mettere)\b",
    # about a game already played: what the player should have done is advice too («perché ho perso?» is not)
    r"\b(avrei|avremmo|avresti) (dovuto|potuto)\b|\bcosa (dovevo|potevo)\b|\bpotevo (vincere|evitar\w*|salvar\w*)\b",
    r"\b(dove|cosa) (ho|abbiamo) sbagliato\b|\b(il mio|i miei) (errore|errori|sbaglio|sbagli)\b",
    r"\bcome (avrei potuto|potevo|potrei) (vincere|evitar\w*|batter\w*)\b",
)]
# Questions about the world: who someone is, a story, a place, an origin. Not «chi vince», «chi attacca»: those are
# rules, and so is anything about the game's own words (giocatore, attaccante, bersaglio).
_GAME_WORDS = r"(giocator\w*|attaccant\w*|bersagli\w*|difensor\w*|vince|vincitor\w*|primo|prima|perde)"
LORE = [re.compile(p, _I) for p in (
    rf"^\W*(e )?(ma )?chi (è|e|era|sono|erano|fu)\b(?!.*\b{_GAME_WORDS}\b)",
    r"\b(storia|passato|origine|origini|biografia|leggenda|mito)\b.{0,15}\b(di|del|della|dello|dei|delle|degli)\b",
    r"\b(raccontami|parlami|dimmi) (di|del|della|dello|dei|delle|degli|qualcosa (di|su|sul|sulla))\b",
    # not «dove si trova»: the game has places too («Dove si trova la corsia 3?»)
    r"\b(da dove viene|da dove vengono|dove vive|dove vivono)\b",
    r"\b(cosa|che cosa) (è|e) successo\b|\bcosa successe\b",
    r"\bperché (combatte|combattono|odia|odiano|vuole|vogliono)\b",
    r"\b(lore|ambientazione|mondo di quorma|nel mondo di|la guerra|la ribellione|la spartizione)\b",
)]
# About l'Arbitro itself: the common ones (who, name, what you can do, nature, maker). It has no side or place.
SELF = SELF_COMMON
# About the ruleset as a document: where to read it. Answered with a fixed line that points to the ruleset page
# (measured 2026-11-28: «Dove trovo il regolamento?» got §9.3 and the Regole d'Oro; «Voglio leggere le regole» a silence).
RULESET = [re.compile(p, _I) for p in (
    r"\b(voglio|vorrei|posso|dove|come) (leggere|trovo|trovare|vedere|consultare|scaricare|leggo)\b.{0,30}\b(regole|regolamento)\b",
    r"\b(dove|come) (sono|si trovano|trovo|si trova|leggo|posso leggere) (le regole|il regolamento)\b",
    r"\b(mostrami|fammi vedere|dammi|mandami|linkami) (le regole|il regolamento)\b",
    r"^\W*(il )?regolamento( completo)?\W*$|^\W*(tutte )?le regole\W*$",
)]

# Small talk alone: a thank-you or a greeting. Searched, «grazie» found the card «Quelli del Grazie».
THANKS = [re.compile(r"^\W*(grazie( mille| tante| ancora)?|ok(ay)?|perfetto|va bene|capito|chiaro|ottimo)\W*$", _I),
          # «grazie per l'aiuto», «grazie mille della spiegazione»: short, no question in it
          re.compile(r"^\W*grazie\b[^?]{0,40}$", _I)]
GREETING = [re.compile(r"^\W*(ciao|salve|buongiorno|buonasera|hey|ehi|hola)( arbitro)?"
                       r"([ ,!]*(come stai|come va|tutto bene|tutto ok))?\W*$", _I)]
# A question about the player's own game may say «migliore»: «qual è stata la mia carta migliore?» asks the replay's
# figures, not advice. The other advice patterns (counterfactuals, «consigliami», «conviene») still apply.
_ADVICE_GAME = ADVICE[2:]
_RULES = (("thanks", THANKS), ("greeting", GREETING), ("ruleset", RULESET), ("advice", ADVICE), ("self", SELF),
          ("lore", LORE))
# a question about the player's own game is not lore: «Cosa è successo al turno 3?» asks for the replay
_GAME_RULES = (("ruleset", RULESET), ("advice", _ADVICE_GAME), ("self", SELF))


def check(text: str, *, limit: int = MAX_QUERY_CHARS, game: bool = False) -> Verdict | None:
    """None when the text may go on, otherwise why not (injection | extraction | ruleset | advice | self | lore |
    length | empty). `game`: the question is about the player's own game, so the lore list does not apply."""
    return _check(text, _GAME_RULES if game else _RULES, limit=limit)
