"""The game text as the backend serves it: what the rules pack is built from, read by `python -m lorekeeper rules-pack`
(never by the server).

Four public endpoints, no credentials: the ruleset (`GET /ruleset`), the Italian labels (`GET /labels/it`), the glossary
(`GET /glossary`, keywords, Evolutions, hands, suit synergies, the public balance values) and the catalogue of released
cards (`GET /cards`, never a draft). The backend resolves every number and composes every sentence; nothing here works a
value out or parses a game file. If the backend ever closes an endpoint, `QUORMA_TOKEN` is sent as a bearer token.
"""
from __future__ import annotations

import json
import urllib.error
import urllib.request
from dataclasses import dataclass
from datetime import date

LANGUAGE = "it"
TIMEOUT_SECONDS = 30


class BackendError(RuntimeError):
    """The backend could not be read: the message says what to do."""


@dataclass
class GameText:
    base_url: str
    ruleset: dict
    labels: dict[str, str]
    glossary: dict
    cards: list[dict]
    revisions: dict[str, str]        # what each part was built from: recorded in the pack, compared by `--check`
    built: str                       # the date the text was read: what every answer says it comes from

    @property
    def version(self) -> str:
        return self.ruleset["version"]

    @property
    def stamp(self) -> str:
        return f"regolamento v{self.version}, dati del {self.built}"

    def label(self, key: str, values: dict | None = None) -> str:
        """A label with its `{placeholders}` filled; the key itself when the label does not exist."""
        text = self.labels.get(key, key)
        return fill(text, values or {})


def fill(text: str, values: dict) -> str:
    out = text
    for name, value in values.items():
        out = out.replace("{" + name + "}", str(value))
    return out


def _get(base_url: str, path: str, token: str | None) -> dict:
    request = urllib.request.Request(base_url.rstrip("/") + path, headers={"Accept-Language": LANGUAGE})
    if token:
        request.add_header("Authorization", f"Bearer {token}")
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
            return json.load(response)
    except urllib.error.HTTPError as e:
        hint = " (the endpoint wants a token: set QUORMA_TOKEN)" if e.code in (401, 403) else ""
        raise BackendError(f"GET {path} answered {e.code}{hint}") from e
    except (urllib.error.URLError, OSError) as e:
        raise BackendError(f"the backend does not answer at {base_url}: start the stack (docker compose up) with the set "
                           f"files loaded, or set QUORMA_BACKEND ({e})") from e


def fetch(base_url: str, token: str | None = None) -> GameText:
    ruleset = _get(base_url, "/ruleset", token)
    labels = _get(base_url, f"/labels/{LANGUAGE}", token)
    glossary = _get(base_url, "/glossary", token)
    catalogue = _get(base_url, "/cards", token)
    if not catalogue["cards"]:
        raise BackendError("the catalogue is empty: load the set files (CATALOGUE_BOOTSTRAP_PATH) and check that the "
                           "sets are not drafts")
    return GameText(
        base_url=base_url, ruleset=ruleset, labels=labels["labels"], glossary=glossary, cards=catalogue["cards"],
        revisions={"ruleset": ruleset["hash"], "labels": labels["revision"], "glossary": glossary["revision"],
                   "cards": catalogue["revision"]},
        built=date.today().isoformat())
