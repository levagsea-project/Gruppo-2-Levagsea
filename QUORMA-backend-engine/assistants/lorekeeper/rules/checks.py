"""The consistency check, run at every index build: what a rules rewrite is most likely to break.

- the balance whitelist names keys that exist;
- every ability, effect, trigger, target, duration and condition id a card uses is defined in the data;
- the numbers the ruleset writes in its tables and rules agree with the data (hand multipliers, starting life,
  subfaction advantage and matchups, suit synergies), and the synergy descriptions in the data agree with the
  balance values;
- the ability texts exported from the frontend are not older than the data or the composer.

A mismatch is reported, never settled: l'Arbitro does not pick a side, it says the point is under review. The ruleset
passages are found by what they contain (a table's header, a phrase), not by number, so a renumbering keeps them
checked; one not found is reported too.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

from ..core.text import fold
from .abilities import AbilityReader
from .ruleset import PLACEHOLDER, Rule, parse
from .sources import Sources


@dataclass
class Issue:
    kind: str                # error | mismatch | stale | skipped
    message: str             # Italian: also attached to the answers that touch `refs`
    refs: list[str] = field(default_factory=list)


def _cells(line: str) -> list[str]:
    return [c.strip() for c in line.strip().strip("|").split("|")]


def _table(rule: Rule, header_word: str) -> list[list[str]] | None:
    """The rows of the first table in the rule whose header contains `header_word`."""
    lines = [l for l in rule.text.splitlines() if l.lstrip().startswith("|")]
    if not lines or header_word.casefold() not in lines[0].casefold():
        return None
    return [_cells(l) for l in lines[2:]]


def _find_table(rules: list[Rule], header_word: str) -> tuple[Rule, list[list[str]]] | None:
    for r in rules:
        rows = _table(r, header_word)
        if rows:
            return r, rows
    return None


def _digits(s: str) -> int | None:
    d = re.sub(r"\D", "", s)
    return int(d) if d else None


def _bracket_numbers(text: str) -> list[float]:
    out = []
    for m in PLACEHOLDER.finditer(text):
        raw = m.group(1).replace(" ", "")
        if re.fullmatch(r"\d+\.\d{3}", raw):         # 1.100: per-mille written with a thousands dot
            out.append(float(raw.replace(".", "")))
        else:
            out.append(float(raw.replace(",", ".")))
    return out


def _matches(n: float, values: list[float]) -> bool:
    """A number in the text matches a data value as written, as a factor (1200 -> 1.2) or as a percentage of a
    per-mille (800 -> 80)."""
    return any(abs(n - c) < 1e-9 for v in values for c in (v, v / 1000, v / 10))


def _plain_numbers(text: str) -> list[float]:
    return [float(x.replace(",", ".")) for x in re.findall(r"(?<![\d.\[])(\d+(?:[.,]\d+)?)(?![\d\]])", text)]


def _compare_numbers(text: str, values: dict[str, Any], where: str, refs: list[str]) -> list[Issue]:
    nums = [float(v) for v in values.values() if isinstance(v, (int, float))]
    brackets = _bracket_numbers(text)
    issues = []
    for b in brackets:
        if not _matches(b, nums):
            issues.append(Issue("mismatch", f"regolamento e dati non coincidono: {where} scrive {_fmt(b)}, i dati "
                                            f"{', '.join(f'{k} {v}' for k, v in values.items()) or 'nessun valore'}", refs))
    plain = _plain_numbers(text)
    for k, v in values.items():
        if isinstance(v, (int, float)) and not any(_matches(b, [v]) for b in brackets + plain):
            issues.append(Issue("mismatch", f"regolamento e dati non coincidono: {where} non scrive il valore dei dati "
                                            f"{k} = {v}", refs))
    return issues


def _fmt(n: float) -> str:
    return str(int(n)) if n == int(n) else str(n)


def run(src: Sources, values: dict[str, Any], whitelist_errors: list[str], reader: AbilityReader) -> list[Issue]:
    issues = [Issue("error", e, ["valori:generali"]) for e in whitelist_errors]
    rules = parse(src.ruleset)
    ref = lambda r: [f"§{r.ref}"]
    group = lambda prefix: {k[len(prefix) + 1:]: v for k, v in values.items() if k.startswith(prefix + ".")}

    # hand multipliers: the ruleset's table against the data
    hands = group("hand_multipliers_permille")
    found = _find_table(rules, "Moltiplicatore")
    if not found:
        issues.append(Issue("skipped", "controllo non fatto: nel regolamento non trovo la tabella dei moltiplicatori"))
    else:
        r, rows = found
        by_name = {fold(src.labels.get(f"game.hand_type.{k.lower()}", k)): k for k in hands}
        seen = set()
        for row in rows:
            key = by_name.get(fold(row[0]))
            if key is None:
                issues.append(Issue("mismatch", f"§{r.ref}: la mano «{row[0]}» non ha un moltiplicatore nei dati",
                                    ref(r) + ["valori:mani"]))
                continue
            seen.add(key)
            written = _digits(row[-1])
            if written != hands[key]:
                issues.append(Issue("mismatch", f"regolamento e dati non coincidono: §{r.ref} {row[0]} ha "
                                                f"{row[-1]}, i dati {hands[key]} per-mille", ref(r) + ["valori:mani"]))
        for k, v in hands.items():
            if k not in seen and v:
                issues.append(Issue("mismatch", f"§{r.ref}: la mano {k} dei dati manca nella tabella", ref(r) + ["valori:mani"]))

    # starting life
    life = group("globals").get("starting_life")
    life_rule = next((r for r in rules if "punti vita" in r.text and PLACEHOLDER.search(r.text)), None)
    if life is not None and life_rule:
        written = [n for n in _bracket_numbers(life_rule.text)]
        if not written or int(written[0]) != life:
            issues.append(Issue("mismatch", f"regolamento e dati non coincidono: §{life_rule.ref} scrive "
                                            f"{written[0] if written else '?'} punti vita, i dati {life}",
                                ref(life_rule) + ["valori:generali"]))
    elif life is not None:
        issues.append(Issue("skipped", "controllo non fatto: nel regolamento non trovo i punti vita iniziali"))

    # subfaction advantage (9.1 style: «forte contro ... moltiplicato per 1.1»)
    adv = group("subfaction_advantage_permille")
    adv_rule = next((r for r in rules if "forte contro il difensore" in r.text and "moltiplicato per" in r.text), None)
    if adv and adv_rule:
        for word, key in (("forte contro il difensore", "strong"), ("debole contro il difensore", "weak")):
            line = next((l for l in adv_rule.text.splitlines() if word in l and "moltiplicato per" in l), "")
            m = re.search(r"moltiplicato per\s+(\d+(?:[.,]\d+)?)", line)
            if key in adv and (not m or round(float(m.group(1).replace(",", ".")) * 1000) != adv[key]):
                issues.append(Issue("mismatch", f"regolamento e dati non coincidono: §{adv_rule.ref} ({word}) scrive "
                                                f"{m.group(1) if m else '?'}, i dati {adv[key]} per-mille",
                                    ref(adv_rule) + ["valori:vantaggio"]))
    elif adv:
        issues.append(Issue("skipped", "controllo non fatto: nel regolamento non trovo il vantaggio di sottofazione"))

    # subfaction matchups: the ruleset's table against subfactions.json
    subs = {fold(k): v for k, v in src.data["subfactions"].get("subfactions", {}).items()}
    found = _find_table(rules, "Forte Contro")
    if found and subs:
        r, rows = found
        for row in rows:
            s = subs.get(fold(row[0]))
            if not s:
                issues.append(Issue("mismatch", f"§{r.ref}: la sottofazione «{row[0]}» non è nei dati", ref(r)))
            elif fold(s.get("strong_against", "")) != fold(row[1]) or fold(s.get("weak_against", "")) != fold(row[2]):
                issues.append(Issue("mismatch", f"regolamento e dati non coincidono: §{r.ref} {row[0]} forte contro "
                                                f"{row[1]}, debole contro {row[2]}; i dati {s.get('strong_against')} e "
                                                f"{s.get('weak_against')}", ref(r)))
    elif subs:
        issues.append(Issue("skipped", "controllo non fatto: nel regolamento non trovo la tabella delle sottofazioni"))

    # suit synergies: the ruleset's table, and the data's own descriptions, against the balance values
    syn = src.data["synergies"]
    found = _find_table(rules, "Seme")
    if found:
        r, rows = found
        for row in rows:
            sid = f"{row[0].upper()}_{row[1]}"
            if sid not in syn:
                issues.append(Issue("mismatch", f"§{r.ref}: la sinergia {row[0]} {row[1]} non è nei dati", ref(r)))
                continue
            issues += _compare_numbers(row[2], group(f"synergies.{sid}"), f"§{r.ref} {row[0]} {row[1]}", ref(r) + [sid])
    else:
        issues.append(Issue("skipped", "controllo non fatto: nel regolamento non trovo la tabella delle sinergie"))
    for sid, s in syn.items():
        if not sid.startswith("_"):
            issues += _compare_numbers(s.get("description", ""), group(f"synergies.{sid}"),
                                       f"la descrizione di {sid} nei dati", [sid])

    # every id a card uses is defined
    defined = {**src.data["keyword"], **src.data["evolutions"]}
    vocab = src.data["vocab"]
    kinds = {"effect_id": "effects", "trigger_id": "triggers", "target_id": "targets", "duration": "durations"}
    for s in src.sets.values():
        for c in s.get("cards", []):
            for a in c.get("abilities", []):
                if a.get("id") and a["id"] not in defined:
                    issues.append(Issue("error", f"la carta {c['id']} usa l'abilità {a['id']}, che i dati non definiscono"))
                for x in a.get("expansions", []):
                    for k, table in kinds.items():
                        if x.get(k) and x[k] not in vocab.get(table, {}):
                            issues.append(Issue("error", f"la carta {c['id']} usa {x[k]}, che vocab.json non definisce"))
                    for cond in x.get("conditions", []):
                        if cond.get("id") not in vocab.get("conditions", {}):
                            issues.append(Issue("error", f"la carta {c['id']} usa la condizione {cond.get('id')}, "
                                                         "che vocab.json non definisce"))

    # the ability texts exported from the frontend
    if src.abilities is None:
        issues.append(Issue("stale", "testi delle abilità non esportati: si usano le descrizioni dei dati "
                                     "(cd assistants/web && npm run export-abilities)"))
    elif reader.stale:
        issues.append(Issue("stale", "testi delle abilità da rigenerare (cambiati dopo l'esportazione: "
                                     f"{', '.join(reader.stale_inputs)}): cd assistants/web && npm run export-abilities"))
    if src.abilities is not None:
        for s in src.sets.values():
            for c in s.get("cards", []):
                ex = reader.export_cards.get(c["id"])
                if ex is None or len(ex) != len(c.get("abilities", [])):
                    issues.append(Issue("stale", f"la carta {c['id']} non corrisponde all'esportazione dei testi"))
    return issues
