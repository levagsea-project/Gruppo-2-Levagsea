"""SQLite FTS5 index with Italian stemming done in Python, exact title/alias boost and one-hop link expansion.

The index is derived from the vault, lives in memory and is rebuilt at startup and by /reindex. With an embedding
endpoint (embed.py), Engine.search is hybrid: keyword and vector rankings merged.
`disclosure=surface` leaves the depth tier out of the index altogether, so a hidden tier can not even influence ranking.
Under `progressive` the depth is indexed (a question about it finds the note) but only get_note sends it.
"""
from __future__ import annotations

import logging
import re
import sqlite3
import threading
import time
from dataclasses import dataclass, field
from pathlib import Path

from ..core import embed
from ..core.text import content_words, fold, stem, stem_text, words
from .parser import Doc, Vault, clean_links, parse_vault

# bm25 column weights: title, aliases, surface, depth, meta
WEIGHTS = (10.0, 8.0, 3.0, 1.0, 2.0)
EXACT_BOOST = 12.0         # the query names the note (title or alias) as a whole phrase
NEIGHBOUR_BOOST = 1.5      # linked to a note that was named exactly
MIN_COVERAGE = 0.6         # share of the query's content words that must appear in the best candidate
CANDIDATES = 25

log = logging.getLogger("lorekeeper")


def surface_text(d: Doc) -> str:
    """What the surface tier says, as plain searchable text."""
    parts = [d.definizione, d.quote, d.rivela, d.body]
    return clean_links("\n".join(p for p in parts if p))


def depth_text(d: Doc) -> str:
    return clean_links(d.lore_interna)


def meta_text(d: Doc) -> str:
    return " ".join(d.meta.values())


@dataclass
class Hit:
    doc: Doc
    score: float
    exact: bool = False
    coverage: float = 1.0      # share of the query's content words found in the note


@dataclass
class SearchResult:
    hits: list[Hit] = field(default_factory=list)
    best_coverage: float = 0.0


class Index:
    def __init__(self, vault: Vault, disclosure: str = "full"):
        if disclosure not in ("full", "progressive", "surface"):
            raise ValueError("disclosure must be 'full', 'progressive' or 'surface'")
        self.vault = vault
        self.disclosure = disclosure
        self.docs = vault.docs
        self.by_note: dict[str, list[int]] = {}
        self.lookup: dict[str, list[int]] = {}      # folded title / alias / section id -> doc positions
        self.phrases: list[tuple[tuple[str, ...], int]] = []   # (word tuple of a name, doc position)
        self.coverage_words: list[set[str]] = []
        self.db = sqlite3.connect(":memory:", check_same_thread=False)
        self.db.execute("CREATE VIRTUAL TABLE f USING fts5(title, aliases, surface, depth, meta, tokenize='unicode61')")
        for i, d in enumerate(self.docs):
            sd = depth_text(d) if disclosure != "surface" else ""
            ss = surface_text(d)
            self.db.execute("INSERT INTO f(rowid, title, aliases, surface, depth, meta) VALUES (?,?,?,?,?,?)",
                            (i, stem_text(d.id), stem_text(" ".join(d.aliases)), stem_text(ss), stem_text(sd),
                             stem_text(meta_text(d))))
            self.by_note.setdefault(d.note, []).append(i)
            names = {d.id, *d.aliases}
            for n in names:
                self.lookup.setdefault(fold(n), []).append(i)
            for n in names | {re.sub(r"^\d+\.\s*", "", d.id.split(" › ", 1)[-1])}:     # a section also answers to its bare heading
                w = tuple(content_words(n))
                if w:
                    self.phrases.append((w, i))
            self.coverage_words.append({stem(w) for w in content_words(" ".join(
                [d.id, " ".join(d.aliases), ss, sd, meta_text(d)]))})
        # a split note answers to its own name with every one of its sections
        for note, pos in self.by_note.items():
            if len(pos) > 1:
                self.lookup.setdefault(fold(note), []).extend(p for p in pos if p not in self.lookup.get(fold(note), []))
        self.out_links = vault.out_links
        self.back_links = vault.back_links

    # ------------------------------------------------------------------ lookup
    def find(self, title: str) -> list[Doc]:
        pos = self.lookup.get(fold(title), [])
        seen, out = set(), []
        for p in pos:
            if p not in seen:
                seen.add(p)
                out.append(self.docs[p])
        return out

    def note_titles(self) -> set[str]:
        return set(self.by_note)

    def neighbours(self, note: str) -> tuple[list[str], list[str]]:
        return sorted(self.out_links.get(note, ())), sorted(self.back_links.get(note, ()))

    # ------------------------------------------------------------------ search
    def search(self, query: str, k: int = 5, explored: frozenset[str] = frozenset()) -> SearchResult:
        qwords = content_words(query)
        qstems = [stem(w) for w in content_words(query)]
        if not qstems:
            return SearchResult()
        exact: set[int] = set()
        for phrase, pos in self.phrases:
            n = len(phrase)
            if any(tuple(qwords[i:i + n]) == phrase for i in range(len(qwords) - n + 1)):
                exact.add(pos)
        match = " OR ".join(f'"{s}"' for s in dict.fromkeys(qstems))
        rows = self.db.execute(
            f"SELECT rowid, bm25(f, {', '.join(map(str, WEIGHTS))}) FROM f WHERE f MATCH ? ORDER BY 2 LIMIT {CANDIDATES}",
            (match,)).fetchall()
        scores: dict[int, float] = {pos: -rank for pos, rank in rows}
        for pos in exact:
            scores.setdefault(pos, 0.0)
            scores[pos] += EXACT_BOOST
        # one hop: notes linked to a note the query names exactly
        named_notes = {self.docs[p].note for p in exact}
        for pos in list(scores):
            n = self.docs[pos].note
            if n in named_notes:
                continue
            if any(n in self.out_links.get(m, ()) or n in self.back_links.get(m, ()) for m in named_notes):
                scores[pos] += NEIGHBOUR_BOOST
        for pos in scores:
            if self.docs[pos].note in explored or self.docs[pos].id in explored:
                scores[pos] -= 0.5        # already seen: unexplored notes come first, but still reachable
        qset = set(qstems)
        cov = {pos: len(qset & self.coverage_words[pos]) / len(qset) for pos in scores}
        ranked = sorted(scores, key=lambda p: (-scores[p], self.docs[p].id))
        best = max((cov[p] for p in ranked), default=0.0)
        if not ranked or (best < MIN_COVERAGE and not exact):
            return SearchResult(best_coverage=best)
        hits = [Hit(self.docs[p], scores[p], p in exact, cov[p]) for p in ranked if cov[p] > 0][:k]
        return SearchResult(hits, best)


