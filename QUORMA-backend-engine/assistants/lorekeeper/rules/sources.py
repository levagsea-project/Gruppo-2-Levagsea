"""What the rules pack is built from, read once by `python -m lorekeeper rules-pack` (never by the server).

`root` is the QUORMA-backend-engine checkout: the ruleset in `docs/rules/` and the game data in `data/`. `extra` is
this folder's `rules_data/` (the balance whitelist). `export` is the ability texts written by the frontend's composer
(`web/scripts/export-ability-texts.mjs`, into `.cache/`). Every file read is fingerprinted, so a pack can tell when
the repository moved on without it.
"""
from __future__ import annotations

import hashlib
import json
import re
import subprocess
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path

import yaml

_VERSION = re.compile(r"regolamento-v(.+)\.md$")
DATA_FILES = ("keyword", "evolutions", "synergies", "balance", "subfactions", "vocab", "ranks")
QUORMA_FILES = ("src/lib/abilities.ts", "src/lib/abilityEffects.ts")


def version_key(v: str) -> tuple:
    """1.0-alpha < 1.0 < 1.1 < 2.0 (a pre-release sorts before its release, as in docs/rules/VERSIONING.md)."""
    main, _, pre = v.partition("-")
    nums = tuple(int(n) if n.isdigit() else 0 for n in main.split("."))
    return nums, (0, pre) if pre else (1, "")


def pick_ruleset(rules_dir: Path, override: str | None = None) -> Path:
    if override:
        return Path(override)
    found = [(version_key(m.group(1)), p) for p in rules_dir.glob("regolamento-v*.md") if (m := _VERSION.search(p.name))]
    if not found:
        raise FileNotFoundError(f"no regolamento-v*.md in {rules_dir}")
    return max(found)[1]


def sha256(path: Path) -> str:
    """Of the text with LF line ends, so a Windows checkout and a Linux one give the same fingerprint."""
    return hashlib.sha256(path.read_bytes().replace(b"\r\n", b"\n")).hexdigest()


def _git_date(root: Path, *paths: str) -> str | None:
    """The date of the last commit that touched these paths, or None without git."""
    try:
        out = subprocess.run(["git", "-C", str(root), "log", "-1", "--format=%cs", "--", *paths],
                             capture_output=True, text=True, timeout=5)
    except (OSError, subprocess.SubprocessError):
        return None
    return out.stdout.strip() or None


@dataclass
class Sources:
    root: Path
    ruleset_file: Path
    ruleset_version: str
    ruleset: str
    data: dict[str, dict]              # DATA_FILES by name
    sets: dict[str, dict]              # "BASE" -> the set file
    labels: dict[str, str]             # data/labels/it.json
    whitelist: list[str]
    abilities: dict | None             # the ability export, None when missing
    data_date: str
    inputs: dict[str, str] = field(default_factory=dict)        # every file read -> sha256, recorded in the pack
    export_inputs: dict[str, str] = field(default_factory=dict)  # what the ability export depends on -> sha256

    @property
    def stamp(self) -> str:
        """What every answer says it comes from."""
        return f"regolamento v{self.ruleset_version}, dati del {self.data_date}"


def current_hashes(root: Path, extra: Path, names: list[str]) -> dict[str, str]:
    """The fingerprint of these inputs as they are now: paths relative to root, `Quorma/…` beside it, `rules_data/…`
    in `extra`. A file that does not exist here is left out (a checkout without the frontend)."""
    out = {}
    for n in names:
        if n.startswith("Quorma/"):
            p = root.parent / n
        elif n.startswith("rules_data/"):
            p = extra / n.split("/", 1)[1]
        else:
            p = root / n
        if p.is_file():
            out[n] = sha256(p)
    return out


def load(root: Path, extra: Path, export: Path, ruleset_override: str | None = None) -> Sources:
    rules_dir = root / "docs" / "rules"
    ruleset_file = pick_ruleset(rules_dir, ruleset_override)
    m = _VERSION.search(ruleset_file.name)
    read_json = lambda p: json.loads(p.read_text(encoding="utf-8"))
    data = {n: read_json(root / "data" / f"{n}.json") for n in DATA_FILES}
    set_files = sorted((root / "data" / "sets").glob("*.json"))
    sets = {p.stem: read_json(p) for p in set_files}
    labels_file = root / "data" / "labels" / "it.json"
    whitelist_file = extra / "balance-whitelist.yaml"
    whitelist = yaml.safe_load(whitelist_file.read_text(encoding="utf-8")) or {}
    rel = lambda p: p.resolve().relative_to(root.resolve()).as_posix()
    read = [ruleset_file, *(root / "data" / f"{n}.json" for n in DATA_FILES), *set_files]
    if labels_file.is_file():
        read.append(labels_file)
    inputs = {rel(p): sha256(p) for p in read}
    inputs["rules_data/balance-whitelist.yaml"] = sha256(whitelist_file)
    export_names = ["data/keyword.json", "data/evolutions.json", "data/balance.json", "data/vocab.json",
                    *(f"data/sets/{p.name}" for p in set_files), *(f"Quorma/{f}" for f in QUORMA_FILES)]
    data_date = _git_date(root, "data", "docs/rules") or date.fromtimestamp(max(p.stat().st_mtime for p in read)).isoformat()
    return Sources(
        root=root, ruleset_file=ruleset_file, ruleset_version=m.group(1) if m else "?",
        ruleset=ruleset_file.read_text(encoding="utf-8"), data=data, sets=sets,
        labels=read_json(labels_file) if labels_file.is_file() else {},
        whitelist=list(whitelist.get("allowed", [])),
        abilities=read_json(export) if export.is_file() else None,
        data_date=data_date, inputs=inputs, export_inputs=current_hashes(root, extra, export_names),
    )
