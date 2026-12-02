"""The rules pack builder and the backend reader.

`pack.build` is fed a small game text made by hand, shaped like the backend's answers (the real answers are checked by the
backend's own tests); `backend.fetch` is fed a local stand-in for the backend. Only the currency check needs the real
backend running, and skips itself without it.
"""
import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import pytest

from lorekeeper import config
from lorekeeper.rules import backend, pack
from lorekeeper.rules.backend import GameText

PACK = Path(__file__).resolve().parents[1] / "rules_data" / pack.PACK_NAME


def game_text() -> GameText:
    labels = {
        "game.keyword.K_SCUDO.name": "Scudo {x}%", "game.keyword.K_SCUDO.text.pct": "Il danno subito è ridotto di {x}%.",
        "game.resolution_class.C.name": "Continuo", "game.resolution_class.C.text": "Sempre attivo.",
        "game.synergy.FRATTURA_5.text": "Moltiplicatore {factor}, DEF al {pct}%. Sostituisce il Tier 4.",
        "game.suit.frattura": "Frattura", "game.hand_type.pair": "Coppia", "game.card_kind.creature": "Creatura",
        "game.faction.resistenza_umana": "Resistenza Umana", "game.subfaction.adattati": "Adattati",
        "game.suit.vincolo": "Vincolo", "game.tier.tier_4": "Epica", "game.ability.written.name": "Effetto",
        "game.evolution.EVO_CRESCITA.name": "Crescita", "game.evolution.EVO_CRESCITA.text": "Cresce del {pct}%.",
    }

    def rule(number, text, examples=()):
        return {"number": number, "anchor": f"r-{number}", "title": None, "text": text, "provisional": "[" in text,
                "examples": list(examples)}

    ruleset = {"version": "9.9", "hash": "h", "locale": "it", "note": "**Stato: in sviluppo.**", "sections": [
        {"number": "0", "anchor": "s-0", "title": "Regole d'Oro", "parent": None, "summary": "tre regole", "rules": [
            rule("0.0", "**Nessuna decisione.** Niente scelte."), rule("0.1", "**Prima la carta.** Vale la carta.")]},
        {"number": "1", "anchor": "s-1", "title": "Il turno", "parent": None, "summary": "come gira",
         "rules": [rule("1", "Il turno ha [5] fasi.")]},
        {"number": "1.1", "anchor": "s-1.1", "title": "Fasi", "parent": "1", "summary": None,
         "rules": [rule("1.1.1", "Ogni giocatore ha [12 000] punti vita.", ["Con 3000 di ATK si fa 1200."])]}]}
    glossary = {
        "startingLife": 12000, "mitigationFloorPermille": 700, "subfactionAdvantage": {"strong": 1100, "weak": 900},
        "handTypes": [{"code": "PAIR", "labelKey": "game.hand_type.pair", "multiplierPermille": 1150, "multiplier": "×1,15"}],
        "keywords": [{"id": "K_SCUDO", "kind": "keyword", "nameKey": "game.keyword.K_SCUDO.name",
                      "textKey": "game.keyword.K_SCUDO.text.pct", "resolutionClass": "C", "values": {"x": "25"}}],
        "evolutions": [{"id": "EVO_CRESCITA", "kind": "evolution", "nameKey": "game.evolution.EVO_CRESCITA.name",
                        "textKey": "game.evolution.EVO_CRESCITA.text", "resolutionClass": None, "values": {"pct": "15"}}],
        "suitSynergies": [{"id": "FRATTURA_5", "suit": "FRATTURA", "tier": 5, "replaces": ["FRATTURA_4"],
                           "textKey": "game.synergy.FRATTURA_5.text", "values": {"factor": "1,2", "pct": "70"}}]}
    scudo = {"id": "K_SCUDO", "kind": "keyword", "nameKey": "game.keyword.K_SCUDO.name",
             "textKey": "game.keyword.K_SCUDO.text.pct", "values": {"x": "20"}, "related": []}
    crescita = {"id": "EVO_CRESCITA", "kind": "evolution", "nameKey": "game.evolution.EVO_CRESCITA.name",
                "textKey": "game.evolution.EVO_CRESCITA.text", "values": {"pct": "15"}, "related": []}
    written = {"id": None, "kind": "written", "nameKey": "game.ability.written.name",
               "text": "Alla fine del turno: guadagna Crescita 15%.", "related": [crescita]}
    cards = [{"cardCode": "T-1", "faction": "RESISTENZA_UMANA", "subfaction": "ADATTATI", "kind": "CREATURE",
              "suit": "VINCOLO", "rank": 1, "tier": "TIER_4", "atk": 100, "def": 200, "name": "Prova «Uno»",
              "abilities": [scudo, written]}]
    return GameText("http://x", ruleset, labels, glossary, cards,
                    {"ruleset": "h", "labels": "l", "glossary": "g", "cards": "c"}, "2026-01-01")


def docs_of(p: dict) -> dict:
    return {d["id"]: d for d in p["documents"]}


def test_rules_become_documents_with_the_numbers_of_the_ruleset():
    p = pack.build(game_text())
    d = docs_of(p)
    assert p["stamp"] == "regolamento v9.9, dati del 2026-01-01" and p["ruleset_version"] == "9.9"
    assert d["§stato"]["ref"] == "stato"
    # a section's «In breve» is a document of its own; a section with no items is its brief and its own rule in one
    assert d["§0"]["text"] == "In breve: tre regole" and d["§0.1"]["title"] == "Regola d'Oro 1"
    assert d["§1"]["text"] == "In breve: come gira\n\nIl turno ha 5 (provvisorio) fasi." and d["§1"]["provisional"]
    assert d["§1.1.1"]["section"] == "1. Il turno" and d["§1.1.1"]["title"] == "§1.1.1 Fasi"
    assert d["§1.1.1"]["text"] == "Ogni giocatore ha 12 000 (provvisorio) punti vita."
    assert d["§1.1.1"]["examples"] == ["Con 3000 di ATK si fa 1200."]
    assert p["golden_rules"] == "Regola d'Oro 0: Nessuna decisione. Niente scelte.\nRegola d'Oro 1: Prima la carta. Vale la carta."


