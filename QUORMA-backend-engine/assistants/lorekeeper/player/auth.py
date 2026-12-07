"""The service token: checked here against the backend's public keys (`GET /auth/jwks.json`), never sent anywhere but
back to the backend. ES256, audience `assistants`, issuer `quorma-backend`, 15 minutes (backend decision
`2026-12-06-service-tokens`). The keys are cached; an unknown `kid` (the backend restarted with a new key) fetches them
again, at most once every `REFRESH_SECONDS`.
"""
from __future__ import annotations

import json
import logging
import threading
import time
import urllib.error
import urllib.request
from dataclasses import dataclass

import jwt
from jwt import PyJWK

log = logging.getLogger("lorekeeper")

AUDIENCE = "assistants"
ISSUER = "quorma-backend"
SCOPE = "collection:read matches:read"
REFRESH_SECONDS = 30
TIMEOUT_SECONDS = 5


@dataclass(frozen=True)
class Player:
    """A checked token: who the player is (`sub`, for the rate limit and the cache) and the token to forward."""
    sub: str
    token: str


class Verifier:
    def __init__(self, backend_url: str, fetch=None):
        self.jwks_url = backend_url.rstrip("/") + "/auth/jwks.json"
        self._fetch = fetch or self._http_fetch
        self._keys: dict[str, PyJWK] = {}
        self._fetched_at = 0.0
        self._lock = threading.Lock()

    def _http_fetch(self) -> dict:
        with urllib.request.urlopen(self.jwks_url, timeout=TIMEOUT_SECONDS) as r:
            return json.load(r)

    def _refresh(self) -> None:
        with self._lock:
            if time.monotonic() - self._fetched_at < REFRESH_SECONDS and self._keys:
                return
            self._fetched_at = time.monotonic()
            try:
                keys = self._fetch().get("keys", [])
            except (urllib.error.URLError, OSError, ValueError) as e:
                log.warning("service token keys not fetched: %s", e)
                return
            self._keys = {k["kid"]: PyJWK(k, algorithm="ES256") for k in keys if k.get("kid") and k.get("kty") == "EC"}

    def _key(self, kid: str | None) -> PyJWK | None:
        if kid and kid not in self._keys:
            self._refresh()
        return self._keys.get(kid) if kid else None

    def verify(self, token: str | None) -> Player | None:
        """The player of a valid token, None for no token or any invalid one (expired, other key, other audience)."""
        if not token:
            return None
        try:
            kid = jwt.get_unverified_header(token).get("kid")
            key = self._key(kid)
            if key is None:
                return None
            claims = jwt.decode(token, key.key, algorithms=["ES256"], audience=AUDIENCE, issuer=ISSUER,
                                options={"require": ["exp", "iat", "sub", "aud", "iss"]})
        except jwt.PyJWTError:
            return None
        if claims.get("scope") != SCOPE:
            return None
        return Player(sub=str(claims["sub"]), token=token)
