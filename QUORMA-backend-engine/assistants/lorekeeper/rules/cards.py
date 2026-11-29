"""Cards are looked up, not searched as text: exact data by name, part of the name, or id.

`card_entries` runs when the pack is built: names from the set's texts, the vocabulary shown (faction, subfaction,
suit, kind, tier names) from data/labels/it.json, the tier of a rank from data/ranks.json, the ability texts from the
reader (abilities.py), all rendered into a sheet. `CardLookup` runs in the server, on the pack's entries.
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
def card_entries(src, reader) -> list[dict]:
    """One entry per card: id, name, the names it answers to, the ids of its keywords and Evolutions (their
    glossary entries come with it), and the sheet a player's model reads."""
    labels = src.labels
    label = lambda kind, value: labels.get(f"game.{kind}.{value.lower()}", value.replace("_", " ").title())
    texts: dict[str, str] = {}
    for s in src.sets.values():
        texts.update(s.get("texts", {}).get("it", {}))
    faction_of = {k.upper(): v.get("faction", "") for k, v in src.data["subfactions"].get("subfactions", {}).items()}
    tier_of = {r: int(t) for t, v in src.data["ranks"].get("tiers", {}).items() for r in v.get("ranks", [])}
    out = []
    for s in src.sets.values():
        for c in s.get("cards", []):
            name = texts.get(f"card.{c['id']}.name") or str(c["id"])
            lines = [name, f"Codice: {c['id']} (non è il rango)"]
            kind = label("card_kind", c["kind"])
            if c["kind"] == "CREATURE":
                code = RANK_CODE.get(c["rank"], str(c["rank"]))
                tier = tier_of.get(code)
                rank = f"{RANK_NAME[code]} ({code})" if code in RANK_NAME else code
                lines.append(f"Tipo: {kind} · Fazione: {faction_of.get(c['subfaction'].upper(), '')}"
                             f" · Sottofazione: {label('subfaction', c['subfaction'])}")
                lines.append(f"Rango: {rank} · Seme: {label('suit', c['suit'])}"
                             + (f" · Tier: {tier} ({label('tier', f'tier_{tier}')})" if tier else ""))
                lines.append(f"ATK {c['atk']} · DEF {c['def']}")
            else:
                lines.append(f"Tipo: {kind} · Fazione: {label('faction', c.get('faction', ''))}")
            abilities = reader.card(c)
            if abilities:
                lines.append(f"Abilità ({PRECEDENCE}):")
                for a in abilities:
                    lines.append(f"- {a.name}: {a.text}{a.note()}")
                    lines += [f"  - {r.name}: {r.text}" for r in a.related]
            else:
                lines.append("Nessuna abilità.")
            out.append({"id": c["id"], "name": name, "kind": c["kind"],
                        "aliases": sorted(name_parts(name)),
                        "abilities": [a["id"] for a in c.get("abilities", []) if a.get("id")],
                        "sheet": "\n".join(lines)})
    return out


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
