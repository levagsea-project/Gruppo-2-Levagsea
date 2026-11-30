import os
from pathlib import Path

import pytest

from lorekeeper.lore.index import Engine
from lorekeeper.lore.tools import Lorekeeper

REAL_VAULT = Path(os.environ.get("VAULT_PATH", Path(__file__).resolve().parents[3] / "QUORMA-vault"))

CARD = """---
id: T-1
titolo: "«Gino», Posatore"
fazione: Resistenza Umana
rango: "10"
seme: Vincolo
sottofazione: Segnaterra
can: CAN-900
categoria: Carta
definizione: "Posatore di segnali sulla strada del vento."
aliases:
  - "Gino"
---

# «Gino», Posatore

> [!quote] Testo di colore
> «Il vento porta via i segnali.» — «Gino», posatore, Strada del Vento

> [!info] Lore interna
> Gino conosce il [[Faro cieco|faro]] e la [[Porta nascosta]] segreta del vento, e custodisce PROFONDOZZ.

> [!info] Rivela / Nasconde
> **Rivela:** che il vento ha una direzione.
> **Nasconde:** chi gli ha insegnato il mestiere; dove porti la strada.

> [!info] Descrizione dell'illustrazione
> - **Soggetto:** uomo con un palo ILLUSTRAZIONEZZ.

> [!info] Intento per l'abilità
> **Temi:** INTENTOZZ
"""
CANON = """---
can: CAN-901
categoria: Luogo
aliases:
  - "Faro"
---

# Faro cieco

Torre spenta sul crinale, che nessuno ricorda di aver acceso.%% Nata dalla carta di Gino: COMMENTOZZ.%%

%%
## Per gli autori
BLOCCOZZ
%%
"""
CANON2 = """---
can: CAN-902
categoria: Luogo
definizione: "Porta sul retro del mondo."
---

# Porta nascosta
"""
LORE = """---
tipo: lore
stato: Approvata
---

# Cronologia

Preambolo.

## 1. LA PRIMA ERA

Gli antichi costruirono la città di vetro. Vedi [[Faro cieco]] e [[Non esiste]].

## 2. LA SECONDA ERA

Poi venne il silenzio. Il vento soffiava sulla città di vetro e nessuno sapeva perché. Il vento soffiava sulla città di vetro e nessuno sapeva perché. Il vento soffiava sulla città di vetro e nessuno sapeva perché. Il vento soffiava sulla città di vetro e nessuno sapeva perché. Il vento soffiava sulla città di vetro e nessuno sapeva perché. Il vento soffiava sulla città di vetro e nessuno sapeva perché. Il vento soffiava sulla città di vetro e nessuno sapeva perché. Il vento soffiava sulla città di vetro e nessuno sapeva perché. Il vento soffiava sulla città di vetro e nessuno sapeva perché. Il vento soffiava sulla città di vetro e nessuno sapeva perché. Il vento soffiava sulla città di vetro e nessuno sapeva perché. Il vento soffiava sulla città di vetro e nessuno sapeva perché. Il vento soffiava sulla città di vetro e nessuno sapeva perché. Il vento soffiava sulla città di vetro e nessuno sapeva perché. Il vento soffiava sulla città di vetro e nessuno sapeva perché. Il vento soffiava sulla città di vetro e nessuno sapeva perché. Il vento soffiava sulla città di vetro e nessuno sapeva perché. Il vento soffiava sulla città di vetro e nessuno sapeva perché. Il vento soffiava sulla città di vetro e nessuno sapeva perché. Il vento soffiava sulla città di vetro e nessuno sapeva perché. Il vento soffiava sulla città di vetro e nessuno sapeva perché. Il vento soffiava sulla città di vetro e nessuno sapeva perché. Il vento soffiava sulla città di vetro e nessuno sapeva perché. Il vento soffiava sulla città di vetro e nessuno sapeva perché. Il vento soffiava sulla città di vetro e nessuno sapeva perché. 
"""
SHORT_LORE = """---
tipo: lore
---

# Semi

Due semi, il vento e la pietra.

## Dettagli

Breve.
"""
MYST = """---
tipo: lore
---

# Elementi Aperti

## Punti consolidati

- **Architettura**: roba da autori.

## Punti fermi

Spiegazione per gli autori.

- **sovrano, regna**: nessun posatore è un sovrano.

## Ciò che nessuno nel mondo sa

- **Natura del potere**: una spiegazione esiste, ma nessuno nel mondo la possiede.
- **Il Re Perduto**: figura incerta; nessuno sa se sia esistito.%% Nessuna carta deve dirlo.%%

## Per gli autori

- **Dettagli secondari**: roba da autori.
"""
TRAMA = """---
tags: [trame, riservato-autori]
---

# Scala Segreta

Risposta di lavoro: SEGRETOZZ
"""


@pytest.fixture()
def mini_vault(tmp_path):
    for rel, text in {
        "Cards/«Gino», Posatore.md": CARD, "Lore/Canone/Faro cieco.md": CANON, "Lore/Canone/Porta nascosta.md": CANON2,
        "Lore/Cronologia.md": LORE, "Lore/Elementi Aperti.md": MYST, "Lore/Semi.md": SHORT_LORE, "Trame/Scala Segreta.md": TRAMA,
        "Strumenti/Prompt.md": "# Prompt\nSTRUMENTOZZ\n", "Hub.md": "# Hub\nHUBZZ\n",
    }.items():
        p = tmp_path / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text.replace("\n", "\r\n") if "Faro" in rel else text, encoding="utf-8", newline="")
    return tmp_path


def make_lk(vault, disclosure="full"):
    e = Engine(vault, disclosure)
    e.build()
    return Lorekeeper(e)


@pytest.fixture()
def lk(mini_vault):
    return make_lk(mini_vault)


@pytest.fixture(scope="session")
def real_lk():
    if not REAL_VAULT.is_dir():
        pytest.skip("real vault not found")
    return make_lk(REAL_VAULT)