def embed_text(d: Doc, disclosure: str) -> str:
    """What is embedded for a note. Under `surface` the depth tier is left out, as in the keyword index."""
    parts = [d.id, " ".join(d.aliases), surface_text(d)]
    if disclosure != "surface":
        parts.append(depth_text(d))
    return "\n".join(p for p in parts if p)[:6000]


RRF_K = 60              # reciprocal rank fusion constant (the usual value)
VEC_CANDIDATES = 10


@dataclass
class Engine:
    """Holds the live index; swapped atomically on reindex.

    Keyword search is always there. With an `embedder`, vectors are built in a background thread after the keyword
    index (a first build of the whole vault takes minutes on a CPU), and search becomes hybrid once they are ready.
    """
    vault_path: Path
    disclosure: str = "full"
    index: Index | None = None
    built_at: float = 0.0
    build_seconds: float = 0.0
    embedder: "embed.Embedder | None" = None
    cache: "embed.VectorCache | None" = None
    vector_weight: float = 2.0              # vector ranking weight in the fusion (keyword = 1); measured: 2 > 1, 3 = 2
    min_vector_score: float = 0.43          # tuned for bge-m3 on the eval: 0.38 let off-world questions in (0.39-0.42)
    vectors: "embed.Vectors | None" = None
    embed_status: str = "off"               # off | building | ready | unavailable
    embed_info: dict = field(default_factory=dict)
    # Seconds between attempts when the endpoint is unreachable (the last one repeats): a host Ollama started after the
    # server, a sidecar that restarts, a model still loading. Keyword search works meanwhile. Only the server retries.
    retry_delays: tuple[float, ...] = (10.0, 30.0, 60.0, 300.0)

    def build(self, wait_vectors: bool = False) -> dict:
        t0 = time.perf_counter()
        vault = parse_vault(self.vault_path)
        idx = Index(vault, self.disclosure)
        self.build_seconds = round(time.perf_counter() - t0, 3)
        self.built_at = time.time()
        self.index, self.vectors = idx, None
        if self.embedder:
            self.embed_status = "building"
            # the terminal (wait_vectors) tries once and reports; the server keeps retrying in the background
            th = threading.Thread(target=self._build_vectors, args=(idx, not wait_vectors), daemon=True,
                                  name="lorekeeper-vectors")
            th.start()
            if wait_vectors:
                th.join()
        return vault.report

    def _build_vectors(self, idx: Index, retry: bool = False) -> None:
        embedder = self.embedder
        if embedder is None:
            return
        texts = [embed_text(d, self.disclosure) for d in idx.docs]
        attempt = 0
        while True:
            t0 = time.perf_counter()
            try:
                vecs, embedded = embed.Vectors.build(texts, embedder, self.cache or embed.VectorCache(None))
                break
            except embed.EmbedError as e:
                if self.index is not idx:    # a reindex started its own build: this one stops
                    return
                attempt += 1
                delay = self.retry_delays[min(attempt, len(self.retry_delays)) - 1] if retry and self.retry_delays \
                    else None
                self.embed_status = "unavailable"
                self.embed_info = {"error": str(e), "attempts": attempt}
                if delay is None:
                    log.warning("embeddings unavailable, keyword search only: %s", e)
                    return
                self.embed_info["retry_in_s"] = delay
                log.warning("embeddings unavailable, keyword search only; retry in %gs (attempt %d): %s",
                            delay, attempt, e)
                time.sleep(delay)
                if self.index is not idx:
                    return
        if self.index is idx:            # a reindex may have replaced the index meanwhile
            self.vectors, self.embed_status = vecs, "ready"
            self.embed_info = {"model": embedder.model, "documents": len(vecs.vecs), "embedded_now": embedded,
                               "seconds": round(time.perf_counter() - t0, 1)}
            log.info("embeddings ready: %d documents (%d embedded now) in %.1fs", len(vecs.vecs), embedded,
                     time.perf_counter() - t0)

    def search(self, query: str, k: int = 5, explored: frozenset[str] = frozenset()) -> SearchResult:
        """Keyword search, merged with vector search when the vectors are ready (reciprocal rank fusion).

        Silence needs both to agree: the keyword search finds nothing that covers the question, and no note is
        semantically close enough (min_vector_score). An exact name always ranks first.
        """
        idx, vectors, embedder = self.index, self.vectors, self.embedder
        if idx is None:
            raise RuntimeError("index not built: call build() first")
        kw = idx.search(query, k=max(k, VEC_CANDIDATES), explored=explored)
        if vectors is None or embedder is None:
            return SearchResult(kw.hits[:k], kw.best_coverage)
        try:
            qv = embedder.embed([query])[0]
        except embed.EmbedError as e:
            log.warning("query embedding failed, keyword search only: %s", e)
            return SearchResult(kw.hits[:k], kw.best_coverage)
        close = [(p, s) for p, s in vectors.top(qv, VEC_CANDIDATES) if s >= self.min_vector_score]
        pos_of = {id(d): i for i, d in enumerate(idx.docs)}
        fused: dict[int, float] = {}
        exact: set[int] = set()
        # only confident keyword hits join the fusion: a named note, or one that covers most of the question.
        # Partial matches would outrank a note that only the vectors found (measured: «Sala dei conteggi» lost)
        confident = [h for h in kw.hits if h.exact or h.coverage >= MIN_COVERAGE]
        if not confident and not close:      # neither method finds anything close: the archives say nothing
            return SearchResult(best_coverage=kw.best_coverage)
        for rank, h in enumerate(confident):
            p = pos_of[id(h.doc)]
            fused[p] = fused.get(p, 0.0) + 1 / (RRF_K + rank)
            if h.exact:
                exact.add(p)
                fused[p] += 1.0           # a named note stays first
        for rank, (p, _) in enumerate(close):
            fused[p] = fused.get(p, 0.0) + self.vector_weight / (RRF_K + rank)
        # already-read notes go after the new ones, except a named note: a follow-up about a note the player has read
        # («A quale fazione appartiene?», about «Sei Dita») must still get that note first
        seen = lambda p: p not in exact and (idx.docs[p].note in explored or idx.docs[p].id in explored)
        ranked = sorted(fused, key=lambda p: (seen(p), -fused[p], idx.docs[p].id))
        return SearchResult([Hit(idx.docs[p], fused[p], p in exact) for p in ranked[:k]], kw.best_coverage)
