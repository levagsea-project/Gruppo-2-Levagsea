"""Only the listed balance.json fields leave the server (rules_data/balance-whitelist.yaml)."""
from __future__ import annotations

from typing import Any


def _walk(node: Any, parts: list[str], prefix: str, out: dict[str, Any]) -> int:
    """Adds the leaves under `parts` to `out`; returns how many keys the path matched."""
    if not parts:
        out[prefix] = node
        return 1
    if not isinstance(node, dict):
        return 0
    head, rest = parts[0], parts[1:]
    keys = [k for k in node if not k.startswith("_")] if head == "*" else ([head] if head in node else [])
    return sum(_walk(node[k], rest, f"{prefix}.{k}" if prefix else k, out) for k in keys)


def select(balance: dict, allowed: list[str]) -> tuple[dict[str, Any], list[str]]:
    """The allowed values as {"dotted.path": value}, and the errors: a path that matches nothing.

    A value that is itself a dict (a path that stops above the leaves) is kept whole only when it holds no dict,
    so a too-short path cannot send a whole design section."""
    values: dict[str, Any] = {}
    errors: list[str] = []
    for path in allowed:
        found: dict[str, Any] = {}
        if not _walk(balance, path.split("."), "", found):
            errors.append(f"balance-whitelist: «{path}» non esiste in balance.json")
            continue
        for k, v in found.items():
            if isinstance(v, dict) and any(isinstance(x, dict) for x in v.values()):
                errors.append(f"balance-whitelist: «{path}» porta a una sezione intera ({k}): elenca i campi")
                continue
            values[k] = v
    return values, errors
