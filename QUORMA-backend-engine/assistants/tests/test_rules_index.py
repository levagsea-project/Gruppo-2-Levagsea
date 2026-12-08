"""L'Arbitro: the index the server runs on the rules pack. The tests use the committed pack, the one that ships; building
it from the backend is tested in test_rules_pack.py.
"""
from pathlib import Path

import pytest

from lorekeeper.rules import evalset, pack
from lorekeeper.rules.index import RulesEngine

ASSISTANTS = Path(__file__).resolve().parents[1]
PACK = ASSISTANTS / "rules_data" / pack.PACK_NAME


@pytest.fixture(scope="module")
def engine():
    e = RulesEngine(PACK)
    e.build()
    return e


# ------------------------------------------------------------------------------------------------- the pack
def test_the_model_never_gets_the_examples(engine):
    spill = engine.rule("9.6")[0]
    assert spill.examples and "3000" in spill.examples[0] and "3000" not in spill.text
    assert all("Esempio" not in d.text for d in engine.index.docs)


def test_the_pack_holds_nothing_internal():
    text = PACK.read_text(encoding="utf-8")
    for word in ("stat_cost", "stat cost", "allowed_ranks", "favours", "x_range", "testing_protocol", "target_win_rate",
                 "max_built_in", "parked", "KNOWN-ISSUES", "engine-readings", "open_decisions"):
        assert word not in text


def test_the_pack_kinds(engine):
    r = engine.report()
    assert r["stamp"].startswith("regolamento v1.0-beta, dati del ")
    assert set(r["kinds"]) == {"regola", "parola_chiave", "evoluzione", "sinergia", "valori"}
    assert r["cards"] == 150
    assert "Regola d'Oro 1" in engine.golden and "vale il testo della carta" in engine.golden


def test_a_missing_pack_says_how_to_make_it(tmp_path):
    with pytest.raises(FileNotFoundError, match="rules-pack"):
        RulesEngine(tmp_path / "none.json").build()


# ------------------------------------------------------------------------------------------------- search
def test_rule_lookup_by_number_section_and_name(engine):
    assert [d.id for d in engine.rule("9.6")] == ["§9.6"] == [d.id for d in engine.rule("§9.6")]
    assert [d.id for d in engine.rule("7")][:2] == ["§7", "§7.1.1"]           # the «In breve», then the rules
    assert {d.id for d in engine.rule("7")} >= {"§7.3.1", "§7.4.5"}
    assert "§9.1" in {d.id for d in engine.rule("Fase di Combattimento")}
    assert [d.id for d in engine.rule("scudo")] == ["K_SCUDO"]
    assert [d.id for d in engine.rule("Vincolo 3")] == ["VINCOLO_3"]


def test_search_finds_the_rule(engine):
    assert "§9.6" in [h.doc.id for h in engine.search("Come si calcola lo spill?").hits]
    assert engine.search("Cosa fa Scudo?").hits[0].doc.id == "K_SCUDO"
    assert engine.search("Cosa dice la 7.3.1?").hits[0].doc.id == "§7.3.1"


def test_a_digit_finds_the_hand_and_not_the_rule_number(engine):
    ids = [h.doc.id for h in engine.search("Quali carte attaccano in un 4 dello stesso seme?").hits]
    assert "§7.3.1" in ids and "§9.4" not in ids        # the table of attackers; «4» is not the rule number 9.4


def test_unknown_topic_is_silence(engine):
    s = engine.search("Come funzionano i draghi volanti?")
    assert not s.hits and not s.cards


def test_a_named_card_brings_its_abilities_and_not_its_name_words(engine):
    s = engine.search("Cosa fa ARACNO?")
    assert [c.id for c in s.cards] == ["BASE-RES-A-FRA-SPE"] and [h.doc.id for h in s.hits] == ["K_LETALE"]
    s = engine.search("Cosa fa La pietra che resta?")      # «resta» is a word of §4.2.6: it must not be searched
    assert [c.name for c in s.cards] == ["La pietra che resta"] and not s.hits


def test_card_lookup_and_sheet(engine):
    assert [c.id for c in engine.card("berenice")] == [c.id for c in engine.card("Tutti i Nomi")]
    assert engine.card("BASE-RES-A-FRA-SPE")[0].name == "ARACNO «Anarco»"
    sheet = engine.card("ARACNO")[0].sheet
    assert "Rango: Asso (A) · Seme: Frattura" in sheet and "Tier: 4" in sheet and "ha la precedenza sul regolamento" in sheet
    assert "Codice: BASE-RES-A-FRA-SPE (non è il rango)" in sheet
    assert "Letale:" in sheet and "ATK 3850" in sheet


def test_retrieval_eval(engine):
    outcomes = evalset.run(engine)
    assert sum(o.ok for o in outcomes) >= 41, evalset.report(outcomes)




# ------------------------------------------------------------------------------------------------- typos
@pytest.mark.parametrize("q,fixed", [
    ("Cosa fa Scuddo?", "scudo"), ("come funziona letalle?", "letale"), ("Cosa fa l'Inqusitore?", "inquisitore"),
    ("che abilità ha Calligraffo?", "calligrafo"), ("cosa fa la sinergia Vestiggio 3?", "vestigio"),
    ("come si calcola lo spil?", "spill"),
])
def test_a_typo_in_a_name_is_corrected(engine, q, fixed):
    import re
    assert re.search(rf"\b{fixed}\b", engine.index.correct(q))


@pytest.mark.parametrize("q", [
    # spelled right, or real words the pack knows by their stem: returned as they are
    "Come si calcola lo spill?", "La cura può superare la DEF base?", "quante partite ho giocato oggi?",
    "Mi spieghi cosa è accaduto nel turno numero 3?", "chi vince se pareggiamo", "come si gioca a quorma",
    "Perché è finita così la mia ultima partita?", "Come funzionano i draghi volanti?",
])
def test_a_question_without_typos_is_left_as_it_is(engine, q):
    assert engine.index.correct(q) == q
