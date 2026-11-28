"""Ability text through one reader, in a fixed order, so l'Arbitro says what the card says:

1. The backend's form, when it exists in the data files: `card.<id>.ability.<n>.text` in the set's texts, or the
   labels `game.keyword.<id>.text` / `game.evolution.<id>.text`. Used only when every placeholder it has can be
   filled from the card's own params or the defaults; otherwise the next source answers.
2. The export of the frontend's composer (`.cache/ability-texts.it.json`). The pack is not built from an export
   older than the data or the composer (`stale_inputs`).
3. The descriptions in keyword.json / evolutions.json, with the default values filled in, marked provisional: for
   an ability the export has no text for.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field

from .sources import Sources

# The data files write some accents with an apostrophe ("puo'"): the player reads them right (as the frontend does).
_ACCENTS = {"puo": "può", "piu": "più", "finche": "finché", "comunita": "comunità", "Conformita": "Conformità",
            "da": "dà", "e": "è"}
_APOS_ACCENT = re.compile(r"\b(puo|piu|finche|comunita|Conformita|da|e)'(?=[\s.,;:)]|$)")


def with_accents(s: str) -> str:
    return _APOS_ACCENT.sub(lambda m: _ACCENTS[m.group(1)], s)


@dataclass
class AbilityText:
    name: str
    text: str
    origin: str                      # backend | export | data
    related: list["AbilityText"] = field(default_factory=list)

    def note(self) -> str:
        return " (testo provvisorio, dalla descrizione nei dati)" if self.origin == "data" else ""


_PLACEHOLDER = re.compile(r"\{(\w+)\}")


class AbilityReader:
    def __init__(self, src: Sources):
        self.src = src
        self.texts: dict[str, str] = {}
        for s in src.sets.values():
            self.texts.update(s.get("texts", {}).get("it", {}))
        self.definitions = {**src.data["keyword"], **src.data["evolutions"]}
        self.balance = src.data["balance"]
        exp = src.abilities or {}
        self.export_cards: dict = exp.get("cards", {})
        self.export_defs: dict = exp.get("definitions", {})
        self.stale_inputs = self._stale(exp)

    def _stale(self, exp: dict) -> list[str]:
        """The inputs that changed since the export (or all of them when there is no export)."""
        if not exp:
            return ["nessuna esportazione"]
        recorded = exp.get("generated", {}).get("inputs", {})
        return sorted(k for k, sha in self.src.export_inputs.items() if recorded.get(k) != sha)

    @property
    def stale(self) -> bool:
        return bool(self.stale_inputs)

    # ------------------------------------------------------------------ values for the backend form and the fallback
    def _defaults(self, ability_id: str) -> dict:
        tuning = self.balance.get("keywords", {}).get(ability_id) or self.balance.get("evolutions", {}).get(ability_id) or {}
        return {**tuning.get("display", {}), **tuning.get("params", {})}

    def _fill(self, text: str, values: dict) -> str | None:
        out = _PLACEHOLDER.sub(lambda m: str(values[m.group(1)]) if m.group(1) in values else m.group(0), text)
        return None if _PLACEHOLDER.search(out) else out

    def _backend_card(self, card_id: str, n: int, params: dict) -> str | None:
        t = self.texts.get(f"card.{card_id}.ability.{n}.text")
        return self._fill(t, params) if t else None

    def _backend_label(self, ability_id: str, params: dict) -> tuple[str, str] | None:
        kind = "evolution" if ability_id.startswith("EVO_") else "keyword"
        key = f"game.{kind}.{ability_id.lower()}"
        text, name = self.src.labels.get(f"{key}.text"), self.src.labels.get(f"{key}.name")
        if not text:
            return None
        filled = self._fill(text, {**self._defaults(ability_id), **params})
        return (name or self.definitions.get(ability_id, {}).get("name", ability_id), filled) if filled else None

    def _from_data(self, ability_id: str, params: dict) -> AbilityText | None:
        d = self.definitions.get(ability_id)
        if not d:
            return None
        values = {**self._defaults(ability_id), **params}
        text = d.get("description", "")
        if "x" in values:
            text = re.sub(r"\bX\b", str(values["x"]), text)
        text = _PLACEHOLDER.sub(lambda m: str(values.get(m.group(1), "(valore scritto sulla carta)")), text)
        return AbilityText(with_accents(d["name"]), with_accents(text), "data")

    @staticmethod
    def _from_export(a: dict) -> AbilityText:
        return AbilityText(a["name"], a["text"], "export",
                           [AbilityReader._from_export(r) for r in a.get("related", [])])

    # ------------------------------------------------------------------ the reader
    def card(self, card: dict) -> list[AbilityText]:
        out: list[AbilityText] = []
        exported = self.export_cards.get(card["id"])
        for n, a in enumerate(card.get("abilities", [])):
            params = a.get("params", {})
            if a.get("id"):
                hit = self._backend_label(a["id"], params)
                if hit:
                    out.append(AbilityText(*hit, origin="backend"))
                    continue
            elif t := self._backend_card(card["id"], n, params):
                out.append(AbilityText("Effetto", t, "backend"))
                continue
            if exported is not None:
                # one entry per ability, in card order; null when the composer wrote nothing
                ex = exported[n] if n < len(exported) else None
                if ex:
                    out.append(self._from_export(ex))
                    continue
            fallback = self._from_data(a["id"], params) if a.get("id") else None
            if fallback:
                out.append(fallback)
        return out

    def definition(self, ability_id: str) -> AbilityText | None:
        """A keyword or Evolution with its default values (the glossary entry)."""
        hit = self._backend_label(ability_id, {})
        if hit:
            return AbilityText(*hit, origin="backend")
        if ability_id in self.export_defs:
            return self._from_export(self.export_defs[ability_id])
        return self._from_data(ability_id, {})
