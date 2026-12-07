"""HTTP plumbing every domain shares: the rate-limit key behind a proxy, DNS-rebinding protection, the JSON API for
the web page, and the built page with its Content Security Policy, security headers and optional CORS.

A domain brings a FastMCP app with its tools and calls `add_json_api` with its runners; `wrap_app` finishes the
Starlette app once for the whole service.
"""
from __future__ import annotations

import contextvars
import ipaddress
import os
import re
from collections.abc import Callable
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from mcp.server.fastmcp import Context, FastMCP
from mcp.server.transport_security import TransportSecuritySettings
from pydantic import BaseModel, ValidationError
from starlette.exceptions import HTTPException
from starlette.requests import Request
from starlette.responses import HTMLResponse, JSONResponse
from starlette.routing import Mount
from starlette.staticfiles import StaticFiles

MAX_BODY = 16_384     # bytes of a JSON API request: a question is at most 400 characters, `explored` at most 50 titles


# ---------------------------------------------------------------------------------------------- client identity
def trusted_proxies(spec: str | None = None) -> list:
    """TRUSTED_PROXIES: addresses or networks of the proxies in front (a load balancer), comma-separated."""
    spec = os.environ.get("TRUSTED_PROXIES", "") if spec is None else spec
    return [ipaddress.ip_network(x.strip(), strict=False) for x in spec.split(",") if x.strip()]


def _is_trusted(ip: str, nets: list) -> bool:
    try:
        a = ipaddress.ip_address(ip)
    except ValueError:
        return False
    return any(a in n for n in nets)


def client_ip(peer: str | None, forwarded_for: str | None, nets: list) -> str:
    """The player's address, for the rate limit. Behind a load balancer the peer is the balancer, and every player
    would share one limit; then the address comes from X-Forwarded-For, read from the right and skipping only the
    proxies in TRUSTED_PROXIES (anyone can write anything at the left of that header)."""
    if not peer:
        return "local"
    if not forwarded_for or not _is_trusted(peer, nets):
        return peer
    for hop in reversed([h.strip() for h in forwarded_for.split(",") if h.strip()]):
        if not _is_trusted(hop, nets):
            return hop
    return peer


def request_key(req: Request | None, nets: list) -> str:
    if req is None or not req.client:
        return "local"
    return client_ip(req.client.host, req.headers.get("x-forwarded-for"), nets)


def context_key(ctx: Context | None, nets: list) -> str:
    """Client identity of an MCP tool call (HTTP: see client_ip; one key on stdio)."""
    try:
        return request_key(ctx.request_context.request, nets)      # type: ignore[union-attr]
    except Exception:
        return "local"


# ---------------------------------------------------------------------------------------------- the player's token
# The player's service token for the tools that read their own data, from `Authorization: Bearer` of the request: the
# JSON API sets it around a tool call, an MCP tool reads it from its request. On stdio there is no request: a local
# client sets QUORMA_PLAYER_TOKEN instead. Never logged.
_BEARER: contextvars.ContextVar[str | None] = contextvars.ContextVar("bearer", default=None)


def bearer_of(req: Request | None) -> str | None:
    if req is None:
        return None
    auth = req.headers.get("authorization", "")
    scheme, _, token = auth.partition(" ")
    return token.strip() or None if scheme.lower() == "bearer" else None


def current_bearer(ctx: Context | None = None) -> str | None:
    """The token of the request being served: the JSON API's, an MCP call's, or QUORMA_PLAYER_TOKEN on stdio."""
    token = _BEARER.get()
    if token is None and ctx is not None:
        try:
            token = bearer_of(ctx.request_context.request)      # type: ignore[union-attr]
        except Exception:
            token = None
    return token or os.environ.get("QUORMA_PLAYER_TOKEN") or None


def transport_security() -> TransportSecuritySettings:
    """Locally the endpoint is reachable by Host header localhost/127.0.0.1 (DNS-rebinding protection stays on);
    ALLOWED_HOSTS adds more."""
    extra = [h for h in os.environ.get("ALLOWED_HOSTS", "").split(",") if h.strip()]
    return TransportSecuritySettings(
        enable_dns_rebinding_protection=True,
        allowed_hosts=["localhost", "localhost:*", "127.0.0.1", "127.0.0.1:*", "[::1]", "[::1]:*", *extra],
        allowed_origins=["http://localhost:*", "http://127.0.0.1:*"],
    )


