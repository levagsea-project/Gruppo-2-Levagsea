"""Progressive disclosure and the vault's settled points («Elementi Aperti › Punti fermi»)."""
from tests.conftest import make_lk


def test_progressive_search_sends_the_surface_and_says_there_is_more(mini_vault):
    lk = make_lk(mini_vault, "progressive")
    res = lk.search_lore("Chi è Gino?")
    gino = next(n for n in res.notes if n.title.startswith("«Gino"))
    assert gino.tiers == ["surface"] and "PROFONDOZZ" not in gino.text
    # the hint is an instruction, outside the note block (the blocks are data: a model ignored it there)
    assert "get_note" in res.instructions and "«Gino», Posatore" in res.instructions
    assert "get_note" not in gino.text


def test_progressive_get_note_sends_the_depth(mini_vault):
    note = make_lk(mini_vault, "progressive").get_note("Gino").notes[0]
    assert note.tiers == ["surface", "depth"] and "PROFONDOZZ" in note.text


def test_progressive_depth_still_finds_the_note(mini_vault):
    # the depth is indexed: a question about it reaches the note, which then shows only its surface
    note = make_lk(mini_vault, "progressive").search_lore("PROFONDOZZ").notes[0]
    assert note.title.startswith("«Gino") and "PROFONDOZZ" not in note.text


def test_full_and_surface_unchanged(mini_vault):
    assert "PROFONDOZZ" in make_lk(mini_vault, "full").search_lore("Chi è Gino?").notes[0].text
    surface = make_lk(mini_vault, "surface")
    assert "PROFONDOZZ" not in surface.get_note("Gino").notes[0].text
    assert "get_note" not in surface.search_lore("Chi è Gino?").instructions      # nothing more to promise


def test_settled_point_attached_when_the_question_calls_it(mini_vault):
    lk = make_lk(mini_vault)
    assert "nessun posatore è un sovrano" in lk.search_lore("Gino è un sovrano?").instructions
    assert "sovrano" not in lk.search_lore("Chi è Gino?").instructions       # only when called


def test_settled_point_answers_instead_of_silence(mini_vault):
    r = make_lk(mini_vault).search_lore("Chi regna?")
    assert r.status == "notes" and r.notes[0].title == "Punti fermi"
    assert "Nessun posatore è un sovrano." in r.notes[0].text
    assert "Spiegazione per gli autori" not in r.notes[0].text and "regna" not in r.notes[0].text
