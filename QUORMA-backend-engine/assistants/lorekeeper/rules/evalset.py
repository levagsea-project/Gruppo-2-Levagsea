"""Retrieval eval for the rules (eval/rules_questions.yaml): does a top-k result match what the question needs.
No model involved."""
from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path

import yaml

from ..core.text import fold
from .index import RulesEngine

DEFAULT_FILE = Path(__file__).resolve().parents[2] / "eval" / "rules_questions.yaml"
DEFAULT_K = 4


@dataclass
class Outcome:
    q: str
    ok: bool
    got: list[str]
    want: str


def _passes(case: dict, engine: RulesEngine, k: int) -> tuple[bool, list[str]]:
    s = engine.search(case["q"], k=k)
    got = [h.doc.id for h in s.hits] + [f"card:{c.name}" for c in s.cards]
    if case.get("silence"):
        return not s.hits and not s.cards, got
    if case.get("card"):
        want = fold(case["card"])
        if any(want in fold(c.name) for c in s.cards):
            return True, got
    if any(h.doc.id in case.get("id", []) for h in s.hits):
        return True, got
    if case.get("kind") and any(h.doc.kind == case["kind"] for h in s.hits):
        return True, got
    if case.get("text"):
        pat = re.compile(case["text"], re.I)
        if any(h.doc.kind == "regola" and pat.search(h.doc.text) for h in s.hits):
            return True, got
    return False, got


def run(engine: RulesEngine, path: Path = DEFAULT_FILE, k: int = DEFAULT_K) -> list[Outcome]:
    cases = yaml.safe_load(path.read_text(encoding="utf-8"))["questions"]
    out = []
    for c in cases:
        ok, got = _passes(c, engine, k)
        want = " | ".join(f"{key}: {c[key]}" for key in ("text", "id", "kind", "card", "silence") if key in c)
        out.append(Outcome(c["q"], ok, got, want))
    return out


def report(outcomes: list[Outcome]) -> str:
    lines = [f"[{'ok' if o.ok else 'FAIL'}] {o.q}" + ("" if o.ok else f"\n       want {o.want}\n       got  {o.got}")
             for o in outcomes]
    lines.append(f"rules eval: {sum(o.ok for o in outcomes)}/{len(outcomes)} passed")
    return "\n".join(lines)
