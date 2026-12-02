"""Retrieval eval: hit@k and the expected branch for each question. No LLM involved."""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import yaml

from .tools import Lorekeeper

DEFAULT_FILE = Path(__file__).resolve().parents[2] / "eval" / "questions.yaml"
DEFAULT_K = 4


@dataclass
class Outcome:
    q: str
    ok: bool
    detail: str
    skipped: bool = False


def run(lk: Lorekeeper, path: Path = DEFAULT_FILE) -> list[Outcome]:
    out = []
    for item in yaml.safe_load(path.read_text(encoding="utf-8")):
        lk.limiter = type(lk.limiter)(max_calls=10**9)      # the eval is not a client
        if item.get("needs") == "embeddings" and lk.engine.vectors is None:
            out.append(Outcome(item["q"], True, "", skipped=True))     # keyword search alone cannot answer it
            continue
        res = lk.search_lore(item["q"])
        got = [n.title for n in res.notes or []]
        k = item.get("k", DEFAULT_K)
        if res.status != item["expect"]:
            out.append(Outcome(item["q"], False, f"expected {item['expect']}, got {res.status} {got}"))
            continue
        if item["expect"] == "notes":
            top = got[:k]
            missing = [t for t in item.get("titles", []) if t not in top]
            if item.get("any") and not set(item["any"]) & set(top):
                missing.append(f"one of {item['any']}")
            if missing:
                out.append(Outcome(item["q"], False, f"missing in top {k}: {missing}; got {got}"))
                continue
        out.append(Outcome(item["q"], True, ""))
    return out


def report(outcomes: list[Outcome]) -> str:
    bad = [o for o in outcomes if not o.ok]
    run_ = [o for o in outcomes if not o.skipped]
    skipped = len(outcomes) - len(run_)
    lines = [f"eval: {len(run_) - len(bad)}/{len(run_)} passed"
             + (f" ({skipped} paraphrase questions skipped: they need the embeddings)" if skipped else "")]
    lines += [f"  FAIL {o.q}\n       {o.detail}" for o in bad]
    return "\n".join(lines)
