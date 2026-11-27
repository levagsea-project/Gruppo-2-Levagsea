"""Terminal access to the same retrieval the MCP tools use: python -m lorekeeper query "..." """
import argparse
import json
import sys

from . import config
from .parser import format_report
from .tools import Lorekeeper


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
        from . import evalset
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


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
