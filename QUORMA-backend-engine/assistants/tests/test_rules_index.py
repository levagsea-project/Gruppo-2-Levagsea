"""L'Arbitro: the rules pack (built from the repository's rules and data) and the index the server runs on it.

Runtime tests use the committed pack, the one that ships. Builder tests change a copy of the sources in a temporary
folder; they need the ability export (`cd web && npm run export-abilities`) and skip without it.
"""
import json
import re
import shutil
from pathlib import Path

import pytest

from lorekeeper.rules import evalset, pack, ruleset
from lorekeeper.rules.index import RulesEngine
from lorekeeper.rules.whitelist import select

ASSISTANTS = Path(__file__).resolve().parents[1]
ROOT = ASSISTANTS.parent                     # QUORMA-backend-engine
EXTRA = ASSISTANTS / "rules_data"
PACK = EXTRA / pack.PACK_NAME
EXPORT = ASSISTANTS / ".cache" / "ability-texts.it.json"

needs_repo = pytest.mark.skipif(not (ROOT / "docs" / "rules").is_dir(), reason="needs the QUORMA-backend-engine checkout")
needs_export = pytest.mark.skipif(not EXPORT.is_file(), reason="needs the ability export: cd web && npm run export-abilities")


@pytest.fixture(scope="module")
def engine():
    e = RulesEngine(PACK)
    e.build()
    return e


def copy_sources(tmp: Path) -> Path:
    """The rule sources in a temporary folder, to change them without touching the repository."""
    for sub in ("docs/rules", "data", "data/sets", "data/labels"):
        (tmp / sub).mkdir(parents=True, exist_ok=True)
        for f in (ROOT / sub).iterdir():
            if f.is_file() and f.suffix in (".md", ".json"):
                shutil.copy(f, tmp / sub / f.name)
    return tmp


def edit_json(path: Path, change) -> None:
    d = json.loads(path.read_text(encoding="utf-8"))
    change(d)
    path.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding="utf-8")


def edit_ruleset(root: Path, old: str, new: str) -> None:
    """The ruleset is not an input of the ability export: changing it tests a mismatch alone (changing the data
    would also make the export stale, which blocks the pack by itself)."""
    f = root / "docs/rules/regolamento-v1.0-alpha.md"
    text = f.read_text(encoding="utf-8")
    assert old in text
    f.write_text(text.replace(old, new, 1), encoding="utf-8")


def bump_pair_multiplier(root: Path) -> None:
    """Moves the ruleset's Pair multiplier 50 per-mille away from the data, whatever the current balance says."""
    f = root / "docs/rules/regolamento-v1.0-alpha.md"
    m = re.search(r"\| Le 2 creature della coppia \| ×\[(\d),(\d{3})\] \|", f.read_text(encoding="utf-8"))
    assert m, "the Pair row of the hand table"
    value = int(m.group(1) + m.group(2)) + 50
    edit_ruleset(root, m.group(0), f"| Le 2 creature della coppia | ×[{value // 1000},{value % 1000:03d}] |")


def build(root: Path, **kw) -> pack.Built:
    return pack.build(root, EXTRA, EXPORT, **kw)


def kinds(b: pack.Built, kind: str) -> list[str]:
    return [i.message for i in b.issues if i.kind == kind]


# ------------------------------------------------------------------------------------------------- the ruleset
@needs_repo
def test_rules_are_numbered_from_the_file():
    rules = {r.ref: r for r in ruleset.parse((ROOT / "docs/rules/regolamento-v1.0-alpha.md").read_text(encoding="utf-8"))}
    assert {"0", "0.1", "1.1", "4.1.1", "7.3.1", "7.4.5", "9.6"} <= set(rules)
    assert rules["7.3.1"].parent.startswith("7.") and "|" in rules["7.3.1"].text      # the table stays with its item


def test_examples_are_split_from_the_rule():
    from lorekeeper.rules.documents import split_examples
    text, examples = split_examples("Lo spill si calcola così.\n> **Esempio.** Con ATK 3000\n> e DEF 1800 avanzano 1200.\nAltro.")
    assert text == "Lo spill si calcola così.\nAltro." and examples == ["Con ATK 3000 e DEF 1800 avanzano 1200."]


def test_the_model_never_gets_the_examples(engine):
    spill = engine.rule("9.6")[0]
    assert spill.examples and "3000" in spill.examples[0] and "3000" not in spill.text
    assert all("Esempio" not in d.text for d in engine.index.docs)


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


# ------------------------------------------------------------------------------------------------- the pack
@needs_repo
def test_the_committed_pack_is_current():
    """Fails when the ruleset, the data, the whitelist or the frontend's composer changed without a new pack:
    cd web && npm run export-abilities, then python -m lorekeeper rules-pack."""
    assert pack.stale_inputs(json.loads(PACK.read_text(encoding="utf-8")), ROOT, EXTRA) == []


