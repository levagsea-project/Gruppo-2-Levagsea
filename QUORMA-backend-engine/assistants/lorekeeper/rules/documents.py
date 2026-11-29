"""Every source rendered into short Italian documents when the rules pack is built, each labelled with where it
comes from. Kinds: `regola` (a numbered rule of the ruleset), `parola_chiave`, `evoluzione`, `sinergia` (from the
data, with the texts the cards use), `valori` (the whitelisted balance values).
"""
from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any

from .abilities import AbilityReader, with_accents
from .ruleset import parse, render
from .sources import Sources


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


# ---------------------------------------------------------------------------------------------- the ruleset
_EXAMPLE = "> **Esempio.**"


def split_examples(text: str) -> tuple[str, list[str]]:
    """A rule's text without its «Esempio» blocks, and the blocks' text. An example is a quote line that starts with
    «**Esempio.**», with the quote lines that follow it. They stay out of the text the model receives and out of the
    search index: a worked example with numbers made the model work out the player's own case (measured
    2026-11-29: the spill question passed 6/10 with the §9.6 example in the rule, 8/10 without it)."""
    kept: list[str] = []
    examples: list[str] = []
    inside = False
    for line in text.splitlines():
        s = line.strip()
        if s.startswith(_EXAMPLE):
            examples.append(s[len(_EXAMPLE):].strip())
            inside = True
        elif inside and s.startswith(">"):
            examples[-1] += " " + s.lstrip("> ").strip()
        else:
            inside = False
            kept.append(line)
    return "\n".join(kept).strip(), [e.replace("**", "") for e in examples]


def ruleset_docs(src: Sources) -> tuple[list[RuleDoc], str]:
    """The numbered rules, and the text of the Regole d'Oro (attached to every answer)."""
    docs: list[RuleDoc] = []
    golden: list[str] = []
    v = src.ruleset_version
    for r in parse(src.ruleset):
        body, examples = split_examples(r.text)
        text = render(body).replace("> ", "").replace("**", "")
        if r.ref.startswith("0."):
            n = r.ref.split(".", 1)[1]
            title = f"Regola d'Oro {n}"
            golden.append(f"{title}: {text}")
            aliases = [r.ref, f"regola d'oro {n}"]
        else:
            title = f"§{r.ref} {r.heading}" if r.ref != "stato" else r.heading
            aliases = [r.ref, f"§{r.ref}"]
        docs.append(RuleDoc(f"§{r.ref}", title, "regola", f"regolamento §{r.ref}, v{v}", text, aliases, r.ref,
                            r.parent, "provvisorio" in text, [render(e) for e in examples]))
    return docs, "\n".join(golden)


# ---------------------------------------------------------------------------------------------- glossary
def glossary_docs(src: Sources, reader: AbilityReader) -> list[RuleDoc]:
    docs: list[RuleDoc] = []
    classes = src.data["vocab"].get("resolution_classes", {})
    for file, kind, label in (("keyword", "parola_chiave", "parola chiave"), ("evolutions", "evoluzione", "Evoluzione")):
        for aid, d in src.data[file].items():
            if aid.startswith("_"):
                continue
            a = reader.definition(aid)
            if a is None:
                continue
            name = with_accents(d["name"])
            lines = [f"{a.name}: {a.text}{a.note()}"]
            cls = classes.get(d.get("class", ""))
            if cls:
                lines.append(f"Tipo: {cls['name']}. {cls['description']}")
            lines.append("I valori sono quelli di base (provvisori): una carta può scriverne altri, e vale quello "
                         "della carta.")
            aliases = [aid, name, f"{label} {name}"]
            docs.append(RuleDoc(aid, name, kind, f"{label} (dati di gioco)", "\n".join(lines), aliases,
                                provisional=True))
    for sid, s in src.data["synergies"].items():
        if sid.startswith("_"):
            continue
        title = f"{s['suit']} {s['tier']}"
        text = render(s.get("description", ""))
        repl = [f"{r.split('_')[0].title()} {r.split('_')[1]}" for r in s.get("replaces", []) if "_" in r]
        if repl:
            text += f"\nMentre è attiva, {', '.join(repl)} smette di applicarsi."
        aliases = [sid, title, f"{s['suit']} Tier {s['tier']}", f"sinergia {title}"]
        docs.append(RuleDoc(sid, f"Sinergia {title}", "sinergia", "sinergia dei semi (dati di gioco)", text, aliases,
                            provisional=True))
    return docs


# ---------------------------------------------------------------------------------------------- balance values
def values_docs(src: Sources, values: dict[str, Any]) -> list[RuleDoc]:
    """The player-facing balance values, from the whitelist only. Groups without a renderer (a field added to the
    whitelist later) still appear, as plain «campo: valore» lines."""
    docs: list[RuleDoc] = []
    group = lambda prefix: {k[len(prefix) + 1:]: v for k, v in values.items() if k.startswith(prefix + ".")}
    src_label = "valori dei dati di gioco (provvisori)"
    hands = group("hand_multipliers_permille")
    if hands:
        lines = []
        for hand, pm in hands.items():
            name = src.labels.get(f"game.hand_type.{hand.lower()}", hand)
            lines.append(f"- {name}: {_times(pm)} ({pm} per-mille)" if pm else f"- {name}: nessuno spill (moltiplicatore 0)")
        docs.append(RuleDoc("valori:mani", "Moltiplicatori dello spill per mano", "valori", src_label,
                            "Moltiplicatore del danno da traboccamento (spill) per mano di poker:\n" + "\n".join(lines),
                            ["moltiplicatori", "moltiplicatore spill"], provisional=True))
    adv = group("subfaction_advantage_permille")
    if adv:
        names = {"strong": "forte contro il difensore", "weak": "debole contro il difensore"}
        lines = [f"- {names.get(k, k)}: ATK effettivo {_times(v)}" for k, v in adv.items()]
        docs.append(RuleDoc("valori:vantaggio", "Vantaggio di sottofazione", "valori", src_label,
                            "Modificatore dell'attacco in base alle sottofazioni:\n" + "\n".join(lines),
                            ["vantaggio", "forte contro", "debole contro"], provisional=True))
    g = group("globals")
    lines = []
    if "starting_life" in g:
        lines.append(f"- Vita iniziale di ogni giocatore: {g['starting_life']}")
    if "mitigation_floor_permille" in g:
        pm = g["mitigation_floor_permille"]
        lines.append(f"- Le riduzioni del danno non portano mai il danno sotto {_times(pm)} (al massimo "
                     f"{_num((1000 - pm) / 10)}% di riduzione in tutto)")
    if "mitigation_note" in g:
        lines.append(f"- {with_accents(g['mitigation_note'])}")
    lines += [f"- {k}: {v}" for k, v in g.items() if k not in ("starting_life", "mitigation_floor_permille", "mitigation_note")]
    if values.get("status"):
        lines.append(f"- Stato dei valori: {with_accents(str(values['status']))}")
    if lines:
        docs.append(RuleDoc("valori:generali", "Vita iniziale e riduzioni del danno", "valori", src_label,
                            "\n".join(lines), ["vita iniziale", "punti vita", "riduzione del danno"], provisional=True))
    known = ("hand_multipliers_permille", "subfaction_advantage_permille", "globals", "keywords", "evolutions",
             "synergies", "ruleset_version", "status")
    rest = {k: v for k, v in values.items() if k.split(".")[0] not in known}
    if rest:
        docs.append(RuleDoc("valori:altri", "Altri valori dei dati", "valori", src_label,
                            "\n".join(f"- {k}: {v}" for k, v in rest.items()), provisional=True))
    return docs
