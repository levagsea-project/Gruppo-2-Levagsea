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
                        r"pescato|ucciso|inflitto|battuto|attivato|usato|avuto|guadagnato|evocato)\b|"
                        r"\b(avevo|avevamo|ero|eravamo)\b|\bsono stat[oa]\b|"
                        r"\bmi (ha|hanno) (attaccato|distrutto|battuto|ucciso|colpito)\b", _I)
# «chi ha vinto l'ultima?», «chi ha fatto più danni?», «quante creature mi hanno ucciso?»: about a game when it is
# recent («l'ultima», «oggi») or a game is already in the conversation
WHO_DID = re.compile(r"\b(chi|cosa|che cosa|quanto|quanti|quante|quale|che)\b[^?]{0,40}"
                     r"\b(ha|hanno) (vinto|perso|fatto|inflitto|distrutto|ucciso|attaccato|avuto)\b|\bpiù danni\b|"
                     r"\bche mano\b|\bche mani\b|\b(chi|quale|quali)\b[^?]{0,20}\b(aveva|avevano)\b", _I)
# «qual è stata la mia carta migliore?»: a past «è stata» with «mia» asks about a game that was played
WAS = re.compile(r"\b(è|e) stat[aoie]\b|\bsono stat[aeio]\b", _I)
RECENT = re.compile(r"\b(l'?ultima|ultima|oggi|ieri|stamattina|stasera|prima)\b", _I)
# «com'è andata?», «com'è finita ieri?»: the player's game, nothing else is asked that way
HOW_WENT = re.compile(r"\bcom'?\s?(è|e) (andata|finita)\b|\bcome (è|e) (andata|finita)\b", _I)
# «spiegami cosa è successo»: bare, or with a time; «cosa è successo nella Ribellione?» stays lore
WHAT_HAPPENED = re.compile(r"^\W*(spiegami |dimmi |raccontami )?(cosa|che cosa|che) (è|e) success[oa]"
                           r"( (oggi|ieri|prima|stasera|nell'?ultima partita|in partita))?\W*$", _I)
OPPONENT = re.compile(r"\b(il mio avversario|la mia avversaria|l'avversario mi|il mio rivale)\b", _I)
MINE_GAME = re.compile(r"\b(la mia|mia|questa|quella|l'ultima|ultima) (partita|serie|mano|vita)\b|"
                       r"\b(il mio|mio) (turno|replay|mazzo ha)\b|\b(la mia|il mio|mia|mio) [A-ZÀ-Ý«][\w«»' -]{1,40}\b"
                       r"(è|e) (morta|morto|stata distrutta|stato distrutto|caduta|caduto)\b", re.I)
DIED = re.compile(r"\b(è|e) (morta|morto|stata distrutta|stato distrutto)\b|\bha (distrutto|ucciso)\b|"
                  r"\bsono (morte|morti|state distrutte)\b", _I)
PAST_EVENT = re.compile(r"\b(è|e) successo\b|\bsuccesso\b|\baccadut[oa]\b|\bcapitat[oa]\b|\b(è|e) andata\b|\bandata\b|"
                        r"\bho\b|"
                        # «quali creature dell'avversario hanno attaccato al turno 1?» (qwen3 check, 2026-12-07: it went
                        # to the rules)
                        r"\b(ha|hanno) (attaccato|colpito|inflitto|fatto|distrutto|ucciso|giocato|pescato|subito|avuto)\b",
                        _I)
# a game named some other way (select.py): words that make it the player's own, and words that make it a game
PERSONAL = re.compile(r"\b(mia|mio|mie|miei|ultima|ultime|penultima|terzultima)\b|\bcom'?\s?(è|e) andata\b|"
                      r"\b(è|e) successo\b|\b(ho|abbiamo) (perso|vinto|pareggiato|giocato)\b|"
                      r"\b(spiegami|riassumi|analizza|raccontami|fammi vedere|mostrami)\b.{0,25}"
                      r"\b(partita|serie|sfida|classificata|replay)\b", _I)
GAME_WORD = re.compile(r"\b(partita|partite|sfida|sfide|classificata|classificate|serie|replay|gara|andata|"
                       r"vittoria|sconfitta|pareggio|risultato|avversario|classifica)\b", _I)
# words of a follow-up about the game being discussed (only with a game in the conversation)
LINKED_ASK = re.compile(r"\b(turni|tot|mano|mani|vita|danni|danno|carte|creature|rimasto|rimasta|alla fine|"
                        r"risultato|punteggio|avversario|veri|vero|inventat[oi]|giusto|giusti)\b", _I)
