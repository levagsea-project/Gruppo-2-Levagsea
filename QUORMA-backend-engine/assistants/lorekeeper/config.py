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


def backend_url() -> str:
    """QUORMA_BACKEND: the backend `rules-pack` reads the game text from, and the server reads the player's games and
    cards from with their service token (default http://localhost:8080; the backend's internal address in the
    container)."""
    return os.environ.get("QUORMA_BACKEND") or "http://localhost:8080"


def backend_token() -> str | None:
    """QUORMA_TOKEN: a bearer token, sent only if set. The endpoints `rules-pack` reads are public today; if the backend
    ever closes one, setting this is the whole change here."""
    return os.environ.get("QUORMA_TOKEN") or None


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
    EMBED_TIMEOUT    seconds to wait for one batch of notes (default 300: Ollama on one CPU core is slow)
    """
    from .core import embed
    from .lore.index import Engine
    e = Engine(vault_path(), disclosure())
    url = os.environ.get("EMBED_URL", "http://localhost:11434").strip()
    if url.lower() in ("", "off", "none", "0"):
        return e
    e.embedder = embed.Embedder(url, os.environ.get("EMBED_MODEL", "bge-m3").strip(),
                                float(os.environ.get("EMBED_TIMEOUT", "300")))
    cache = os.environ.get("EMBED_CACHE", str(Path(__file__).resolve().parents[1] / ".cache" / "vectors.sqlite")).strip()
    e.cache = embed.VectorCache(None if cache.lower() in ("", "off", "none") else Path(cache))
    e.min_vector_score = float(os.environ.get("EMBED_MIN_SCORE", "0.43"))
    return e


def player_tools(rules, limiter):
    """L'Arbitro's tools on the player's own games and cards: the backend at QUORMA_BACKEND (in the container the
    backend's internal address), its public keys checked for every service token."""
    from .player.auth import Verifier
    from .player.backend import PlayerBackend
    from .player.tools import PlayerTools
    url = backend_url()
    return PlayerTools(rules, Verifier(url), PlayerBackend(url), limiter)
