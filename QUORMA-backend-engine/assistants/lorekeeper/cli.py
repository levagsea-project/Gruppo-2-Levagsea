"""Terminal access to the same retrieval the MCP tools use: python -m lorekeeper query "..." """
import argparse
import json
import sys

from . import config
from .lore.parser import format_report
from .lore.tools import Lorekeeper


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(prog="lorekeeper query")
    sub = ap.add_subparsers(dest="cmd", required=True)
    q = sub.add_parser("query", help="search_lore")
    q.add_argument("text")
    q.add_argument("--json", action="store_true")
    g = sub.add_parser("note", help="get_note")
    g.add_argument("title")
    sub.add_parser("mysteries", help="open_mysteries")
    sub.add_parser("report", help="vault parse report")
    sub.add_parser("eval", help="retrieval eval set (eval/questions.yaml)")
    a = ap.parse_args(argv)
    engine = config.engine()
    report = engine.build(wait_vectors=True)     # the terminal waits for the vectors; the server does not
    if engine.embedder:
        print(f"search: {'hybrid' if engine.vectors else 'keyword only'} ({engine.embed_status}: {engine.embed_info})", file=sys.stderr)
    lk = Lorekeeper(engine)
    if a.cmd == "report":
        print(format_report(report))
        return 0
    if a.cmd == "eval":
        from .lore import evalset
        outcomes = evalset.run(lk)
        print(evalset.report(outcomes))
        return 0 if all(o.ok for o in outcomes) else 1
    if a.cmd == "mysteries":
        res = lk.open_mysteries()
        print(json.dumps(res.model_dump(), ensure_ascii=False, indent=2))
        return 0
    res = lk.search_lore(a.text) if a.cmd == "query" else lk.get_note(a.title)
    if getattr(a, "json", False):
        print(json.dumps(res.model_dump(), ensure_ascii=False, indent=2))
        return 0
    print(f"status: {res.status}")
    for n in res.notes or []:
        print(f"\n== {n.title} [{n.kind}] tiers={n.tiers}\n{n.text}\n   fili: {', '.join(n.threads)}")
    if res.silence or res.refusal:
        print(res.silence or res.refusal)
    return 0


def rules_main(argv: list[str]) -> int:
    """The rules index from the terminal: the report with the consistency check, searches, lookups and the eval."""
    ap = argparse.ArgumentParser(prog="lorekeeper rules")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("rules-report", help="sources, documents and the consistency check (exit 1 on errors or mismatches)")
    q = sub.add_parser("rules-query", help="search the rules")
    q.add_argument("text")
    r = sub.add_parser("rules-rule", help="one rule by number or heading, or a keyword / Evolution / synergy")
    r.add_argument("ref")
    c = sub.add_parser("rules-card", help="one card by name, part of the name or id")
    c.add_argument("name")
    sub.add_parser("rules-eval", help="retrieval eval (eval/rules_questions.yaml)")
    a = ap.parse_args(argv)
    from .rules.index import format_report
    engine = config.rules_engine()
    report = engine.build()
    if a.cmd == "rules-report":
        print(format_report(report))
        return 1 if any(i["kind"] in ("error", "mismatch") for i in report["issues"]) else 0
    if a.cmd == "rules-eval":
        from .rules import evalset
        outcomes = evalset.run(engine)
        print(evalset.report(outcomes))
        return 0 if all(o.ok for o in outcomes) else 1
    if a.cmd == "rules-card":
        cards = engine.card(a.name)
        for card in cards:
            print(engine.index.cards.render(card) + "\n")       # type: ignore[union-attr]
        if not cards:
            print("nessuna carta con questo nome")
        return 0 if cards else 1
    docs = engine.rule(a.ref) if a.cmd == "rules-rule" else [h.doc for h in engine.search(a.text).hits]
    if a.cmd == "rules-query":
        named = engine.search(a.text).cards
        if named:
            print("carte nominate: " + ", ".join(c.name for c in named))
    for d in docs:
        print(f"\n== {d.title} [{d.kind}] ({d.source})\n{d.text}")
        for warning in engine.issues_for([d.id]):
            print(f"   ! {warning}")
    if not docs:
        print("nessuna regola trovata")
    print(f"\n({engine.sources.stamp})")                         # type: ignore[union-attr]
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
