"""The rules index the server runs: SQLite FTS5 over the documents of the rules pack (Italian stemming from
core.text), an exact boost for a named document (a keyword, an Evolution, a synergy, a rule number), and the
abilities of a named card. Keyword search only: the ruleset is small and written with the words players use.

`RulesEngine` loads `rules_data/rules-pack.it.json` and nothing else (pack.py builds it from the repository).
"""
from __future__ import annotations

import json
import re
import sqlite3
import threading
import time
from dataclasses import dataclass, field
from pathlib import Path

from ..core.text import content_words, fold, stem, stem_text, strip_accents
from .cards import Card, CardLookup
from .documents import RuleDoc

# bm25 columns: title, aliases, text. Titles weigh little: every rule of a section shares its heading, and a
# heading word («Fase di Fine Turno») would otherwise pull the whole section into a question about another.
WEIGHTS = (2.0, 8.0, 2.0)
EXACT_BOOST = 12.0
CARD_ABILITY_BOOST = 6.0        # the glossary entry of an ability of a card the question names
# The ruleset is the authority: on a generic word (spill, mazzo) its rules come before the documents derived from the
# data. A document named exactly is boosted whatever its kind.
KIND_WEIGHT = {"regola": 1.0, "parola_chiave": 0.85, "evoluzione": 0.85, "sinergia": 0.85, "valori": 0.8}
MIN_COVERAGE = 0.5              # share of the question's content words the best document must contain
CANDIDATES = 25
_REF = re.compile(r"(?:§\s*)?(\d+(?:\.\d+)*)")
# How players ask about rules, beyond the common stopwords: words that say nothing about which rule. Without them
# «Come si calcola lo spill?» finds §13.1 (calcoli) before the spill rule.
# «ce» is «c'è» typed in a rush: «ce un limite di turni?» was silence (a test on the site, 2026-12-08)
QUESTION_WORDS = frozenset(strip_accents(w) for w in """
calcola calcolano calcolo calcolare funziona funzionano funzionare succede succedono significa significano vuol dire
serve servono quante quanta posso devo dovrei avere metto mettere esattamente regola regole spiegare spieghi
ce
""".split())
# A count written as a digit also searches the word the ruleset uses: «un 4 dello stesso seme» is the hand «Quattro
# dello stesso seme», «le 2 coppie» the «Doppia coppia».
NUMBER_WORDS = {"1": "uno", "2": "due", "3": "tre", "4": "quattro", "5": "cinque",
                # and the other way: the ruleset writes «la vita a 0», players write «sotto zero»
                "zero": "0"}


def _table_headers(text: str) -> str:
    """The header cells of the tables in a rule. They name what the table answers («Attaccanti», «Moltiplicatore»)
    but appear once among many rows, so they are indexed with the aliases: «Quali carte attaccano in un Quattro dello
    stesso seme?» must find the table of attackers, not only the rules that mention the hand."""
    lines = text.splitlines()
    cells = []
    for head, sep in zip(lines, lines[1:]):
        if head.lstrip().startswith("|") and re.fullmatch(r"\s*\|[\s|:-]+\|\s*", sep):
            cells += [c.strip() for c in head.strip().strip("|").split("|")]
    return " ".join(c for c in cells if c)


def _edits(a: str, b: str, limit: int) -> int:
    """Edit distance with transpositions (optimal string alignment), or limit + 1 once it is over the limit."""
    if abs(len(a) - len(b)) > limit:
        return limit + 1
    prev2, prev = [], list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i] + [0] * len(b)
        for j, cb in enumerate(b, 1):
            cur[j] = min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb))
            if i > 1 and j > 1 and ca == b[j - 2] and a[i - 2] == cb:
                cur[j] = min(cur[j], prev2[j - 2] + 1)
        if min(cur) > limit:
            return limit + 1
        prev2, prev = prev, cur
    return prev[-1]