def test_keywords_synergies_and_values_use_the_backends_labels():
    d = docs_of(pack.build(game_text()))
    assert d["K_SCUDO"]["title"] == "Scudo" and "Scudo: Il danno subito è ridotto di 25%." in d["K_SCUDO"]["text"]
    assert "Tipo: Continuo. Sempre attivo." in d["K_SCUDO"]["text"]
    assert d["K_SCUDO"]["aliases"] == ["K_SCUDO", "Scudo", "parola chiave Scudo"]
    assert d["EVO_CRESCITA"]["kind"] == "evoluzione" and "Cresce del 15%." in d["EVO_CRESCITA"]["text"]
    s = d["FRATTURA_5"]
    assert s["kind"] == "sinergia" and s["title"] == "Sinergia Frattura 5" and "Moltiplicatore 1,2, DEF al 70%." in s["text"]
    assert "Mentre è attiva, Frattura 4 smette di applicarsi." in s["text"]
    assert "Coppia: ×1,15 (1150 per-mille)" in d["valori:mani"]["text"]
    assert "ATK effettivo ×1,1" in d["valori:vantaggio"]["text"]
    assert "Vita iniziale di ogni giocatore: 12000" in d["valori:generali"]["text"]
    assert "30% di riduzione" in d["valori:generali"]["text"]


def test_a_card_sheet_has_the_labelled_fields_and_the_abilities_as_resolved():
    card = pack.build(game_text())["cards"][0]
    assert card["id"] == "T-1" and card["abilities"] == ["K_SCUDO"] and "Uno" in card["aliases"]
    sheet = card["sheet"]
    assert "Codice: T-1 (non è il rango)" in sheet and "Rango: Asso (A) · Seme: Vincolo · Tier: 4 (Epica)" in sheet
    assert "Fazione: Resistenza Umana · Sottofazione: Adattati" in sheet and "ATK 100 · DEF 200" in sheet
    assert "- Scudo 20%: Il danno subito è ridotto di 20%." in sheet
    assert "- Effetto: Alla fine del turno: guadagna Crescita 15%.\n  - Crescita: Cresce del 15%." in sheet
    assert "ha la precedenza sul regolamento" in sheet


def test_the_check_names_what_the_backend_says_differently():
    gt = game_text()
    p = pack.build(gt)
    assert pack.stale_inputs(p, gt) == []
    gt.revisions["cards"] = "other"
    assert pack.stale_inputs(p, gt) == ["cards"]


# ------------------------------------------------------------------------------------------------- reading the backend
class _Backend(BaseHTTPRequestHandler):
    seen_auth: list = []
    answers: dict = {}

    def do_GET(self):
        _Backend.seen_auth.append(self.headers.get("Authorization"))
        body = _Backend.answers.get(self.path)
        self.send_response(200 if body is not None else 404)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps(body if body is not None else {}).encode())

    def log_message(self, *args):
        pass


@pytest.fixture
def stand_in():
    server = HTTPServer(("127.0.0.1", 0), _Backend)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    _Backend.seen_auth = []
    _Backend.answers = {"/ruleset": {"version": "9.9", "hash": "h", "sections": []},
                        "/labels/it": {"revision": "l", "labels": {"a": "b"}},
                        "/glossary": {"revision": "g"}, "/cards": {"revision": "c", "cards": [{"cardCode": "T-1"}]}}
    yield f"http://127.0.0.1:{server.server_port}"
    server.shutdown()


def test_fetch_reads_the_four_endpoints_and_sends_a_token_only_when_set(stand_in):
    gt = backend.fetch(stand_in)
    assert gt.revisions == {"ruleset": "h", "labels": "l", "glossary": "g", "cards": "c"} and gt.labels == {"a": "b"}
    assert set(_Backend.seen_auth) == {None}
    backend.fetch(stand_in, "secret")
    assert set(_Backend.seen_auth[-4:]) == {"Bearer secret"}


def test_fetch_says_what_to_do_when_the_backend_is_not_there_or_empty(stand_in):
    with pytest.raises(backend.BackendError, match="start the stack"):
        backend.fetch("http://127.0.0.1:9")
    _Backend.answers["/cards"] = {"revision": "c", "cards": []}
    with pytest.raises(backend.BackendError, match="catalogue is empty"):
        backend.fetch(stand_in)
    del _Backend.answers["/glossary"]
    with pytest.raises(backend.BackendError, match="/glossary answered 404"):
        backend.fetch(stand_in)


def _reachable() -> bool:
    try:
        backend.fetch(config.backend_url(), None)
        return True
    except backend.BackendError:
        return False


@pytest.mark.skipif(not _reachable(), reason="needs the backend running with the base set (QUORMA_BACKEND)")
def test_the_committed_pack_is_current():
    """Fails when the ruleset, the labels, the glossary or the catalogue changed without a new pack:
    python -m lorekeeper rules-pack (with the backend running)."""
    gt = backend.fetch(config.backend_url(), None)
    assert pack.stale_inputs(json.loads(PACK.read_text(encoding="utf-8")), gt) == []
