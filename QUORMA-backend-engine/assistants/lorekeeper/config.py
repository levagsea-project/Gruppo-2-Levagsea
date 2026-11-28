"""Settings from the environment."""
import os
from pathlib import Path


def vault_path() -> Path:
    if os.environ.get("VAULT_PATH"):          # the default is a repo-checkout path: computed only when needed
        return Path(os.environ["VAULT_PATH"])
    return Path(__file__).resolve().parents[3] / "QUORMA-vault"


def rules_pack_path() -> Path:
    """RULES_PACK: the rules pack the server reads (default rules_data/rules-pack.it.json beside this package; the
    container sets /app/rules_data/rules-pack.it.json)."""
    from .rules.pack import PACK_NAME
    return Path(os.environ.get("RULES_PACK") or Path(__file__).resolve().parents[1] / "rules_data" / PACK_NAME)


def rules_engine():
    """The rules engine (l'Arbitro): the pack, nothing else."""
    from .rules.index import RulesEngine
    return RulesEngine(rules_pack_path())


def rules_pack_sources() -> dict:
    """Where `rules-pack` builds from (a repository checkout, never the container).

    RULES_ROOT       the folder with docs/rules/ and data/ (default: the QUORMA-backend-engine around this folder)
    RULES_DATA       this folder's rules_data/ (the balance whitelist)
    RULES_ABILITIES  the ability export (default .cache/ability-texts.it.json, written by `npm run export-abilities`)
    RULES_FILE       a ruleset file instead of the highest regolamento-v*.md version
    """
    here = Path(__file__).resolve()
    return {"root": Path(os.environ.get("RULES_ROOT") or here.parents[2]),
            "extra": Path(os.environ.get("RULES_DATA") or here.parents[1] / "rules_data"),
            "export": Path(os.environ.get("RULES_ABILITIES") or here.parents[1] / ".cache" / "ability-texts.it.json"),
            "ruleset_override": os.environ.get("RULES_FILE") or None}


DISCLOSURES = ("full", "progressive", "surface")


def disclosure() -> str:
    """full: every result sends the depth tier. progressive (default): search sends the surface, get_note the depth,
    so the depth is reached by asking for one note. surface: the depth is never sent nor indexed."""
    v = os.environ.get("DISCLOSURE", "progressive").strip().lower()
    if v not in DISCLOSURES:
        raise SystemExit(f"DISCLOSURE must be one of {DISCLOSURES}, got {v!r}")
    return v


def engine():
    """The Engine with the settings from the environment, including the optional embeddings.

    EMBED_URL        Ollama-compatible endpoint for /api/embed (default http://localhost:11434; "off" disables it)
    EMBED_MODEL      embedding model (default bge-m3: multilingual, measured on the vault)
    EMBED_CACHE      SQLite file for the vectors (default assistants/.cache/vectors.sqlite; "off" = no cache)
    EMBED_MIN_SCORE  cosine similarity under which a note does not count as found (default 0.43, tuned for bge-m3)
    """
    from .core import embed
    from .lore.index import Engine
    e = Engine(vault_path(), disclosure())
    url = os.environ.get("EMBED_URL", "http://localhost:11434").strip()
    if url.lower() in ("", "off", "none", "0"):
        return e
    e.embedder = embed.Embedder(url, os.environ.get("EMBED_MODEL", "bge-m3").strip())
    cache = os.environ.get("EMBED_CACHE", str(Path(__file__).resolve().parents[1] / ".cache" / "vectors.sqlite")).strip()
    e.cache = embed.VectorCache(None if cache.lower() in ("", "off", "none") else Path(cache))
    e.min_vector_score = float(os.environ.get("EMBED_MIN_SCORE", "0.43"))
    return e
