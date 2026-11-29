"""The backend's game text rendered into short Italian documents when the rules pack is built, each labelled with where
it comes from. Kinds: `regola` (a numbered rule of the ruleset), `parola_chiave`, `evoluzione`, `sinergia` (the labels
the cards use, with the values filled in), `valori` (the public balance values of the glossary).

Nothing here states a rule or a number: the backend resolved them (`backend.py`).
"""
from __future__ import annotations

import re
from dataclasses import asdict, dataclass, field
from typing import Any

from .backend import GameText

# A value in square brackets is a playtest value: the model reads «12 000 (provvisorio)».
PLACEHOLDER = re.compile(r"\[(\d[\d.,\s]*)\](%?)")


@dataclass
class RuleDoc:
    id: str                 # unique and stable: "§7.8", "K_SCUDO", "VINCOLO_3", "valori:mani"
    title: str
    kind: str
    source: str             # what the answer cites: "regolamento §7.8, v1.0-alpha"
    text: str
    aliases: list[str] = field(default_factory=list)
    ref: str | None = None  # the rule number, for §-lookups
    section: str = ""       # the top section's number and heading, for lookups by heading
    provisional: bool = False
    examples: list[str] = field(default_factory=list)   # the rule's «Esempio» blocks: for people, never for the model

    def to_dict(self) -> dict:
        return asdict(self)


def _num(v: Any) -> str:
    """1.1 -> "1,1", 12000 -> "12000": Italian decimals, no thousands separator (a dot would read as per-mille)."""
    if isinstance(v, float):
        return f"{v:g}".replace(".", ",")
    return str(v)


def _times(permille: int) -> str:
    return f"×{_num(permille / 1000)}" if permille % 1000 else f"×{permille // 1000}"


def _plain(text: str) -> str:
    """Markdown the model does not need (quotes and bold) removed, a bracketed value marked as provisional."""
    text = text.replace("> ", "").replace("**", "")
    return PLACEHOLDER.sub(lambda m: f"{m.group(1).strip()}{m.group(2)} (provvisorio)", text)


# ---------------------------------------------------------------------------------------------- the ruleset
def ruleset_docs(gt: GameText) -> tuple[list[RuleDoc], str]:
    """The numbered rules, and the text of the Regole d'Oro (attached to a search on demand)."""
    docs: list[RuleDoc] = []
    golden: list[str] = []
    v = gt.version
    sections = gt.ruleset["sections"]
    top = {s["number"]: f"{s['number']}. {s['title']}" for s in sections if s["parent"] is None}

    if gt.ruleset.get("note"):
        text = _plain(gt.ruleset["note"])
        docs.append(RuleDoc("§stato", "Stato del regolamento", "regola", f"regolamento §stato, v{v}", text,
                            ["stato", "§stato"], "stato", "Stato del regolamento", "provvisorio" in text))

    for s in sections:
        parent = top[s["parent"] or s["number"]]
        rules = list(s["rules"])
        # the «In breve» of a section is the text above its first item; a section without items has that and its own rule in one
        own = next((r for r in rules if r["number"] == s["number"]), None)
        if own:
            rules.remove(own)
        if s["summary"] or own:
            brief = f"In breve: {s['summary']}" if s["summary"] else ""
            text = _plain("\n\n".join(p for p in (brief, own["text"] if own else "") if p))
            docs.append(RuleDoc(f"§{s['number']}", f"§{s['number']} {s['title']}", "regola", f"regolamento §{s['number']}, v{v}",
                                text, [s["number"], f"§{s['number']}"], s["number"], parent, "provvisorio" in text,
                                [_plain(e) for e in (own["examples"] if own else [])]))
        for r in rules:
            ref = r["number"]
            text = _plain(r["text"])
            if ref.startswith("0."):
                n = ref.split(".", 1)[1]
                title = f"Regola d'Oro {n}"
                golden.append(f"{title}: {text}")
                aliases = [ref, f"regola d'oro {n}"]
            else:
                title = f"§{ref} {s['title']}"
                aliases = [ref, f"§{ref}"]
            docs.append(RuleDoc(f"§{ref}", title, "regola", f"regolamento §{ref}, v{v}", text, aliases, ref, parent,
                                "provvisorio" in text, [_plain(e) for e in r["examples"]]))
    return docs, "\n".join(golden)


