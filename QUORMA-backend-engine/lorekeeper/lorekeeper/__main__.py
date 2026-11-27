"""python -m lorekeeper [serve] | query | note | mysteries | report | eval"""
import sys

CLI = {"query", "note", "mysteries", "report", "eval"}

if __name__ == "__main__":
    args = sys.argv[1:]
    if args and args[0] in CLI:
        from .cli import main
        sys.exit(main(args))
    from .server import main as serve
    serve(args[1:] if args and args[0] == "serve" else args)
