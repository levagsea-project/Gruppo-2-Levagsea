"""Vault parser: documents plus a link graph, and a report.

Conventions follow QUORMA-vault/Strumenti/controlla_canone.py (frontmatter keys, `.trash`/`.obsidian` skipped, links
by file name or alias). Unknown frontmatter keys give a warning, never a failure.

The vault decides what is lore, not this file:
- Obsidian comments `%% … %%` are the authors' remarks: dropped before anything else.
- Notes in Lore/ keep their text in the body; the first paragraph is the definition. A `definizione` left in the
  frontmatter still works (it leads the body), and controlla_canone.py warns about it. Cards keep the property.
- A note is split by its `##` headings only when it is too long to send whole (CHUNK_CHARS).
- The mysteries are the bullets of the section MYSTERIES_SECTION of «Elementi Aperti», written in the world's voice.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path

import yaml

from ..core.text import fold

SKIP_DIRS = {".trash", ".obsidian"}
# Folders that are not lore. Trame/ holds author-only working answers ("riservato-autori"): never indexed.
NOT_INDEXED_TOP = {"Strumenti", "Trame"}
CHUNK_CHARS = 1400          # a note longer than this is split by its ## headings (also the cut of one note in a result)
MYSTERIES_NOTE = "Elementi Aperti"
MYSTERIES_SECTION = "Ciò che nessuno nel mondo sa"
RULES_SECTION = "Punti fermi"      # settled canon: `- **trigger, words**: rule`, attached when a trigger appears
QUOTE_TITLE = "testo di colore"    # callout titles, folded: a voice, and (lore notes) the open gaps
GAPS_TITLE = "nasconde"
COMMENT_RE = re.compile(r"%%.*?%%", re.S)
KNOWN_FM = {
    "id", "titolo", "fazione", "fazione_excel", "rango", "seme", "sottofazione", "stato", "autore", "data", "can",
    "categoria", "definizione", "trama", "gradino", "temi_abilita", "aliases", "tags", "tipo", "fonte", "can_assorbiti",
    "tipo_carta",
}

FM_RE = re.compile(r"\A---\r?\n(.*?)\r?\n---[ \t]*(?:\r?\n|\Z)", re.S)
LINK_RE = re.compile(r"(!?)\[\[([^\]|#]*)(#[^\]|]*)?(?:\|([^\]]*))?\]\]")
CALLOUT_RE = re.compile(r"^>\s*\[!(\w+)\][+-]?\s*(.*)$")


@dataclass
class Doc:
    """One retrievable unit: a note, or one section of a split note."""
    id: str                      # unique title; "Cronologia › 1. LA DOTTRINA" for a section
    note: str                    # file stem
    kind: str                    # card | canon | seme | sottofazione | lore
    aliases: list[str] = field(default_factory=list)
    meta: dict[str, str] = field(default_factory=dict)
    definizione: str = ""
    quote: str = ""
    quote_attribution: str = ""
    rivela: str = ""
    nasconde: list[str] = field(default_factory=list)
    lore_interna: str = ""
    body: str = ""               # lore notes: the text itself
    links: set[str] = field(default_factory=set)   # raw wikilink targets


@dataclass
class Vault:
    docs: list[Doc]
    out_links: dict[str, set[str]]      # note stem -> note stems
    back_links: dict[str, set[str]]
    report: dict
    mysteries_text: str = ""
    rules_text: str = ""


def clean_links(s: str) -> str:
    """Wikilinks to plain text: [[A|b]] -> b, [[A#h]] -> A. Embeds are dropped."""
    s = re.sub(r"!\[\[[^\]]*\]\]", "", s)
    return LINK_RE.sub(lambda m: (m.group(4) or m.group(2) or "").strip(), s)


def split_frontmatter(text: str) -> tuple[dict, str, str | None]:
    text = text.replace("\r\n", "\n")
    m = FM_RE.match(text)
    if not m:
        return {}, text, None
    try:
        fm = yaml.safe_load(m.group(1)) or {}
        if not isinstance(fm, dict):
            return {}, text[m.end():], "frontmatter is not a mapping"
        return fm, text[m.end():], None
    except yaml.YAMLError as e:
        return {}, text[m.end():], f"bad frontmatter: {str(e).splitlines()[0]}"


def callouts(body: str) -> dict[str, str]:
    """Obsidian callouts keyed by their folded title."""
    out: dict[str, list[str]] = {}
    cur = None
    for line in body.split("\n"):
        if not line.startswith(">"):
            cur = None
            continue
        m = CALLOUT_RE.match(line)
        if m:
            cur = fold(m.group(2))
            out.setdefault(cur, [])
        elif cur is not None:
            out[cur].append(re.sub(r"^>\s?", "", line))
    return {k: "\n".join(v).strip() for k, v in out.items()}


def _field(block: str, name: str) -> str:
    m = re.search(rf"\*\*{name}:\*\*\s*(.*?)(?=\n\*\*\w[^*]*:\*\*|\Z)", block, re.S | re.I)
    return m.group(1).strip() if m else ""


def split_quote(raw: str) -> tuple[str, str]:
    """'«text» — «Nono», posatore' -> (text, attribution)."""
    raw = raw.strip()
    m = re.match(r"^(.*?[»”\"])\s*[—–-]\s*(.+)$", raw, re.S)
    if m:
        return m.group(1).strip(), m.group(2).strip()
    return raw, ""


def split_gaps(nasconde: str) -> list[str]:
    parts = [re.sub(r"^[-*]\s+", "", p.strip()).strip(" .\n") for p in re.split(r";|\n", nasconde)]
    return [p for p in parts if p]


def drop_callouts(body: str, titles: tuple[str, ...]) -> str:
    """The body without the callouts whose folded title starts with one of `titles`."""
    out, skipping = [], False
    for line in body.split("\n"):
        m = CALLOUT_RE.match(line)
        if m:
            skipping = fold(m.group(2)).startswith(titles)
        elif not line.startswith(">"):
            skipping = False
        if not skipping:
            out.append(line)
    return re.sub(r"\n{3,}", "\n\n", "\n".join(out))


def _as_list(v) -> list[str]:
    if v is None:
        return []
    if isinstance(v, (list, tuple)):
        return [str(x).strip() for x in v if str(x).strip()]
    return [str(v).strip()] if str(v).strip() else []


def _kind(rel: Path) -> str | None:
    parts = rel.parts
    if parts[0] == "Cards":
        return "card"
    if parts[0] == "Lore":
        if len(parts) > 2 and parts[1] == "Canone":
            return "canon"
        if len(parts) > 2 and parts[1] == "Semi":
            return "seme"
        if len(parts) > 2 and parts[1] == "Sottofazioni":
            return "sottofazione"
        return "lore"
    return None


def _strip_h1(body: str) -> str:
    return re.sub(r"\A\s*# .*\n", "", body.lstrip("\n"), count=1)


def _split_sections(note: str, body: str) -> list[tuple[str, str]]:
    parts = re.split(r"(?m)^## +(.+?)\s*$", _strip_h1(body))
    out = []
    if parts[0].strip():
        out.append((note, parts[0]))
    for i in range(1, len(parts), 2):
        if parts[i + 1].strip():
            out.append((f"{note} › {parts[i].strip()}", parts[i + 1]))
    return out


def strip_comments(text: str) -> str:
    """Drop Obsidian comments (%% … %%, inline or over several lines): they are the authors' remarks, not the world."""
    text = COMMENT_RE.sub("", text)
    text = re.sub(r"(?<=\S)[ \t]{2,}(?=\S)", " ", text)       # "Il presente %%delle carte%% è" -> one space
    return re.sub(r"[ \t]+([.,;:])", r"\1", text)


def section(body: str, heading: str) -> str:
    """The text under one `##` heading, up to the next one."""
    m = re.search(rf"(?m)^## +{re.escape(heading)}\s*$(.*?)(?=^## |\Z)", body, re.S)
    return m.group(1) if m else ""


def parse_vault(root: Path) -> Vault:
    root = Path(root)
    if not root.is_dir():
        raise FileNotFoundError(f"vault not found: {root}")
    warnings: list[str] = []
    docs: list[Doc] = []
    mysteries_text = rules_text = ""
    names: dict[str, str] = {}     # folded name or alias -> note stem
    alias_names: set[str] = set()
    files = sorted(p for p in root.rglob("*") if p.is_file() and not (SKIP_DIRS & set(p.relative_to(root).parts)))
    other_files = {fold(p.name) for p in files}
    md = [p for p in files if p.suffix == ".md"]
    for p in md:
        names.setdefault(fold(p.stem), p.stem)
    parsed = []
    for p in md:
        rel = p.relative_to(root)
        fm, body, err = split_frontmatter(p.read_text(encoding="utf-8"))
        body = strip_comments(body)
        if err:
            warnings.append(f"{rel}: {err}")
        unknown = sorted(set(map(str, fm)) - KNOWN_FM)
        if unknown:
            warnings.append(f"{rel}: unknown frontmatter keys {unknown}")
        for a in _as_list(fm.get("aliases")):
            if fold(a) in names and names[fold(a)] != p.stem:
                warnings.append(f"duplicate alias «{a}»: {p.stem} and {names[fold(a)]}")
            else:
                names.setdefault(fold(a), p.stem)
                alias_names.add(fold(a))
        parsed.append((p, rel, fm, body))

    for p, rel, fm, body in parsed:
        if p.stem == MYSTERIES_NOTE and rel.parts[0] == "Lore":
            mysteries_text = section(body.replace("\r\n", "\n"), MYSTERIES_SECTION)
            rules_text = section(body.replace("\r\n", "\n"), RULES_SECTION)
            if not mysteries_text.strip():
                warnings.append(f"{rel}: no section «{MYSTERIES_SECTION}»: open_mysteries will be empty")
            # the settled points are also a note of their own, so "Chi ha vinto la guerra?" finds them (the trigger
            # words are the authors' index, not the text: only the rules are kept)
            rules = [m.group(1) for m in re.finditer(r"(?m)^- \*\*.+?\*\*:?\s*(.+)$", rules_text)]
            if rules:
                docs.append(Doc(id=RULES_SECTION, note=RULES_SECTION, kind="lore",
                                body="\n".join(f"- {r[:1].upper()}{r[1:]}" for r in rules)))
            continue
        kind = _kind(rel)
        if kind is None or rel.parts[0] in NOT_INDEXED_TOP or len(rel.parts) == 1:
            continue
        aliases = _as_list(fm.get("aliases"))
        meta = {k: str(fm[k]) for k in ("fazione", "rango", "seme", "sottofazione", "can", "categoria") if fm.get(k)}
        trama = _as_list(fm.get("trama"))
        if trama:
            meta["trama"] = ", ".join(trama)
        definizione = str(fm.get("definizione") or "").strip()
        if kind == "card":
            co = callouts(body)
            d = Doc(id=p.stem, note=p.stem, kind=kind, aliases=aliases, meta=meta, definizione=definizione)
            q = next((v for k, v in co.items() if k.startswith("testo di colore")), "")
            d.quote, d.quote_attribution = split_quote(q) if q else ("", "")
            d.lore_interna = next((v for k, v in co.items() if k.startswith("lore interna")), "")
            rn = next((v for k, v in co.items() if k.startswith("rivela")), "")
            d.rivela = _field(rn, "Rivela")
            d.nasconde = split_gaps(_field(rn, "Nasconde"))
            d.links = {m.group(2).strip() for text in (d.quote, d.lore_interna, rn, definizione)
                       for m in LINK_RE.finditer(text) if m.group(2).strip()}
            if not (definizione or d.lore_interna or d.quote):
                warnings.append(f"{rel}: no definizione and no body")
            docs.append(d)
        else:
            # a lore note may carry a voice and its open gaps as callouts, in the cards' words:
            # `> [!quote] Testo di colore` («…» — chi parla) and `> [!info] Nasconde` (one bullet per gap)
            co = callouts(body)
            quote = next((v for k, v in co.items() if k.startswith(QUOTE_TITLE)), "")
            gaps = split_gaps(next((v for k, v in co.items() if k.startswith(GAPS_TITLE)), ""))
            body = drop_callouts(body, (QUOTE_TITLE, GAPS_TITLE))
            if len(_strip_h1(body).strip()) > CHUNK_CHARS:
                sections = _split_sections(p.stem, body)
            else:
                sections = [(p.stem, _strip_h1(body))]
            if definizione:   # the frontmatter summary leads the note's own text
                if sections and sections[0][0] == p.stem:
                    sections[0] = (p.stem, definizione + chr(10) * 2 + sections[0][1])
                else:
                    sections.insert(0, (p.stem, definizione))
            first = True
            for title, text in sections:
                text = text.strip()
                if not text:
                    continue
                d = Doc(id=title, note=p.stem, kind=kind, aliases=aliases if title == p.stem else [], meta=meta,
                        body=text)
                if first:     # the voice and the gaps belong to the note: they go with its opening piece
                    d.quote, d.quote_attribution = split_quote(quote) if quote else ("", "")
                    d.nasconde = gaps
                    first = False
                d.links = {m.group(2).strip() for t in (text, d.quote, *d.nasconde)
                           for m in LINK_RE.finditer(t) if m.group(2).strip()}
                docs.append(d)

    # ---- resolve links (NFC + case-folded; aliases resolve quietly; files that are not notes are ignored)
    indexed = {d.note for d in docs}
    unresolved: dict[str, set[str]] = {}
    via_alias = 0
    out_links: dict[str, set[str]] = {}
    for d in docs:
        for target in d.links:
            f = fold(target)
            stem = names.get(f)
            if stem is None:
                if f not in other_files and fold(target + ".md") not in other_files:
                    unresolved.setdefault(target, set()).add(d.note)
                continue
            if f in alias_names and fold(stem) != f:
                via_alias += 1
            if stem in indexed and stem != d.note:
                out_links.setdefault(d.note, set()).add(stem)
    back_links: dict[str, set[str]] = {}
    for a, bs in out_links.items():
        for b in bs:
            back_links.setdefault(b, set()).add(a)

    ids = [d.id for d in docs]
    kinds: dict[str, int] = {}
    for d in docs:
        kinds[d.kind] = kinds.get(d.kind, 0) + 1
    report = {
        "notes_read": len(md),
        "docs": len(docs),
        "by_kind": kinds,
        "links": sum(len(v) for v in out_links.values()),
        "links_via_alias": via_alias,
        "unresolved_links": {k: sorted(v) for k, v in sorted(unresolved.items())},
        "empty_notes": [w for w in warnings if w.endswith("no definizione and no body")],
        "duplicate_aliases": [w for w in warnings if w.startswith("duplicate alias")],
        "duplicate_doc_ids": sorted({i for i in ids if ids.count(i) > 1}),
        "warnings": warnings,
    }
    return Vault(docs, out_links, back_links, report, mysteries_text, rules_text)


def format_report(r: dict) -> str:
    lines = [
        f"vault: {r['notes_read']} markdown notes read, {r['docs']} documents indexed {r['by_kind']}",
        f"links between indexed notes: {r['links']} ({r['links_via_alias']} written as an alias)",
        f"unresolved links: {len(r['unresolved_links'])}",
    ]
    lines += [f"  [[{k}]] in {', '.join(v)}" for k, v in r["unresolved_links"].items()]
    lines.append(f"notes with no definizione and no body: {len(r['empty_notes'])}")
    lines += [f"  {w}" for w in r["empty_notes"]]
    lines.append(f"duplicate aliases: {len(r['duplicate_aliases'])}")
    lines += [f"  {w}" for w in r["duplicate_aliases"]]
    if r["duplicate_doc_ids"]:
        lines.append(f"duplicate document ids: {r['duplicate_doc_ids']}")
    other = [w for w in r["warnings"] if w not in r["empty_notes"] and w not in r["duplicate_aliases"]]
    lines.append(f"other warnings: {len(other)}")
    lines += [f"  {w}" for w in other]
    return "\n".join(lines)
