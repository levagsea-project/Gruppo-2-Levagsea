"""The rules index (l'Arbitro): sources, documents, the balance whitelist, card lookup, search and the consistency
check. On the repository's own rules and data; the mismatch tests change a copy of them in a temporary folder."""
import json
import shutil
from pathlib import Path

import pytest

from lorekeeper.rules import evalset, ruleset
from lorekeeper.rules.index import RulesEngine
from lorekeeper.rules.whitelist import select

LOREKEEPER = Path(__file__).resolve().parents[1]
ROOT = LOREKEEPER.parent                     # QUORMA-backend-engine
EXTRA = LOREKEEPER / "rules_data"

pytestmark = pytest.mark.skipif(not (ROOT / "docs" / "rules").is_dir(), reason="needs the QUORMA-backend-engine checkout")


@pytest.fixture(scope="module")
def engine():
    e = RulesEngine(ROOT, EXTRA)
    e.build()
    return e


def copy_sources(tmp: Path) -> Path:
    """The rule sources in a temporary folder, to change them without touching the repository."""
    for sub in ("docs/rules", "data", "data/sets", "data/labels"):
        (tmp / sub).mkdir(parents=True, exist_ok=True)
        for f in (ROOT / sub).iterdir():
            if f.is_file() and f.suffix in (".md", ".json"):
                shutil.copy(f, tmp / sub / f.name)
    shutil.copy(ROOT / "docs" / "KNOWN-ISSUES.md", tmp / "docs" / "KNOWN-ISSUES.md")
    return tmp


def edit_json(path: Path, change) -> None:
    d = json.loads(path.read_text(encoding="utf-8"))
    change(d)
    path.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding="utf-8")


def issues(e: RulesEngine, kind: str) -> list[str]:
    return [i.message for i in e.issues if i.kind == kind]


# ------------------------------------------------------------------------------------------------- the ruleset
def test_rules_are_numbered_from_the_file():
    rules = {r.ref: r for r in ruleset.parse((ROOT / "docs/rules/regolamento-v1.0-alpha.md").read_text(encoding="utf-8"))}
    assert {"0.1", "1", "3.1.1", "7.8", "7.10", "9.6"} <= set(rules)
    assert rules["7.8"].parent.startswith("7.") and "|" in rules["7.8"].text      # the table stays with its item


def test_render_drops_file_references_and_marks_placeholders():
    out = ruleset.render("Le relazioni sono in `data/subfactions.json`; devono coincidere. Ogni giocatore ha [12 000] "
                         "punti vita e il [80]% della DEF. I dati (`data/*.json`) e il motore.")
    assert "data/" not in out and "`" not in out
    assert "12 000 (provvisorio)" in out and "80% (provvisorio)" in out and "I dati e il motore." in out


def test_highest_ruleset_version_is_picked(tmp_path):
    from lorekeeper.rules.sources import pick_ruleset
    for v in ("1.0-alpha", "1.0", "1.1", "1.1-beta"):
        (tmp_path / f"regolamento-v{v}.md").write_text("x")
    assert pick_ruleset(tmp_path).name == "regolamento-v1.1.md"


# ------------------------------------------------------------------------------------------------- whitelist
def test_whitelist_sends_only_the_listed_fields():
    balance = {"globals": {"starting_life": 1, "target_win_rate_band": [44, 56]},
               "keywords": {"K_A": {"params": {"x": 5}, "stat_cost_pct": 15, "sim": {"status": "x"}}},
               "hand_multipliers_permille": {"_note": "design", "PAIR": 1100}}
    values, errors = select(balance, ["globals.starting_life", "keywords.*.params.*", "hand_multipliers_permille.*"])
    assert values == {"globals.starting_life": 1, "keywords.K_A.params.x": 5, "hand_multipliers_permille.PAIR": 1100}
    assert not errors


def test_whitelist_errors_on_a_missing_key_or_a_whole_section():
    _, errors = select({"globals": {}, "keywords": {"K": {"params": {"x": 1}}}}, ["globals.starting_life", "keywords.*"])
    assert any("starting_life" in e for e in errors) and any("sezione intera" in e for e in errors)


def test_no_design_field_reaches_a_document(engine):
    text = " ".join(f"{d.title} {d.text}" for d in engine.index.docs)
    for word in ("stat_cost", "stat cost", "allowed_ranks", "favours", "x_range", "testing_protocol", "target_win_rate",
                 "max_built_in", "parked"):
        assert word not in text


# ------------------------------------------------------------------------------------------------- the index
def test_build_reads_every_source(engine):
    r = engine.report()
    assert r["stamp"].startswith("regolamento v1.0-alpha, dati del ")
    assert {"regola", "parola_chiave", "evoluzione", "sinergia", "valori", "lettura_motore", "modifica"} <= set(r["kinds"])
    assert r["cards"] == 150 and r["abilities_export"] in ("current", "stale")
    assert "Regola d'Oro 1" in engine.golden and "precedenza" in engine.golden


def test_only_rulebook_lines_of_the_changelog_are_indexed(engine):
    changes = [d for d in engine.index.docs if d.kind == "modifica"]
    assert changes and all(d.title.endswith(("(regolamento)", "(errata)")) for d in changes)