def test_the_pack_holds_nothing_internal():
    text = PACK.read_text(encoding="utf-8")
    for word in ("stat_cost", "stat cost", "allowed_ranks", "favours", "x_range", "testing_protocol", "target_win_rate",
                 "max_built_in", "parked", "KNOWN-ISSUES", "engine-readings", "open_decisions"):
        assert word not in text


def test_the_pack_kinds(engine):
    r = engine.report()
    assert r["stamp"].startswith("regolamento v1.0-alpha, dati del ")
    assert set(r["kinds"]) == {"regola", "parola_chiave", "evoluzione", "sinergia", "valori"}
    assert r["cards"] == 150 and r["open_mismatches"] == 0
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


# ------------------------------------------------------------------------------------------------- the builder
@needs_repo
@needs_export
def test_the_repository_builds_a_pack_with_no_issues():
    b = build(ROOT)
    assert b.pack is not None and not b.issues


@needs_repo
@needs_export
def test_a_hand_multiplier_that_differs_blocks_the_pack(tmp_path):
    root = copy_sources(tmp_path)
    bump_pair_multiplier(root)
    b = build(root)
    assert b.pack is None and kinds(b, "mismatch") == [m for m in kinds(b, "mismatch") if "Coppia" in m] != []


@needs_repo
@needs_export
def test_allow_mismatch_writes_the_mismatch_into_the_pack(tmp_path):
    root = copy_sources(tmp_path)
    bump_pair_multiplier(root)
    b = build(root, allow_mismatch=True)
    assert b.pack is not None and b.pack["open_mismatches"]
    out = tmp_path / "pack.json"
    pack.write(b.pack, out)
    e = RulesEngine(out)
    e.build()
    assert e.issues_for(["§7.3.1"]) and e.issues_for(["valori:mani"])       # attached to the answers that touch it


@needs_repo
@needs_export
def test_a_synergy_value_that_differs_is_reported(tmp_path):
    root = copy_sources(tmp_path)
    edit_json(root / "data/balance.json", lambda d: d["synergies"]["VINCOLO_3"].update(atk=700))
    b = build(root)
    # the ruleset's table and the data's own description both disagree with the new value
    assert len([m for m in kinds(b, "mismatch") if "VINCOLO_3" in m or "Vincolo 3" in m]) >= 2


@needs_repo
@needs_export
def test_the_checks_survive_a_renumbering(tmp_path):
    root = copy_sources(tmp_path)
    f = root / "docs/rules/regolamento-v1.0-alpha.md"
    text = f.read_text(encoding="utf-8").replace("## 9. Fase di Combattimento", "## 19. Fase di Combattimento")
    f.write_text(text.replace("### 7.3 Attaccanti", "### 17.3 Attaccanti"), encoding="utf-8")
    b = build(root)
    assert b.pack is not None and not b.issues
    refs = {d["ref"] for d in b.pack["documents"]}
    assert {"19.1", "19.6", "17.3.1"} <= refs          # the advantage rule, the spill rule, the hand table


@needs_repo
@needs_export
def test_a_whitelisted_key_that_disappears_is_an_error(tmp_path):
    root = copy_sources(tmp_path)
    edit_json(root / "data/balance.json", lambda d: d["globals"].pop("starting_life"))
    b = build(root)
    assert b.pack is None and any("starting_life" in m for m in kinds(b, "error"))


@needs_repo
@needs_export
def test_data_changed_after_the_export_blocks_the_pack(tmp_path):
    root = copy_sources(tmp_path)
    edit_json(root / "data/keyword.json", lambda d: None)        # same content, new bytes: a new fingerprint
    b = build(root)
    assert b.pack is None and any("da rigenerare" in m for m in kinds(b, "stale"))


@needs_repo
def test_without_the_export_no_pack(tmp_path):
    b = pack.build(ROOT, EXTRA, tmp_path / "none.json")
    assert b.pack is None and any("non esportati" in m for m in kinds(b, "stale"))


@needs_repo
@needs_export
def test_check_names_what_changed(tmp_path):
    root = copy_sources(tmp_path)
    b = build(root)
    edit_json(root / "data/balance.json", lambda d: d["globals"].update(starting_life=12000))   # same value, new bytes
    (root / "docs/rules/regolamento-v1.1.md").write_text("# nuovo", encoding="utf-8")
    changed = pack.stale_inputs(b.pack, root, EXTRA)
    assert "data/balance.json" in changed and "docs/rules/regolamento-v1.1.md (nuovo)" in changed