# with a game in the conversation, a hand or the board makes «le mie creature» the game's, not the collection's:
# «quali sono i ranghi delle mie creature per aver fatto la scala?» went to the collection (a player's chat, 2026-12-07)
BOARD = re.compile(r"\b(scala|colore|full|tris|poker|coppia|carta alta|quattro dello stesso seme|in gioco|in campo)\b",
                   _I)
# the turn of the conversation (the last result's `match` carries it): a follow-up that points back to it, or asks
# about its board, hand or cards and not about the whole game («che creature erano in gioco in quel turno?», «avevo 5
# carte se ho fatto scala, quali erano?»: they got the summary in a player's chat, 2026-12-07)
THAT_TURN = re.compile(r"\b(quel|questo|stesso) turno\b|\bin quel momento\b", _I)
TURN_DETAIL = re.compile(r"\b(mano|carte|carta|creature|creatura|corsia|corsie|rango|ranghi|rank|seme|semi)\b", _I)
WHOLE_GAME = re.compile(r"\b(partita|partite|serie|turni|in totale|vinto|perso|pareggiato|risultato|alla fine|finita|"
                        r"migliore|più danni)\b", _I)
# «con che mano ho vinto all'ultimo turno?»
LAST_TURN = re.compile(r"\b(ultimo|l'ultimo) turno\b|\bturno finale\b", _I)


def keeps_turn(q: str) -> bool:
    """Does a follow-up with no turn of its own stay on the turn the conversation is about?"""
    return bool(THAT_TURN.search(q) or ((TURN_DETAIL.search(q) or BOARD.search(q)) and not WHOLE_GAME.search(q)
                                        and not LAST_TURN.search(q)))


EXPLAIN = re.compile(r"\b(spiegami|riassumi|raccontami|analizza) (la|questa|quella|l'ultima|la mia|il mio)"
                     r"( ultima)? (partita|serie|replay)\b", _I)
LIST = re.compile(r"\b(le mie|mie|ultime)( \d+)? (partite|serie|classificate|sfide)\b|\bche partite ho\b|"
                  r"\bquante (partite|serie|classificate|sfide|vittorie|sconfitte)\b[^?]{0,30}\b(ho|abbiamo)\b|"
                  r"\bho mai (battuto|vinto|perso)\b|"
                  r"\b(il mio )?(storico|bilancio|record)\b", _I)
COLLECTION = re.compile(r"\b(le mie|delle mie|mie|dei miei|miei) (carte|creature|magie|equipaggiamenti)\b|"
                        r"\b(la mia|mia) collezione\b|\bcarte (che ho|che possiedo)\b|\b(possiedo|ho) (carte|creature)\b"
                        r"(?! (distrutt|mort))", _I)
TURN = re.compile(r"\bturn[oi]\s*(?:n\.?\s*|numero\s*|#\s*)?(\d{1,3})\b|\b(\d{1,3})\s*[°º]\s*turno\b", _I)
# «nel quinto turno»
ORDINAL_TURN = re.compile(r"\b(primo|secondo|terzo|quarto|quinto|sesto|settimo|ottavo|nono|decimo|undicesimo|"
                          r"dodicesimo|tredicesimo|quattordicesimo|quindicesimo)\s+turno\b", _I)
ORDINAL_WORDS = {w: i + 1 for i, w in enumerate((
    "primo secondo terzo quarto quinto sesto settimo ottavo nono decimo undicesimo dodicesimo tredicesimo "
    "quattordicesimo quindicesimo").split())}
# «perché il mio Scudo non ha funzionato?», «la mia sinergia non si è attivata»: about the player's own game
DID_NOT_WORK = re.compile(r"\bnon (ha|hanno) funzionat[oa]\b|\bnon si (è|e) attivat[ao]\b|\bnon (è|e) servit[oa]\b|"
                          # «il mio asso non ha fatto niente?» (routing sweep, 2026-12-07: it got silence)
                          r"\bnon (ha|hanno) fatto (niente|nulla|danni|danno)\b", _I)