def test_rule_lookup_by_number_section_and_name(engine):
    assert [d.id for d in engine.rule("9.6")] == ["§9.6"] == [d.id for d in engine.rule("§9.6")]
    assert {d.id for d in engine.rule("7")} >= {"§7.1", "§7.8", "§7.10"}
    assert "§9.1" in {d.id for d in engine.rule("Fase di Combattimento")}
    assert [d.id for d in engine.rule("scudo")] == ["K_SCUDO"]
    assert [d.id for d in engine.rule("Vincolo 3")] == ["VINCOLO_3"]


def test_search_finds_the_rule(engine):
    assert "§9.6" in [h.doc.id for h in engine.search("Come si calcola lo spill?").hits]
    assert engine.search("Cosa fa Scudo?").hits[0].doc.id == "K_SCUDO"
    assert engine.search("Cosa dice la 7.8?").hits[0].doc.id == "§7.8"


def test_unknown_topic_is_silence(engine):
    s = engine.search("Come funzionano i draghi volanti?")
    assert not s.hits and not s.cards


def test_a_named_card_brings_its_abilities_and_not_its_name_words(engine):
    s = engine.search("Cosa fa ARACNO?")
    assert [c.id for c in s.cards] == ["BASE-RES-A-FRA-SPE"] and [h.doc.id for h in s.hits] == ["K_LETALE"]
    s = engine.search("Cosa fa La pietra che resta?")      # «resta» is a word of §3.2.6: it must not be searched
    assert [c.name for c in s.cards] == ["La pietra che resta"] and not s.hits


def test_card_lookup_and_rendering(engine):
    assert [c.id for c in engine.card("berenice")] == [c.id for c in engine.card("Tutti i Nomi")]
    assert engine.card("BASE-RES-A-FRA-SPE")[0].name == "ARACNO «Anarco»"
    text = engine.index.cards.render(engine.card("ARACNO")[0])
    assert "Asso di Frattura" in text and "Tier 4" in text and "ha la precedenza sul regolamento" in text
    assert "Letale:" in text and "ATK 3850" in text


def test_retrieval_eval(engine):
    outcomes = evalset.run(engine)
    assert sum(o.ok for o in outcomes) >= 42, evalset.report(outcomes)


# ------------------------------------------------------------------------------------------------- consistency
def test_repository_rules_and_data_agree(engine):
    assert not issues(engine, "error") and not issues(engine, "mismatch") and not issues(engine, "skipped")


def test_a_hand_multiplier_that_differs_is_reported_not_settled(tmp_path):
    root = copy_sources(tmp_path)
    edit_json(root / "data/balance.json", lambda d: d["hand_multipliers_permille"].update(PAIR=1150))
    e = RulesEngine(root, EXTRA)
    e.build()
    found = [i for i in e.issues if i.kind == "mismatch" and "Coppia" in i.message]
    assert found and "§7.8" in found[0].refs
    assert e.issues_for(["§7.8"]) and e.issues_for(["valori:mani"])       # attached to the answers that touch it


def test_a_synergy_value_that_differs_is_reported(tmp_path):
    root = copy_sources(tmp_path)
    edit_json(root / "data/balance.json", lambda d: d["synergies"]["VINCOLO_3"].update(atk=700))
    e = RulesEngine(root, EXTRA)
    e.build()
    assert len([m for m in issues(e, "mismatch") if "VINCOLO_3" in m or "Vincolo 3" in m]) >= 2   # ruleset and data text


def test_the_checks_survive_a_renumbering(tmp_path):
    root = copy_sources(tmp_path)
    f = root / "docs/rules/regolamento-v1.0-alpha.md"
    f.write_text(f.read_text(encoding="utf-8").replace("## 7. Fase di Valutazione", "## 17. Fase di Valutazione"),
                 encoding="utf-8")
    e = RulesEngine(root, EXTRA)
    e.build()
    assert not issues(e, "skipped") and not issues(e, "mismatch") and e.rule("17.8")


def test_a_whitelisted_key_that_disappears_is_an_error(tmp_path):
    root = copy_sources(tmp_path)
    edit_json(root / "data/balance.json", lambda d: d["globals"].pop("starting_life"))
    e = RulesEngine(root, EXTRA)
    e.build()
    assert any("starting_life" in m for m in issues(e, "error"))


def test_data_changed_after_the_export_marks_the_texts(tmp_path):
    root = copy_sources(tmp_path)
    edit_json(root / "data/keyword.json", lambda d: None)        # same content, new bytes: a new hash
    e = RulesEngine(root, EXTRA)
    e.build()
    assert any("da rigenerare" in m for m in issues(e, "stale"))
    assert "(testo forse non aggiornato)" in e.index.cards.render(e.card("ARACNO")[0])


def test_without_the_export_the_data_descriptions_answer(tmp_path):
    root = copy_sources(tmp_path)
    extra = tmp_path / "extra"
    extra.mkdir()
    shutil.copy(EXTRA / "balance-whitelist.yaml", extra)
    e = RulesEngine(root, extra)
    e.build()
    assert any("non esportati" in m for m in issues(e, "stale"))
    card = e.card("ARACNO")[0]
    assert card.abilities[0].origin == "data" and "testo provvisorio" in e.index.cards.render(card)