# ---------------------------------------------------------------------------------------------- JSON API
# name -> (argument model, run(args, client key) -> result). The models refuse unknown fields; the MCP path is
# checked by FastMCP.
Runners = dict[str, tuple[type[BaseModel], Callable[[Any, str], BaseModel]]]


def add_json_api(mcp: FastMCP, prefix: str, runners: Runners, listing: Callable[[], dict], nets: list,
                 tools_from: FastMCP | None = None) -> None:
    """`GET {prefix}/tools`: `listing()` (the domain's instructions and prompt) plus the tools with their schemas,
    taken from the MCP tools (one source). `POST {prefix}/tools/{name}`: runs a tool with the same guard, rate limit
    and result as over MCP. The routes live on `mcp`; the tools listed come from `tools_from` when it is another
    domain's app (mounted elsewhere, see mount_mcp)."""
    source = tools_from or mcp

    @mcp.custom_route(f"{prefix}/tools", methods=["GET"])
    async def api_tools(request: Request) -> JSONResponse:
        tools = [{"name": t.name, "description": t.description, "input_schema": t.inputSchema,
                  "output_schema": t.outputSchema} for t in await source.list_tools()]
        return JSONResponse({**listing(), "tools": tools})

    @mcp.custom_route(f"{prefix}/tools/{{name}}", methods=["POST"])
    async def api_call(request: Request) -> JSONResponse:
        name = request.path_params["name"]
        if name not in runners:
            return JSONResponse({"error": "unknown tool"}, status_code=404)
        # JSON only: a page on another origin then needs a CORS preflight, which only CORS_ORIGINS passes
        if request.headers.get("content-type", "").split(";")[0].strip() != "application/json":
            return JSONResponse({"error": "send application/json"}, status_code=415)
        body = await request.body()
        if len(body) > MAX_BODY:
            return JSONResponse({"error": "request too large"}, status_code=413)
        model, run = runners[name]
        try:
            args = model.model_validate_json(body or b"{}")
        except ValidationError as e:     # field names only: never the player's text
            return JSONResponse({"error": "invalid arguments",
                                 "fields": sorted({".".join(map(str, x["loc"])) or "body" for x in e.errors()})},
                                status_code=400)
        reset = _BEARER.set(bearer_of(request))
        try:
            return JSONResponse(run(args, request_key(request, nets)).model_dump(mode="json"))
        finally:
            _BEARER.reset(reset)


# ---------------------------------------------------------------------------------------------- the web page
# The browser calls the player's provider directly (their key never reaches us), so connect-src lists the provider
# hosts of the page's presets, the local Ollama and LM Studio, and CSP_CONNECT_EXTRA (space-separated: a custom
# provider, or later the QUORMA backend for the login). Keep in sync with web/src/providers.ts. deploy/csp.mjs (the
# repository root) reads this tuple as text for the site's CSP behind Caddy: keep it one tuple of double-quoted strings.
PROVIDER_HOSTS = (
    "https://generativelanguage.googleapis.com", "https://api.anthropic.com", "https://api.openai.com",
    "https://openrouter.ai", "https://api.deepseek.com", "https://api.groq.com", "https://api.mistral.ai",
    "http://localhost:11434", "http://127.0.0.1:11434", "http://localhost:1234", "http://127.0.0.1:1234",
)


def content_security_policy(extra: str | None = None) -> str:
    extra = os.environ.get("CSP_CONNECT_EXTRA", "") if extra is None else extra
    connect = " ".join(["'self'", *PROVIDER_HOSTS, *extra.split()])
    # style 'unsafe-inline': the chat library sets inline styles; scripts stay 'self' only (the key is in the page)
    return ("default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
            f"font-src 'self'; connect-src {connect}; base-uri 'self'; form-action 'none'; frame-ancestors 'none'")


def public_path() -> str:
    """PUBLIC_PATH: where the page is reached from the browser when a proxy puts it under a prefix (production:
    `/assistant`, Caddy strips it before it reaches us); empty when the page is at the root. Sent to the page as
    `<base href>`, so its assets, API calls and routes resolve under the prefix."""
    v = os.environ.get("PUBLIC_PATH", "").strip().rstrip("/")
    if v and not re.fullmatch(r"(/[A-Za-z0-9_-]+)+", v):
        raise SystemExit(f"PUBLIC_PATH must look like /assistant, got {v!r}")
    return v