def _words(query: str) -> list[str]:
    return [w for w in content_words(query) if w not in QUESTION_WORDS]


def _key(s: str) -> str:
    return strip_accents(fold(s))


@dataclass
class Hit:
    doc: RuleDoc
    score: float
    exact: bool = False


@dataclass
class RulesSearch:
    hits: list[Hit] = field(default_factory=list)
    cards: list[Card] = field(default_factory=list)
    best_coverage: float = 0.0


class RulesIndex:
    def __init__(self, docs: list[RuleDoc], cards: CardLookup):
        self.docs, self.cards = docs, cards
        self.by_id = {d.id: i for i, d in enumerate(docs)}
        self.lookup: dict[str, list[int]] = {}
        self.phrases: list[tuple[tuple[str, ...], int]] = []
        self.coverage: list[set[str]] = []
        self.db = sqlite3.connect(":memory:", check_same_thread=False)
        self.db.execute("CREATE VIRTUAL TABLE f USING fts5(title, aliases, text, tokenize='unicode61')")
        for i, d in enumerate(docs):
            self.db.execute("INSERT INTO f(rowid, title, aliases, text) VALUES (?,?,?,?)",
                            (i, stem_text(d.title), stem_text(" ".join([*self._searchable(d.aliases), _table_headers(d.text)])),
                             stem_text(d.text)))
            names = {d.title, *d.aliases}
            for n in names:
                self.lookup.setdefault(_key(n), []).append(i)
            if d.kind in ("parola_chiave", "evoluzione", "sinergia"):     # rule titles are headings: no phrase boost
                for n in names:
                    w = tuple(content_words(n))
                    if w:
                        self.phrases.append((w, i))
            self.coverage.append({stem(w) for w in content_words(f"{d.title} {' '.join(d.aliases)} {d.text}")})
        # Typos (correct): a word is known when the pack has it or its stem anywhere («partite», «gioca», «superare»
        # are real words, never corrected); an unknown word is corrected only to a name: a card's name or alias, a
        # document's title or alias (keywords, Evolutions, synergies, rule headings such as «Mazzo», «Spill»). With
        # every word of the rule text as a target, «oggi» became «ogni» and «accaduto» «accanto».
        text_words = {w for d in docs for w in content_words(f"{d.title} {' '.join(d.aliases)} {d.text}")}
        names = {w for d in docs for w in content_words(f"{d.title} {' '.join(d.aliases)}")}
        names |= {w for phrase, _ in cards.phrases for w in phrase}
        self.vocab = frozenset(text_words | names)
        self.vocab_stems = frozenset(stem(w) for w in self.vocab)
        self.by_letter: dict[str, list[str]] = {}
        for w in sorted(names):
            if len(w) >= 4 and not w.isdigit():
                self.by_letter.setdefault(w[0], []).append(w)
        # what a silence suggests («Forse intendevi …?»): the names a word belongs to, as the player reads them
        self.owners: dict[str, list[str]] = {}
        shown = [d.title for d in docs if d.kind in ("parola_chiave", "evoluzione", "sinergia")]
        shown += [c.name for c in cards.by_id.values()]
        for title in shown:
            for w in content_words(title):
                if len(w) >= 4 and title not in self.owners.setdefault(w, []):
                    self.owners[w].append(title)

    def correct(self, query: str) -> str:
        """The question with its typos fixed: «Cosa fa Scuddo?» → «cosa fa scudo?». Only a word of 4 letters or more
        that the pack does not contain anywhere, not even its stem, and only to the one name that is closest: same
        first letter, one edit away (two from 7 letters), and no other name as close. A question with no unknown word
        is returned as it is, so what passes today cannot change; a word near two names is left alone (2026-12-07)."""
        out = query
        for w in dict.fromkeys(_words(query)):
            if len(w) < 4 or w.isdigit() or w in self.vocab or stem(w) in self.vocab_stems:
                continue
            limit = 1 if len(w) <= 6 else 2
            best, ties = limit + 1, []
            for cand in self.by_letter.get(w[0], ()):
                d = _edits(w, cand, limit)
                if d < best:
                    best, ties = d, [cand]
                elif d == best and d <= limit:
                    ties.append(cand)
            if best <= limit and len(ties) == 1:
                out = re.sub(r"(?<!\w)" + re.escape(w) + r"(?!\w)", ties[0], strip_accents(fold(out)))
        return out

    def suggest(self, query: str, limit: int = 3) -> list[str]:
        """For a silence: the keywords, Evolutions, synergies and cards whose name is close to a word of the question
        the pack does not know. Looser than correct(): one edit up to 5 letters, two up to 7, three from 8, ties kept;
        closest first. Nothing when every word is known (2026-12-07)."""
        found: list[tuple[int, str]] = []
        for w in dict.fromkeys(_words(query)):
            if len(w) < 4 or w.isdigit() or w in self.vocab or stem(w) in self.vocab_stems:
                continue
            # one edit up to 5 letters: with two, «vento» suggested «Recita verso l'alto»
            reach = 1 if len(w) <= 5 else (2 if len(w) <= 7 else 3)
            for cand in self.by_letter.get(w[0], ()):
                d = _edits(w, cand, reach)
                if d <= reach:
                    found += [(d, title) for title in self.owners.get(cand, [])]
        out: list[str] = []
        for _, title in sorted(found):
            if title not in out:
                out.append(title)
        return out[:limit]

    @staticmethod
    def _searchable(aliases: list[str]) -> list[str]:
        """The aliases that go into the text index. A rule number («7.4») is found by the exact lookup only: indexed,
        it split into «7» and «4», and a «4» in a question pulled §7.4 and §9.4."""
        return [a for a in aliases if not _REF.fullmatch(a.strip())]

    def search(self, query: str, k: int = 4, explored: frozenset[str] = frozenset()) -> RulesSearch:
        query = self.correct(query)
        named = self.cards.named_in(query)
        qwords = _words(query)
        if named:             # the card's own name is not a rule word: «la pietra che resta» must not find «resta»
            name_words = {w for c in named for part in c.aliases for w in content_words(part)}
            qwords = [w for w in qwords if w not in name_words]
        # one group per question word: its stem, and for a digit the stem of the number word too
        groups = list(dict.fromkeys(
            (stem(w), *((stem(NUMBER_WORDS[w]),) if w in NUMBER_WORDS else ())) for w in qwords))
        if not groups:
            return RulesSearch(self._card_hits(named), named)
        exact: set[int] = set()
        for phrase, pos in self.phrases:
            n = len(phrase)
            if any(tuple(qwords[i:i + n]) == phrase for i in range(len(qwords) - n + 1)):
                exact.add(pos)
        for m in _REF.finditer(query):           # «Cosa dice la 7.8?», «§9.6»
            if "." in m.group(1) or "§" in m.group(0):
                exact.update(self.lookup.get(_key(m.group(1)), []))
        match = " OR ".join(f'"{s}"' for g in groups for s in g)
        rows = self.db.execute(
            f"SELECT rowid, bm25(f, {', '.join(map(str, WEIGHTS))}) FROM f WHERE f MATCH ? ORDER BY 2 LIMIT {CANDIDATES}",
            (match,)).fetchall()
        scores: dict[int, float] = {pos: -rank * KIND_WEIGHT.get(self.docs[pos].kind, 1.0) for pos, rank in rows}
        for pos in exact:
            scores[pos] = scores.get(pos, 0.0) + EXACT_BOOST
        # a named card brings the glossary entries of its keywords and Evolutions
        for card in named:
            for aid in card.abilities:
                pos = self.by_id.get(aid)
                if pos is not None:
                    scores[pos] = scores.get(pos, 0.0) + CARD_ABILITY_BOOST
        for pos in scores:
            if self.docs[pos].id in explored:
                scores[pos] -= 0.5
        cov = {p: sum(1 for g in groups if self.coverage[p].intersection(g)) / len(groups) for p in scores}
        best = max(cov.values(), default=0.0)
        if not scores or (best < MIN_COVERAGE and not exact and not named):
            return RulesSearch(cards=named, best_coverage=best)
        ranked = sorted(scores, key=lambda p: (-scores[p], self.docs[p].id))
        keep = lambda p: p in exact or cov[p] > 0 or any(self.docs[p].id in c.abilities for c in named)
        return RulesSearch([Hit(self.docs[p], scores[p], p in exact) for p in ranked if keep(p)][:k], named, best)

    def _card_hits(self, named: list[Card]) -> list[Hit]:
        ids = [a for c in named for a in c.abilities if a in self.by_id]
        return [Hit(self.docs[self.by_id[i]], CARD_ABILITY_BOOST) for i in dict.fromkeys(ids)]

    def rule(self, ref: str) -> list[RuleDoc]:
        """One rule by number («7.8», «§7.8»), every rule of a section («7», «Fase di Valutazione»), or a keyword,
        Evolution or synergy by name or id."""
        r = ref.strip()
        m = _REF.fullmatch(r)
        if m:
            n = m.group(1)
            # A section's own text (its «In breve») comes first, then its rules: «7» is the whole section.
            hit = [d for d in self.docs if d.ref == n]
            return hit + [d for d in self.docs if d.ref and d.ref.startswith(n + ".")]
        k = _key(r)
        hit = [self.docs[i] for i in dict.fromkeys(self.lookup.get(k, []))]
        if hit:
            return hit
        return [d for d in self.docs if d.kind == "regola" and d.section
                and _key(d.section.split(". ", 1)[-1]) == k]


