"""Settings from the environment."""
import os
from pathlib import Path


def vault_path() -> Path:
    if os.environ.get("VAULT_PATH"):          # the default is a repo-checkout path: computed only when needed
        return Path(os.environ["VAULT_PATH"])
    return Path(__file__).resolve().parents[3] / "QUORMA-vault"


def rules_engine():
    """The rules engine (l'Arbitro) with the settings from the environment.

    RULES_ROOT   the folder with docs/rules/, data/ and docs/KNOWN-ISSUES.md (default: this QUORMA-backend-engine)
    RULES_DATA   lorekeeper's own rules files: the balance whitelist and the exported ability texts (default rules_data/)
    RULES_FILE   a ruleset file to use instead of the highest regolamento-v*.md version
    """
    from .rules.index import RulesEngine
    here = Path(__file__).resolve()
    root = Path(os.environ.get("RULES_ROOT") or here.parents[2])
    extra = Path(os.environ.get("RULES_DATA") or here.parents[1] / "rules_data")
    return RulesEngine(root, extra, os.environ.get("RULES_FILE") or None)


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