def site_api() -> str | None:
    """SITE_API: the game's backend as the page reaches it on the same origin (production: `/api`), to turn the
    player's site session into a service token. Empty: the page has no login (local: another origin)."""
    v = os.environ.get("SITE_API", "").strip().rstrip("/")
    if v and not re.fullmatch(r"(/[A-Za-z0-9_-]+)+", v):
        raise SystemExit(f"SITE_API must look like /api, got {v!r}")
    return v or None


def web_dir() -> Path | None:
    """WEB_DIR (default assistants/web/dist; /app/web/dist in the container); "off" disables. None when not built."""
    v = os.environ.get("WEB_DIR", "").strip()
    if v.lower() in ("off", "none", "0"):
        return None
    d = Path(v) if v else Path(__file__).resolve().parents[2] / "web" / "dist"
    return d if (d / "index.html").is_file() else None


class _PageFiles(StaticFiles):
    """The built page, with the client routes (`/regole`) answered by index.html. A missing file with an extension
    stays a 404, so a broken asset link is not hidden behind the page, and so does a path of the API or of an MCP
    endpoint (a domain that is off must not answer with a page)."""

    SERVER_PATHS = ("api", "mcp", "rules", "health", "reindex")

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        # index.html with <base href>: the build's relative URLs resolve under PUBLIC_PATH from any route
        html = (Path(str(self.directory)) / "index.html").read_text(encoding="utf-8")
        self.index = html.replace("<head>", f'<head><base href="{public_path()}/">', 1)

    def _page(self) -> HTMLResponse:
        return HTMLResponse(self.index, headers={"cache-control": "no-cache"})

    async def get_response(self, path: str, scope):
        if path.replace("\\", "/").strip("/") in ("", ".", "index.html"):
            return self._page()
        try:
            return await super().get_response(path, scope)
        except HTTPException as e:
            first = path.replace("\\", "/").strip("/").split("/", 1)[0]
            if e.status_code != 404 or "." in path.rsplit("/", 1)[-1] or first in self.SERVER_PATHS:
                raise
            return self._page()


class _SecurityHeaders:
    """Pure ASGI middleware: the same headers on every HTTP response (harmless on the JSON routes)."""

    def __init__(self, app, csp: str):
        self.app = app
        self.headers = [(b"content-security-policy", csp.encode()), (b"referrer-policy", b"no-referrer"),
                        (b"x-content-type-options", b"nosniff")]

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)

        async def send_with_headers(message):
            if message["type"] == "http.response.start":
                message["headers"] = list(message.get("headers", [])) + self.headers
            await send(message)
        await self.app(scope, receive, send_with_headers)


def mount_mcp(app, prefix: str, sub: FastMCP) -> None:
    """Another domain's MCP endpoint under `prefix` (its `/mcp` becomes `{prefix}/mcp`). Starlette does not run a
    mounted app's lifespan, so the parent's lifespan starts the sub-app's session manager too."""
    app.router.routes.append(Mount(prefix, app=sub.streamable_http_app()))
    parent = app.router.lifespan_context

    @asynccontextmanager
    async def lifespan(a):
        async with sub.session_manager.run():
            async with parent(a) as state:
                yield state
    app.router.lifespan_context = lifespan


def wrap_app(app):
    """The built page at `/` (last, so every other route is matched first), the security headers, and CORS when
    CORS_ORIGINS lists the web page's origins (needed only when the page is not served from this same origin, such
    as a dev server)."""
    page = web_dir()
    if page:
        app.router.routes.append(Mount("/", app=_PageFiles(directory=page, html=True), name="web"))
    app.add_middleware(_SecurityHeaders, csp=content_security_policy())
    origins = [o.strip() for o in os.environ.get("CORS_ORIGINS", "").split(",") if o.strip()]
    if origins:
        from starlette.middleware.cors import CORSMiddleware
        app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=["GET", "POST"],
                           allow_headers=["content-type", "authorization"], max_age=600)
    return app
