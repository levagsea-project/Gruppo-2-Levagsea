"""Hybrid search with a fake embedder: no network, no model. The real model is measured by the eval (needs Ollama)."""
import zlib

import pytest

from lorekeeper.core import embed
from lorekeeper.lore.index import Engine
from lorekeeper.lore.tools import Lorekeeper

# a tiny "semantic space": each axis is a topic; a text points at the topics whose words it contains
TOPICS = [("vento", "aria", "brezza"), ("torre", "faro", "luce", "lanterna"), ("porta", "uscio", "varco")]


class FakeEmbedder(embed.Embedder):
    def __init__(self, fail=False):
        super().__init__("http://fake", "fake-model")
        self.calls, self.texts, self.fail = 0, [], fail

    def embed(self, texts):
        if self.fail:
            raise embed.EmbedError("down")
        self.calls += 1
        self.texts += texts
        out = []
        for t in texts:
            low = t.lower()
            v = [3.0 * sum(low.count(w) for w in ws) for ws in TOPICS] + [0.0] * 16
            for w in low.split():                       # every other word: a small, word-specific direction
                v[len(TOPICS) + zlib.crc32(w.strip("?.,«»").encode()) % 16] += 0.3
            out.append(embed._unit(v))
        return out


def make(vault, tmp_path=None, disclosure="full", **kw):
    e = Engine(vault, disclosure)
    e.embedder = kw.get("embedder") or FakeEmbedder()
    e.cache = embed.VectorCache(tmp_path / "v.sqlite" if tmp_path else None)
    e.min_vector_score = 0.5
    e.build(wait_vectors=True)
    return e


def test_paraphrase_found_by_vectors_only(mini_vault):
    e = make(mini_vault)
    assert e.embed_status == "ready"
    assert not e.index.search("lanterna spenta?").hits                 # no shared word: keyword search is silent
    assert [h.doc.id for h in e.search("lanterna spenta?").hits][0] == "Faro cieco"


def test_silence_survives_when_nothing_is_close(mini_vault):
    e = make(mini_vault)
    assert e.search("zanzibar cristallo?").hits == []


def test_exact_name_stays_first(mini_vault):
    e = make(mini_vault)
    assert e.search("Porta nascosta").hits[0].doc.id == "Porta nascosta"


def test_named_note_stays_first_when_already_explored(mini_vault):
    # a follow-up with `about` names a note the player has read: explored must not push it down
    e = make(mini_vault)
    hits = e.search("E dove porta? (Porta nascosta)", explored=frozenset({"Porta nascosta"})).hits
    assert hits[0].doc.id == "Porta nascosta"


def test_unreachable_endpoint_falls_back_to_keywords(mini_vault):
    e = make(mini_vault, embedder=FakeEmbedder(fail=True))
    assert e.embed_status == "unavailable" and e.vectors is None
    assert e.search("Gino").hits                                        # keyword search still works
    assert Lorekeeper(e).search_lore("Chi è Gino?").status == "notes"


def test_cache_embeds_only_what_changed(mini_vault, tmp_path):
    first = make(mini_vault, tmp_path)
    second = make(mini_vault, tmp_path)
    assert first.embed_info["embedded_now"] > 0 and second.embed_info["embedded_now"] == 0


def test_surface_disclosure_does_not_embed_the_depth_tier(mini_vault):
    fake = FakeEmbedder()
    make(mini_vault, disclosure="surface", embedder=fake)
    assert not any("PROFONDOZZ" in t for t in fake.texts)


def test_eval_skips_paraphrases_without_vectors(lk):
    from lorekeeper.lore import evalset
    outcomes = evalset.run(lk)
    assert any(o.skipped for o in outcomes) and "skipped" in evalset.report(outcomes)
