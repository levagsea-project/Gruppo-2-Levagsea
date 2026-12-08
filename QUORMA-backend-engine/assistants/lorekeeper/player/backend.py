"""The backend at runtime, for the player's own data: `GET /matches`, `GET /matches/{id}`, the replay and
`GET /collection`, each with the player's service token. Errors become a kind the tools turn into a line the model
can say (log in again, not your game, another engine version, engine down)."""
from __future__ import annotations

import json
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import OrderedDict

LANGUAGE = "it"
TIMEOUT_SECONDS = 20          # a replay asks the engine to play the game again
REPLAY_CACHE = 32             # replays kept in memory, by (player, series, game)
REPLAY_TTL_SECONDS = 600


class PlayerDataError(RuntimeError):
    """kind: login | not_found | engine_version | engine_down | backend_down | other."""

    def __init__(self, kind: str):
        super().__init__(kind)
        self.kind = kind


class PlayerBackend:
    def __init__(self, base_url: str, opener=None):
        self.base = base_url.rstrip("/")
        self._open = opener or urllib.request.urlopen
        self._replays: OrderedDict[tuple, tuple[float, dict]] = OrderedDict()
        self._lock = threading.Lock()

    def _get(self, path: str, token: str) -> dict | list:
        req = urllib.request.Request(self.base + path, headers={
            "Accept-Language": LANGUAGE, "Authorization": f"Bearer {token}", "Accept": "application/json"})
        try:
            with self._open(req, timeout=TIMEOUT_SECONDS) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            kind = {401: "login", 403: "login", 404: "not_found", 409: "engine_version",
                    503: "engine_down"}.get(e.code, "other")
            raise PlayerDataError(kind) from e
        except (urllib.error.URLError, OSError, ValueError) as e:
            raise PlayerDataError("backend_down") from e

    def matches(self, token: str, size: int = 5) -> list[dict]:
        return self._get(f"/matches?page=0&size={int(size)}", token)  # type: ignore[return-value]

    def series(self, token: str, series_id: str) -> dict:
        return self._get(f"/matches/{urllib.parse.quote(series_id, safe='')}", token)  # type: ignore[return-value]

    def replay(self, token: str, sub: str, series_id: str, game: int) -> dict:
        key = (sub, series_id, game)
        now = time.monotonic()
        with self._lock:
            hit = self._replays.get(key)
            if hit and now - hit[0] < REPLAY_TTL_SECONDS:
                self._replays.move_to_end(key)
                return hit[1]
        data = self._get(f"/matches/{urllib.parse.quote(series_id, safe='')}/games/{int(game)}/replay", token)
        with self._lock:
            self._replays[key] = (now, data)  # type: ignore[assignment]
            while len(self._replays) > REPLAY_CACHE:
                self._replays.popitem(last=False)
        return data  # type: ignore[return-value]

    def collection(self, token: str) -> dict:
        return self._get("/collection", token)  # type: ignore[return-value]
