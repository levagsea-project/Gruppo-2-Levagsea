#!/usr/bin/env python3
"""Exports the Italian card text of the base set into the "texts" of data/sets/BASE.json.

Usage (from the repo root): python3 tools/base-set/export_card_texts.py [<vault folder, default ../QUORMA-vault>]
Reads every card note of the vault (Cards/*.md and Cards/Magie ed Equipaggiamenti/*.md): the frontmatter "id" and
"titolo" give the key and the name, the "Testo di colore" callout gives the flavour. Cross-checks the names against
docs/cards/card-effects.json and the ids against the cards of data/sets/BASE.json (run export_cards.py first). Writes
texts.it of that file (the other languages of the file are left as they are):

  card.<id>.name, card.<id>.flavour      one pair per card of the file
  set.BASE.name, set.BASE.description

Card text is mutable and outside the snapshot hash. Italian is the fallback locale: every key is required here, other
languages (the other texts.<locale> tables of the file) may be partial. Wiki links [[a|b]] and [[a]] are flattened to plain text.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
VAULT = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT.parent / "QUORMA-vault"

SET_TEXTS = {
    "set.BASE.name": "Set base",
    "set.BASE.description": "Le 150 carte con cui comincia QUORMA: 104 creature, 26 magie e 20 equipaggiamenti, "
                            "divise tra Resistenza Umana e Potenze Artificiali.",
    # the names of the set's pack types (optional; the English ones are in texts.en, which this script leaves alone)
    "pack_type.standard.name": "Pacchetto Standard",
    "pack_type.advanced.name": "Pacchetto Avanzato",
    "pack_type.elite.name": "Pacchetto Élite",
}


def plain(s):
    s = re.sub(r"\[\[[^\]|]+\|([^\]]+)\]\]", r"\1", s)
    return re.sub(r"\[\[([^\]]+)\]\]", r"\1", s).strip()


def block(t, name):
    m = re.search(r"> \[!\w+\] " + re.escape(name) + r"[^\n]*\n((?:>.*\n?)+)", t)
    if not m:
        return ""
    return " ".join(l[2:] if l.startswith("> ") else l[1:] for l in m.group(1).rstrip("\n").split("\n")).strip()


def frontmatter(t, key):
    m = re.search(rf'^{key}:\s*"?(.*?)"?\s*$', t.split("\n---\n", 1)[0], re.M)
    return m.group(1) if m else ""


SET_FILE = ROOT / "data/sets/BASE.json"
set_doc = json.loads(SET_FILE.read_text(encoding="utf-8"))
cards = set_doc["cards"]
effects = {c["id"]: c["title"] for c in
           json.loads((ROOT / "docs/cards/card-effects.json").read_text(encoding="utf-8"))["cards"]}
wanted = [c["id"] for c in cards]

notes = {}
for folder in (VAULT / "Cards", VAULT / "Cards" / "Magie ed Equipaggiamenti"):
    for p in sorted(folder.glob("*.md")):
        t = p.read_text(encoding="utf-8").replace("\r\n", "\n")
        cid = frontmatter(t, "id")
        if not cid.startswith("BASE-"):
            continue
        if cid in notes:
            sys.exit(f"{p.name}: id {cid} already used by {notes[cid][0]}")
        notes[cid] = (p.name, frontmatter(t, "titolo"), plain(block(t, "Testo di colore")))

problems = []
for cid in wanted:
    if cid not in notes:
        problems.append(f"{cid}: no note in the vault")
        continue
    fname, title, flavour = notes[cid]
    if not title:
        problems.append(f"{cid} ({fname}): empty titolo")
    if not flavour:
        problems.append(f"{cid} ({fname}): no 'Testo di colore'")
    if effects.get(cid) != title:
        problems.append(f"{cid}: name differs, card-effects.json '{effects.get(cid)}' vs vault '{title}'")
for cid in sorted(set(notes) - set(wanted)):
    problems.append(f"{cid} ({notes[cid][0]}): in the vault but not in data/sets/BASE.json")
if problems:
    sys.exit("\n".join(problems))

out = {}
for cid in wanted:
    out[f"card.{cid}.name"] = notes[cid][1]
    out[f"card.{cid}.flavour"] = notes[cid][2]
out.update(SET_TEXTS)
set_doc.setdefault("texts", {})["it"] = out
SET_FILE.write_text(json.dumps(set_doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
print(f"{len(wanted)} cards -> texts.it of data/sets/BASE.json")
