from lorekeeper.lore.parser import callouts, parse_vault, split_gaps, split_quote


def test_walks_only_lore(mini_vault):
    v = parse_vault(mini_vault)
    ids = {d.id for d in v.docs}
    assert "«Gino», Posatore" in ids and "Faro cieco" in ids
    assert not any("Scala Segreta" in i or "Prompt" in i or "Hub" in i for i in ids)   # Trame, Strumenti, root


def test_card_fields(mini_vault):
    d = next(d for d in parse_vault(mini_vault).docs if d.id.startswith("«Gino"))
    assert d.quote == "«Il vento porta via i segnali.»"
    assert d.quote_attribution == "«Gino», posatore, Strada del Vento"
    assert d.rivela == "che il vento ha una direzione."
    assert d.nasconde == ["chi gli ha insegnato il mestiere", "dove porti la strada"]
    assert "ILLUSTRAZIONEZZ" not in repr(d) and "INTENTOZZ" not in repr(d)


def test_canon_note_content_is_the_body(mini_vault):
    docs = {d.id: d for d in parse_vault(mini_vault).docs}
    assert docs["Faro cieco"].body.startswith("Torre spenta")          # CRLF file, text in the body
    assert docs["Porta nascosta"].body.startswith("Porta sul retro")   # old form: definizione in the frontmatter


def test_comments_are_authors_remarks(mini_vault):
    text = repr(parse_vault(mini_vault).docs)
    assert "COMMENTOZZ" not in text and "BLOCCOZZ" not in text and "Per gli autori" not in text
    assert "acceso." in text                                            # the sentence around an inline comment stays


def test_split_note_by_heading_only_when_long(mini_vault):
    docs = parse_vault(mini_vault).docs
    assert [d.id for d in docs if d.note == "Cronologia"] == [
        "Cronologia", "Cronologia › 1. LA PRIMA ERA", "Cronologia › 2. LA SECONDA ERA"]
    assert [d.id for d in docs if d.note == "Semi"] == ["Semi"]        # short: one piece, headings included


def test_links_aliases_and_unresolved(mini_vault):
    v = parse_vault(mini_vault)
    assert v.out_links["«Gino», Posatore"] == {"Faro cieco", "Porta nascosta"}
    assert v.back_links["Faro cieco"] == {"«Gino», Posatore", "Cronologia"}
    assert list(v.report["unresolved_links"]) == ["Non esiste"]


def test_links_are_case_and_normalisation_insensitive(tmp_path):
    (tmp_path / "Lore" / "Canone").mkdir(parents=True)
    (tmp_path / "Lore" / "Canone" / "Ré di Pietra.md").write_text("---\ndefinizione: x\n---\n", encoding="utf-8")  # NFD name
    (tmp_path / "Lore" / "Canone" / "Altro.md").write_text("---\ndefinizione: vedi [[RÉ DI PIETRA]]\n---\n", encoding="utf-8")
    v = parse_vault(tmp_path)
    assert not v.report["unresolved_links"] and v.out_links["Altro"]


def test_unknown_frontmatter_key_is_a_warning(tmp_path):
    (tmp_path / "Lore" / "Canone").mkdir(parents=True)
    (tmp_path / "Lore" / "Canone" / "A.md").write_text("---\ndefinizione: x\nnuovo_campo: 1\n---\n", encoding="utf-8")
    v = parse_vault(tmp_path)
    assert any("nuovo_campo" in w for w in v.report["warnings"]) and len(v.docs) == 1


def test_canon_note_voice_and_gaps_from_callouts(tmp_path):
    (tmp_path / "Lore" / "Canone").mkdir(parents=True)
    (tmp_path / "Lore" / "Canone" / "Pozzo.md").write_text(
        "---\ncan: CAN-1\n---\n\n# Pozzo\n\nPozzo asciutto ai margini.\n\n"
        "> [!quote] Testo di colore\n> «L'acqua torna quando vuole.» — Guardiano del [[Pozzo]]\n\n"
        "> [!info] Nasconde\n> - dove sia andata l'acqua\n> - chi l'ha scavato.\n\n"
        "## Glossario\n\n- **Secchio** — Quello che resta.\n", encoding="utf-8")
    d = parse_vault(tmp_path).docs[0]
    assert d.quote == "«L'acqua torna quando vuole.»" and d.quote_attribution == "Guardiano del [[Pozzo]]"
    assert d.nasconde == ["dove sia andata l'acqua", "chi l'ha scavato"]
    assert "Testo di colore" not in d.body and "acqua" not in d.body and "Secchio" in d.body


def test_bad_frontmatter_does_not_fail(tmp_path):
    (tmp_path / "Lore" / "Canone").mkdir(parents=True)
    (tmp_path / "Lore" / "Canone" / "A.md").write_text("---\na: [\n---\nTesto\n", encoding="utf-8")
    assert any("bad frontmatter" in w for w in parse_vault(tmp_path).report["warnings"])


def test_helpers():
    assert split_quote("«a b» — Registro di Calce") == ("«a b»", "Registro di Calce")
    assert split_quote("senza autore") == ("senza autore", "")
    assert split_gaps("uno; due.") == ["uno", "due"]
    assert callouts("> [!info] Lore interna\n> riga\n\n> [!quote] Altro\n> x") == {"lore interna": "riga", "altro": "x"}


def test_real_vault_has_no_unresolved_links_and_skips_trame(real_lk):
    v = real_lk.engine.index.vault
    assert v.report["docs"] > 250 and not v.report["unresolved_links"]
    assert not any(d.id.startswith("Scala ") for d in v.docs)
