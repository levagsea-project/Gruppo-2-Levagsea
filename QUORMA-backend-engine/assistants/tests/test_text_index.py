from lorekeeper.core.text import content_words, stems, words


def test_elision_and_apostrophes():
    assert words("dell'Imbarco l’Archivio") == ["dell", "imbarco", "l", "archivio"]
    assert stems("l'Archivio") == stems("Archivio")


def test_accents_and_case():
    assert words("Relè Più") == ["rele", "piu"]
    assert content_words("Che cos'è il Relè 4") == ["rele", "4"]


def test_exact_title_and_alias(lk):
    assert lk.search_lore("Chi è Gino?").notes[0].title == "«Gino», Posatore"
    assert lk.search_lore("parlami di Faro").notes[0].title == "Faro cieco"
    assert lk.search_lore("faro cieco").notes[0].title == "Faro cieco"


def test_stemming_matches_plural(lk):
    r = lk.search_lore("quale segnale porta il vento?")
    assert r.status == "notes" and r.notes[0].title == "«Gino», Posatore"


def test_canon_found_by_definizione_only(lk):
    assert lk.search_lore("la torre spenta sul crinale").notes[0].title == "Faro cieco"


def test_section_found_by_heading(lk):
    assert lk.search_lore("com'era la seconda era?").notes[0].title == "Cronologia › 2. LA SECONDA ERA"


def test_silence_when_nothing_matches(lk):
    assert lk.search_lore("dragoni di ghiaccio sulla luna").status == "silence"


def test_unindexed_text_is_not_searchable(lk):
    for word in ("ILLUSTRAZIONEZZ", "INTENTOZZ", "SEGRETOZZ", "STRUMENTOZZ", "HUBZZ"):
        assert lk.search_lore(f"parlami di {word}").status == "silence"
