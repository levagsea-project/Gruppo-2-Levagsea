"""python -m lorekeeper [serve] | query | note | mysteries | report | eval
                     | rules-pack | rules-report | rules-query | rules-rule | rules-card | rules-eval"""
import sys

CLI = {"query", "note", "mysteries", "report", "eval"}
RULES_CLI = {"rules-pack", "rules-report", "rules-query", "rules-rule", "rules-card", "rules-eval"}

if __name__ == "__main__":
    args = sys.argv[1:]
    if args and args[0] in CLI:
        from .cli import main
        sys.exit(main(args))
    if args and args[0] in RULES_CLI:
        from .cli import rules_main
        sys.exit(rules_main(args))
    from .server import main as serve
    serve(args[1:] if args and args[0] == "serve" else args)
