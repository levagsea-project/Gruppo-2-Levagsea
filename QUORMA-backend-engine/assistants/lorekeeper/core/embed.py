"""Optional semantic search: note embeddings from an Ollama-compatible `/api/embed` endpoint, cached in SQLite.

Why: keyword search misses questions asked in other words (2/12 paraphrases found, 10/12 with bge-m3, measured on
2026-11-27). Why not ChromaDB: about 300 vectors fit in memory and a plain dot product over them takes milliseconds.

Where the model runs is a deployment choice, not code: the player's or developer's Ollama locally, the host's Ollama
from the container (host.docker.internal), an Ollama sidecar in the same ECS task, or any service with the same API.
No text generation, no keys. When the endpoint is unreachable, search stays keyword-only.
"""
from __future__ import annotations

import hashlib
import json
import logging
import math
import sqlite3
import threading
import urllib.error
import urllib.request
from array import array
from pathlib import Path

log = logging.getLogger("lorekeeper")
# Notes per request. Small, because the deployed Ollama has one CPU core: 16 long notes in one request took over the
# timeout (2026-12-05, t4g.large), and each batch is saved to the cache as soon as it is back.
BATCH = 4


class EmbedError(Exception):
    """The embedding endpoint could not be used."""


class Embedder:
    def __init__(self, url: str, model: str, timeout: float = 300.0):
        self.url, self.model, self.timeout = url.rstrip("/"), model, timeout

    def embed(self, texts: list[str]) -> list[array]:
        """Unit-length vectors, one per text."""
        out: list[array] = []
        for i in range(0, len(texts), BATCH):
            body = json.dumps({"model": self.model, "input": texts[i:i + BATCH]}).encode()
            req = urllib.request.Request(self.url + "/api/embed", data=body, headers={"Content-Type": "application/json"})
            try:
                with urllib.request.urlopen(req, timeout=self.timeout) as r:
                    vecs = json.loads(r.read())["embeddings"]
            except (urllib.error.URLError, OSError, ValueError, KeyError) as e:
                raise EmbedError(f"{self.url} ({self.model}): {e}") from e
            out.extend(_unit(v) for v in vecs)
        return out


def _unit(v: list[float]) -> array:
    n = math.sqrt(sum(x * x for x in v)) or 1.0
    return array("f", (x / n for x in v))


class VectorCache:
    """Vectors by (model, text) hash, so a rebuild re-embeds only the notes that changed. Safe to delete."""

    def __init__(self, path: Path | None):
        self.path = path
        self._lock = threading.Lock()
        if path:
            path.parent.mkdir(parents=True, exist_ok=True)
            with self._db() as db:
                db.execute("CREATE TABLE IF NOT EXISTS vec (key TEXT PRIMARY KEY, data BLOB)")

    def _db(self) -> sqlite3.Connection:
        assert self.path is not None  # callers check it first
        return sqlite3.connect(self.path)

    @staticmethod
    def key(model: str, text: str) -> str:
        return hashlib.sha256(f"{model}\0{text}".encode()).hexdigest()

    def get_many(self, keys: list[str]) -> dict[str, array]:
        if not self.path:
            return {}
        out = {}
        with self._lock, self._db() as db:
            for i in range(0, len(keys), 500):
                chunk = keys[i:i + 500]
                q = f"SELECT key, data FROM vec WHERE key IN ({','.join('?' * len(chunk))})"
                for k, data in db.execute(q, chunk):
                    a = array("f")
                    a.frombytes(data)
                    out[k] = a
        return out

    def put_many(self, items: dict[str, array]) -> None:
        if not self.path or not items:
            return
        with self._lock, self._db() as db:
            db.executemany("INSERT OR REPLACE INTO vec (key, data) VALUES (?, ?)",
                           [(k, v.tobytes()) for k, v in items.items()])


class Vectors:
    """One vector per indexed document, aligned with Index.docs."""

    def __init__(self, vecs: list[array]):
        self.vecs = vecs

    @classmethod
    def build(cls, texts: list[str], embedder: Embedder, cache: VectorCache) -> tuple["Vectors", int]:
        """The vectors, and how many texts had to be embedded (the rest came from the cache)."""
        keys = [VectorCache.key(embedder.model, t) for t in texts]
        have = cache.get_many(keys)
        missing = [i for i, k in enumerate(keys) if k not in have]
        # one batch at a time, each saved at once: a timeout or a restart halfway keeps what was already embedded
        for start in range(0, len(missing), BATCH):
            part = missing[start:start + BATCH]
            new = embedder.embed([texts[i] for i in part])
            fresh = {keys[i]: v for i, v in zip(part, new)}
            cache.put_many(fresh)
            have.update(fresh)
            if start and start % (BATCH * 25) == 0:
                log.info("embeddings: %d of %d notes embedded", start + len(part), len(missing))
        return cls([have[k] for k in keys]), len(missing)

    def top(self, q: array, k: int) -> list[tuple[int, float]]:
        """(document position, cosine similarity), best first."""
        scored = [(sum(a * b for a, b in zip(q, v)), i) for i, v in enumerate(self.vecs)]
        scored.sort(reverse=True)
        return [(i, s) for s, i in scored[:k]]
