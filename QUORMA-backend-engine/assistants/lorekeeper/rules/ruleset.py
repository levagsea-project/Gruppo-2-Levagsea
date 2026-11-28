"""The ruleset Markdown split into numbered rules: one per list item of a section (`7.8`, `3.1.4`), or the whole
section when it has no numbered items (`1`). The numbering and the headings are read from the file, so a rewrite
that renumbers the sections needs nothing here.
"""
from __future__ import annotations

import re
from dataclasses import dataclass

_H2 = re.compile(r"^##\s+(\d+)\.\s+(.+?)\s*$")
_H3 = re.compile(r"^###\s+(\d+(?:\.\d+)+)\.?\s+(.+?)\s*$")
_ITEM = re.compile(r"^(\d+)\.\s+(.*)$")


@dataclass
class Rule:
    ref: str            # "7.8"; "7" for a section without items; "stato" for the note above the first section
    heading: str        # the section's heading: "Fase di Valutazione"
    parent: str         # the top section's number and heading: "7. Fase di Valutazione"
    text: str           # Markdown as in the file (cleaned by render() before it is shown)


def parse(md: str) -> list[Rule]:
    rules: list[Rule] = []
    sec_num, sec_head, parent = "", "", ""
    item_num: str | None = None
    buf: list[str] = []

    def flush():
        text = "\n".join(buf).strip()
        if text:
            if item_num is not None:
                rules.append(Rule(f"{sec_num}.{item_num}", sec_head, parent, text))
            elif sec_num:
                rules.append(Rule(sec_num, sec_head, parent, text))
            else:
                rules.append(Rule("stato", "Stato del regolamento", "Stato del regolamento", text))
        buf.clear()

    for line in md.splitlines():
        if line.startswith("# "):
            continue
        if m := _H2.match(line):
            flush()
            sec_num, sec_head, item_num = m.group(1), m.group(2), None
            parent = f"{sec_num}. {sec_head}"
            continue
        if m := _H3.match(line):
            flush()
            sec_num, sec_head, item_num = m.group(1), m.group(2), None
            continue
        if (m := _ITEM.match(line)) and sec_num:
            flush()
            item_num = m.group(1)
            buf.append(m.group(2))
            continue
        buf.append(line[4:] if item_num is not None and line.startswith("    ") else line)
    flush()
    return rules


# --------------------------------------------------------------------------------------------- what is shown
_FILE_REF = re.compile(r"`[^`]*(?:\.json|\.md|_permille|data/)[^`]*`")
_PAREN_REF = re.compile(r"\s*\((?:\s*`[^`]*`\s*,?)+\)")
_SENTENCE = re.compile(r"(?<=[.!?])\s+(?=[A-ZÀ-Ý«(*])")
PLACEHOLDER = re.compile(r"\[(\d[\d.,\s]*)\](%?)")


def render(text: str) -> str:
    """The rule as a player reads it: references to repository files are dropped (a parenthesis that only names a
    file, or the sentence that says where a value is stored), and a value in brackets says it is provisional."""
    out = []
    for line in text.splitlines():
        if line.lstrip().startswith("|"):
            out.append(line)
            continue
        line = _PAREN_REF.sub("", line)
        if _FILE_REF.search(line):
            line = " ".join(s for s in _SENTENCE.split(line) if not _FILE_REF.search(s))
        out.append(line)
    text = "\n".join(out)
    text = PLACEHOLDER.sub(lambda m: f"{m.group(1).strip()}{m.group(2)} (provvisorio)", text)
    return re.sub(r"\n{3,}", "\n\n", text).strip()
