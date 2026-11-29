"""Cards are looked up, not searched as text: exact data by name, part of the name, or id.

`card_entries` runs when the pack is built, on the backend's catalogue of released cards: its names, its labels for the
vocabulary shown (faction, subfaction, suit, kind, tier names) and its resolved abilities, rendered into a sheet.
`CardLookup` runs in the server, on the pack's entries.
"""
from __future__ import annotations

import re
from dataclasses import dataclass

from ..core.text import content_words, fold, strip_accents

RANK_CODE = {1: "A", 11: "J", 12: "Q", 13: "K"}
RANK_NAME = {"A": "Asso", "J": "Jack", "Q": "Queen", "K": "King"}      # the ruleset's names (3.2.1)
PRECEDENCE = "testo della carta: ha la precedenza sul regolamento"


def key(s: str) -> str:
    return strip_accents(fold(s))


def name_parts(name: str) -> set[str]:
    """«Berenice «Tutti i Nomi»» answers to the whole name, «Berenice» and «Tutti i Nomi»; «Dario, Chi Tace i Nomi»
    also to «Dario»."""
    parts = {name}
    parts.update(re.findall(r"«([^»]+)»", name))
    before = re.split(r"\s*«", name)[0].strip()
    if before:
        parts.add(before)
    if "," in name:
        parts.add(name.split(",")[0].strip())
    return {p for p in parts if len(p) > 1}


# ---------------------------------------------------------------------------------------------- pack time
def card_entries(gt) -> list[dict]:
    """One entry per card: id, name, the names it answers to, the ids of its keywords and Evolutions (their glossary
    entries come with it), and the sheet a player's model reads. Every field comes from the backend's catalogue: the
    vocabulary shown (faction, subfaction, suit, kind, tier names) from its labels, the abilities as it resolved them."""
    label = lambda kind, value: gt.labels.get(f"game.{kind}.{value.lower()}", value.replace("_", " ").title())
    out = []
    for c in gt.cards:
        name = c["name"] or str(c["cardCode"])
        lines = [name, f"Codice: {c['cardCode']} (non è il rango)"]
        kind = label("card_kind", c["kind"])
        if c["kind"] == "CREATURE":
            code = RANK_CODE.get(c["rank"], str(c["rank"]))
            tier = int(c["tier"].split("_")[1]) if c.get("tier") else None
            rank = f"{RANK_NAME[code]} ({code})" if code in RANK_NAME else code
            lines.append(f"Tipo: {kind} · Fazione: {label('faction', c['faction'])}"
                         f" · Sottofazione: {label('subfaction', c['subfaction'])}")
            lines.append(f"Rango: {rank} · Seme: {label('suit', c['suit'])}"
                         + (f" · Tier: {tier} ({label('tier', f'tier_{tier}')})" if tier else ""))
            lines.append(f"ATK {c['atk']} · DEF {c['def']}")
        else:
            lines.append(f"Tipo: {kind} · Fazione: {label('faction', c['faction'])}")
        shown = [a for a in (_ability(gt, a) for a in c["abilities"]) if a]
        if shown:
            lines.append(f"Abilità ({PRECEDENCE}):")
            for a, related in shown:
                lines.append(f"- {a}")
                lines += [f"  - {r}" for r in related]
        else:
            lines.append("Nessuna abilità.")
        out.append({"id": c["cardCode"], "name": name, "kind": c["kind"],
                    "aliases": sorted(name_parts(name)),
                    "abilities": [a["id"] for a in c["abilities"] if a.get("id")],
                    "sheet": "\n".join(lines)})
    return out


def _ability(gt, a: dict):
    """«name: text» of an ability as the card shows it, with the same for what it grants or removes; None when the
    backend has no sentence for it."""
    if a["kind"] == "written":
        if not a["text"]:
            return None
        head = f"{gt.label(a['nameKey'])}: {a['text']}"
    else:
        head = f"{gt.label(a['nameKey'], a['values'])}: {gt.label(a['textKey'], a['values'])}"
    related = [f"{gt.label(r['nameKey'], r['values'])}: {gt.label(r['textKey'], r['values'])}" for r in a.get("related", [])]
    return head, related


# ---------------------------------------------------------------------------------------------- runtime
@dataclass
class Card:
    id: str
    name: str
    kind: str
    aliases: list[str]
    abilities: list[str]      # keyword and Evolution ids
    sheet: str


class CardLookup:
    def __init__(self, entries: list[dict]):
        self.by_id = {e["id"]: Card(**e) for e in entries}
        self.lookup: dict[str, list[str]] = {}
        self.phrases: list[tuple[tuple[str, ...], str]] = []
        for c in self.by_id.values():
            for part in {*c.aliases, c.id}:
                ids = self.lookup.setdefault(key(part), [])
                if c.id not in ids:
                    ids.append(c.id)
                w = tuple(content_words(part))
                if w and part != c.id:
                    self.phrases.append((w, c.id))

    def find(self, name: str) -> list[Card]:
        return [self.by_id[i] for i in self.lookup.get(key(name), [])]

    def named_in(self, query: str) -> list[Card]:
        """The cards whose whole name, or a part of it, appears in the question as a phrase. Only the longest match
        counts, so «Berenice» inside «Berenice «Tutti i Nomi»» is not a second card."""
        words = content_words(query)
        found: list[tuple[int, str]] = []
        for phrase, cid in self.phrases:
            n = len(phrase)
            if any(tuple(words[i:i + n]) == phrase for i in range(len(words) - n + 1)):
                found.append((n, cid))
        best = max((n for n, _ in found), default=0)
        return [self.by_id[c] for c in dict.fromkeys(cid for n, cid in found if n == best)]