@dataclass
class RulesEngine:
    pack_path: Path
    index: RulesIndex | None = None
    pack: dict = field(default_factory=dict)
    loaded_at: float = 0.0
    load_seconds: float = 0.0
    _lock: threading.Lock = field(default_factory=threading.Lock, repr=False)

    def build(self) -> dict:
        """(Re)load the pack. A missing pack is an error with the command that makes it."""
        t0 = time.perf_counter()
        if not self.pack_path.is_file():
            raise FileNotFoundError(f"{self.pack_path} missing: python -m lorekeeper rules-pack")
        pack = json.loads(self.pack_path.read_text(encoding="utf-8"))
        docs = [RuleDoc(**d) for d in pack["documents"]]
        idx = RulesIndex(docs, CardLookup(pack["cards"]))
        with self._lock:          # swapped whole: a search never sees half an index
            self.pack, self.index = pack, idx
            self.load_seconds = round(time.perf_counter() - t0, 3)
            self.loaded_at = time.time()
        return self.report()

    @property
    def golden(self) -> str:
        return self.pack.get("golden_rules", "")

    @property
    def stamp(self) -> str:
        return self.pack.get("stamp", "")

    def report(self) -> dict:
        idx = self.index
        if idx is None:
            return {}
        kinds: dict[str, int] = {}
        for d in idx.docs:
            kinds[d.kind] = kinds.get(d.kind, 0) + 1
        return {"stamp": self.stamp, "pack": self.pack_path.name, "docs": len(idx.docs), "kinds": kinds,
                "cards": len(idx.cards.by_id), "load_seconds": self.load_seconds}

    def _idx(self) -> RulesIndex:
        if self.index is None:
            raise RuntimeError("rules pack not loaded: call build() first")
        return self.index

    def search(self, query: str, k: int = 4, explored: frozenset[str] = frozenset()) -> RulesSearch:
        return self._idx().search(query, k, explored)

    def rule(self, ref: str) -> list[RuleDoc]:
        return self._idx().rule(ref)

    def card(self, name: str) -> list[Card]:
        return self._idx().cards.find(name)