# ---------------------------------------------------------------------------------------------- glossary
def _base_name(name: str) -> str:
    """«Scudo {x}%» is the name on a card with its value; the glossary entry is «Scudo»."""
    return re.sub(r"\s*\{\w+\}%?", "", name).strip()


def glossary_docs(gt: GameText) -> list[RuleDoc]:
    docs: list[RuleDoc] = []
    for entries, kind, label in ((gt.glossary["keywords"], "parola_chiave", "parola chiave"),
                                 (gt.glossary["evolutions"], "evoluzione", "Evoluzione")):
        for a in entries:
            name = _base_name(gt.labels[a["nameKey"]])
            lines = [f"{name}: {gt.label(a['textKey'], a['values'])}"]
            if a.get("resolutionClass"):
                c = a["resolutionClass"]
                lines.append(f"Tipo: {gt.label(f'game.resolution_class.{c}.name')}. {gt.label(f'game.resolution_class.{c}.text')}")
            lines.append("I valori sono quelli di base (provvisori): una carta può scriverne altri, e vale quello "
                         "della carta.")
            docs.append(RuleDoc(a["id"], name, kind, f"{label} (dati di gioco)", "\n".join(lines),
                                [a["id"], name, f"{label} {name}"], provisional=True))
    for s in gt.glossary["suitSynergies"]:
        suit = gt.label(f"game.suit.{s['suit'].lower()}")
        title = f"{suit} {s['tier']}"
        text = gt.label(s["textKey"], s["values"])
        replaced = [f"{gt.label('game.suit.' + r.split('_')[0].lower())} {r.split('_')[1]}" for r in s["replaces"] if "_" in r]
        if replaced:
            text += f"\nMentre è attiva, {', '.join(replaced)} smette di applicarsi."
        docs.append(RuleDoc(s["id"], f"Sinergia {title}", "sinergia", "sinergia dei semi (dati di gioco)", text,
                            [s["id"], title, f"{suit} Tier {s['tier']}", f"sinergia {title}"], provisional=True))
    return docs


# ---------------------------------------------------------------------------------------------- balance values
def values_docs(gt: GameText) -> list[RuleDoc]:
    """The public balance values of the glossary: the hands, the subfaction advantage, the starting life and the floor."""
    g = gt.glossary
    docs: list[RuleDoc] = []
    src_label = "valori dei dati di gioco (provvisori)"
    if g["handTypes"]:
        lines = []
        for h in g["handTypes"]:
            name = gt.label(h["labelKey"])
            pm = h["multiplierPermille"]
            lines.append(f"- {name}: {_times(pm)} ({pm} per-mille)" if pm else f"- {name}: nessuno spill (moltiplicatore 0)")
        docs.append(RuleDoc("valori:mani", "Moltiplicatori dello spill per mano", "valori", src_label,
                            "Moltiplicatore del danno da traboccamento (spill) per mano di poker:\n" + "\n".join(lines),
                            ["moltiplicatori", "moltiplicatore spill"], provisional=True))
    if g["subfactionAdvantage"]:
        names = {"strong": "forte contro il difensore", "weak": "debole contro il difensore"}
        lines = [f"- {names.get(k, k)}: ATK effettivo {_times(v)}" for k, v in g["subfactionAdvantage"].items()]
        docs.append(RuleDoc("valori:vantaggio", "Vantaggio di sottofazione", "valori", src_label,
                            "Modificatore dell'attacco in base alle sottofazioni:\n" + "\n".join(lines),
                            ["vantaggio", "forte contro", "debole contro"], provisional=True))
    pm = g["mitigationFloorPermille"]
    lines = [f"- Vita iniziale di ogni giocatore: {g['startingLife']}",
             f"- Le riduzioni del danno non portano mai il danno sotto {_times(pm)} (al massimo "
             f"{_num((1000 - pm) / 10)}% di riduzione in tutto)"]
    docs.append(RuleDoc("valori:generali", "Vita iniziale e riduzioni del danno", "valori", src_label, "\n".join(lines),
                        ["vita iniziale", "punti vita", "riduzione del danno"], provisional=True))
    return docs