OWN = re.compile(r"\b(mio|mia|miei|mie)\b", _I)
# a turn and a word that asks for it: «turno 5??», «porca miseria il turno 5, spiegami», «turn 5 explain pls»
# a rule asked in the present («cosa succede al turno 50?», «what happens on turn 3 if…»): never a short game question
PRESENT = re.compile(r"\b(succede|succedono|accade|accadono|funziona|funzionano|si fa|dura|durano|vale|valgono|"
                     r"serve|servono|bisogna|si calcola|si vince|si perde|può|possono|"
                     # a rule in general, not the game: «quante carte deve avere un mazzo?», «c'è un limite di
                     # turni?» (with a game linked they got the replay and no rule, and a model said 52 cards and
                     # no turn limit: a test on the site, 2026-12-08)
                     r"deve|devono|esiste|esistono|massimo|minimo|limite|limiti)\b|"
                     r"\b(un|il|nel|ogni) mazzo\b|"
                     r"\bse\b.{0,30}\b(ho|hai|ha)\b", _I)
ASK_TURN = re.compile(r"\b(spiegami|spiega|dimmi|raccontami|perch[eé])\b", _I)


def turn_of(q: str) -> int | None:
    if m := TURN.search(q):
        return int(next(g for g in m.groups() if g))
    if m := ORDINAL_TURN.search(q):
        return ORDINAL_WORDS[m.group(1).lower()]
    return None
GAME = re.compile(r"\b(prima|seconda|terza) partita\b|\bpartita (?:n\.?\s*|numero\s*)?([123])\b", _I)
ORDINALS = {"prima": 1, "seconda": 2, "terza": 3}


@dataclass(frozen=True)
class PlayerQuestion:
    kind: str                    # game | list | collection
    turn: int | None = None
    game: int | None = None
    last_turn: bool = False      # «all'ultimo turno»: the game's last turn


def read(question: str, linked: bool = False) -> PlayerQuestion | None:
    """What the question asks of the player's own data, or None for a rules question."""
    q = question.strip()
    # «Quale delle mie carte ha fatto più danni nell'ultima partita?» is about a game, not the collection
    turn = turn_of(q)
    on_board = linked and bool(BOARD.search(q)) and not PRESENT.search(q)
    if COLLECTION.search(q) and not (PAST_FIRST.search(q) or DIED.search(q) or turn is not None or GAME_WORD.search(q)
                                     or on_board):
        return PlayerQuestion("collection")
    if LIST.search(q) and turn is None:
        return PlayerQuestion("list")
    g = GAME.search(q)
    game = (ORDINALS[g.group(1).lower()] if g.group(1) else int(g.group(2))) if g else None
    from .select import read as reference
    ref = reference(q)
    mine = bool(PAST_FIRST.search(q) or OPPONENT.search(q) or MINE_GAME.search(q) or EXPLAIN.search(q)
                or HOW_WENT.search(q) or WHAT_HAPPENED.search(q)
                # «chi aveva Tris nella partita 2?», «chi ha avuto Tris contro pc_a…?»: a game named by number or
                # opponent (agent test, 2026-12-07), or a recent one
                or (WHO_DID.search(q) and (RECENT.search(q) or game is not None or ref.opponent))
                or (WAS.search(q) and PERSONAL.search(q))
                or (DID_NOT_WORK.search(q) and OWN.search(q))
                # short: «turno 5??», «chi ha vinto?»
                or (not PRESENT.search(q) and (
                    (len(q.split()) <= 4 and (turn is not None or WHO_DID.search(q) is not None))
                    or (turn is not None and ASK_TURN.search(q) is not None))))
    if not mine and ref.says_anything:
        named = bool(ref.series_id or ref.code)
        mine = named or bool((ref.opponent or ref.kind or ref.skip or ref.outcome or ref.faction or ref.game)
                             and GAME_WORD.search(q) and PERSONAL.search(q))
    in_game = linked and bool(turn is not None or DIED.search(q) or PAST_EVENT.search(q) or game or on_board
                              or THAT_TURN.search(q) or (LAST_TURN.search(q) and not PRESENT.search(q))
                              or WHO_DID.search(q)
                              # a short follow-up about the game in the conversation: «tot turni? mano migliore?»,
                              # «quanto gli è rimasto alla fine??», «e quei danni sono veri?» (agent test, 2026-12-07)
                              or (len(q.split()) <= 9 and LINKED_ASK.search(q) is not None and not PRESENT.search(q)))
    past_turn = turn is not None and not PRESENT.search(q) and bool(PAST_EVENT.search(q) or DIED.search(q))
    if mine or in_game or past_turn:
        return PlayerQuestion("game", turn, game,
                              turn is None and bool(LAST_TURN.search(q)) and not PRESENT.search(q))
    return None
