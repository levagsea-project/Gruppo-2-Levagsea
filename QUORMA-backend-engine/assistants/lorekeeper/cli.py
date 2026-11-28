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


def _print_issues(issues) -> None:
    for i in issues:
        print(f"  [{i.kind}] {i.message}" + (f"  ({', '.join(i.refs)})" if i.refs else ""))


def rules_main(argv: list[str]) -> int:
    """L'Arbitro from the terminal: build or check the rules pack, then search it."""
    ap = argparse.ArgumentParser(prog="lorekeeper rules")
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("rules-pack", help="build rules_data/rules-pack.it.json from the repository")
    p.add_argument("--check", action="store_true", help="only say whether the pack is current (exit 1 if not)")
    p.add_argument("--allow-mismatch", action="store_true",
                   help="write the pack even when the ruleset and the data disagree (the mismatches go inside)")
    sub.add_parser("rules-report", help="the consistency check of the repository, without writing anything")
    q = sub.add_parser("rules-query", help="search the pack")
    q.add_argument("text")
    r = sub.add_parser("rules-rule", help="one rule by number or heading, or a keyword / Evolution / synergy")
    r.add_argument("ref")
    c = sub.add_parser("rules-card", help="one card by name, part of the name or id")
    c.add_argument("name")
    sub.add_parser("rules-eval", help="retrieval eval on the pack (eval/rules_questions.yaml)")
    a = ap.parse_args(argv)

    if a.cmd in ("rules-pack", "rules-report"):
        from .rules import pack
        src = config.rules_pack_sources()
        out = config.rules_pack_path()
        if a.cmd == "rules-pack" and a.check:
            if not out.is_file():
                print(f"{out} missing: python -m lorekeeper rules-pack")
                return 1
            changed = pack.stale_inputs(json.loads(out.read_text(encoding="utf-8")), src["root"], src["extra"])
            print("rules pack: current" if not changed else "rules pack out of date, changed: " + ", ".join(changed))
            return 1 if changed else 0
        built = pack.build(**src, allow_mismatch=getattr(a, "allow_mismatch", False))
        print(built.sources.stamp if built.sources else "")
        _print_issues(built.issues)
        if a.cmd == "rules-report":
            print("consistency: ok" if not built.issues else f"{len(built.issues)} issues")
            return 1 if any(i.kind in ("error", "mismatch", "stale") for i in built.issues) else 0
        if built.pack is None:
            print("rules pack NOT written: fix the issues above (or --allow-mismatch for mismatches only)")
            return 1
        pack.write(built.pack, out)
        kinds: dict[str, int] = {}
        for d in built.pack["documents"]:
            kinds[d["kind"]] = kinds.get(d["kind"], 0) + 1
        print(f"{out}: {len(built.pack['documents'])} documents {kinds}, {len(built.pack['cards'])} cards, "
              f"{len(built.pack['open_mismatches'])} open mismatches")
        return 0

    engine = config.rules_engine()
    engine.build()
    if a.cmd == "rules-eval":
        from .rules import evalset
        outcomes = evalset.run(engine)
        print(evalset.report(outcomes))
        return 0 if all(o.ok for o in outcomes) else 1
    if a.cmd == "rules-card":
        cards = engine.card(a.name)
        for card in cards:
            print(card.sheet + "\n")
        if not cards:
            print("nessuna carta con questo nome")
        return 0 if cards else 1
    if a.cmd == "rules-query":
        result = engine.search(a.text)
        docs = [h.doc for h in result.hits]
        if result.cards:
            print("carte nominate: " + ", ".join(c.name for c in result.cards))
    else:
        docs = engine.rule(a.ref)
    for d in docs:
        print(f"\n== {d.title} [{d.kind}] ({d.source})\n{d.text}")
        for warning in engine.issues_for([d.id]):
            print(f"   ! {warning}")
    if not docs:
        print("nessuna regola trovata")
    print(f"\n({engine.stamp})")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
