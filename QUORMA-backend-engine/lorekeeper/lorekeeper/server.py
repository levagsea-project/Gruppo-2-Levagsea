"""FastMCP server: tools, prompt, resource, /health and /reindex. Streamable HTTP or stdio from the same code.

Also a plain JSON API for the BYOK web page, so the browser needs no MCP library: `GET /api/tools` gives
the server instructions, the prompt and the tools with their schemas (taken from the MCP tools: one source), and
`POST /api/tools/{name}` runs a tool with the same guard, rate limit and result as over MCP. The built page
(`web/dist`, see `web/README.md`) is served at `/` with a strict Content Security Policy.

Run: python -m lorekeeper            (streamable HTTP on :8090, or TRANSPORT=stdio for a local client)
     python -m lorekeeper serve --transport stdio
"""
from __future__ import annotations

import argparse
import ipaddress
import json
import logging
import os
import sys
from pathlib import Path

from mcp.server.fastmcp import Context, FastMCP
from mcp.server.transport_security import TransportSecuritySettings
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from starlette.requests import Request
from starlette.exceptions import HTTPException
from starlette.responses import JSONResponse
from starlette.routing import Mount
from starlette.staticfiles import StaticFiles

from . import config, persona
from .guard import RateLimiter
from .index import Engine
from .parser import format_report
from .tools import LoreResult, Lorekeeper, MysteriesResult

log = logging.getLogger("lorekeeper")


MAX_BODY = 16_384     # bytes of a JSON API request: a question is at most 400 characters, `explored` at most 50 titles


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


def _request_key(req: Request | None, nets: list) -> str:
    if req is None or not req.client:
        return "local"
    return client_ip(req.client.host, req.headers.get("x-forwarded-for"), nets)


# Arguments of the JSON API, checked before a tool runs (unknown fields refused). The MCP path is checked by FastMCP.
class _SearchArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")
    query: str
    about: str | None = None
    explored: list[str] | None = Field(default=None, max_length=50)


class _NoteArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str
    explored: list[str] | None = Field(default=None, max_length=50)


class _NoArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")


def build_app(engine: Engine, host: str = "127.0.0.1", port: int = 8090, limiter: RateLimiter | None = None) -> FastMCP:
    lk = Lorekeeper(engine, limiter or RateLimiter(max_calls=int(os.environ.get("RATE_LIMIT_PER_MIN", "60"))))
    nets = trusted_proxies()

    def _client_key(ctx: Context | None) -> str:
        """Client identity for the in-process rate limit (HTTP: see client_ip; one key on stdio)."""
        try:
            return _request_key(ctx.request_context.request, nets)      # type: ignore[union-attr]
        except Exception:
            return "local"
    # Locally the endpoint is reachable by Host header localhost/127.0.0.1 (DNS-rebinding protection stays on).
    extra = [h for h in os.environ.get("ALLOWED_HOSTS", "").split(",") if h.strip()]
    security = TransportSecuritySettings(
        enable_dns_rebinding_protection=True,
        allowed_hosts=["localhost", "localhost:*", "127.0.0.1", "127.0.0.1:*", "[::1]", "[::1]:*", *extra],
        allowed_origins=["http://localhost:*", "http://127.0.0.1:*"],
    )
    mcp = FastMCP("lorekeeper", instructions=persona.SERVER_INSTRUCTIONS, host=host, port=port,
                  stateless_http=True, json_response=True, transport_security=security)

    @mcp.tool(structured_output=True)
    def search_lore(query: str, about: str | None = None, explored: list[str] | None = None,
                    ctx: Context | None = None) -> LoreResult:
        """Search the archives of QUORMA. Call it first for every question, with the player's question as written
        (not shortened to a keyword, not rewritten). `about` = the name the question refers to when it does not say
        it, from earlier in the chat (question «A quale fazione appartiene?» after talking of Sei Dita: about «Sei
        Dita»); leave it out when the question names its subject. Returns notes (answer only from them), silence
        (the archives say nothing) or a refusal (not a lore question). `explored` = titles you have already seen,
        so new threads come first."""
        return lk.search_lore(query, explored, client=_client_key(ctx), about=about)

    @mcp.tool(structured_output=True)
    def get_note(title: str, explored: list[str] | None = None, ctx: Context | None = None) -> LoreResult:
        """Open one note by its title or alias, to follow a thread listed by a previous result."""
        return lk.get_note(title, explored, client=_client_key(ctx))

    @mcp.tool(structured_output=True)
    def open_mysteries(ctx: Context | None = None) -> MysteriesResult:
        """What nobody in the world knows. Never confirm or deny any of it."""
        return lk.open_mysteries(client=_client_key(ctx))

    @mcp.prompt(name="lorekeeper", description="Persona and rules of the archivist of QUORMA, with examples.")
    def lorekeeper_prompt() -> str:
        return persona.prompt_text()

    @mcp.resource("lorekeeper://elementi-aperti", name="elementi-aperti", mime_type="application/json",
                  description="What nobody in the world knows.")
    def elementi_aperti() -> str:
        return json.dumps(lk.open_mysteries().model_dump(), ensure_ascii=False)

    @mcp.custom_route("/health", methods=["GET"])
    async def health(request: Request) -> JSONResponse:
        idx = engine.index
        return JSONResponse({
            "status": "ok" if idx else "starting",
            "disclosure": engine.disclosure,
            "documents": len(idx.docs) if idx else 0,
            "index_built_at": engine.built_at,
            "index_build_seconds": engine.build_seconds,
            "search": "hybrid" if engine.vectors else "keyword",
            "embeddings": {"status": engine.embed_status, **engine.embed_info},
        })

    @mcp.custom_route("/reindex", methods=["POST"])
    async def reindex(request: Request) -> JSONResponse:
        report = engine.build()
        log.info("reindex: %d documents in %.3fs", report["docs"], engine.build_seconds)
        return JSONResponse({"documents": report["docs"], "index_build_seconds": engine.build_seconds,
                             "embeddings": engine.embed_status,
                             "unresolved_links": len(report["unresolved_links"])})

    # ------------------------------------------------------------------ JSON API for the web page
    runners = {
        "search_lore": (_SearchArgs, lambda a, c: lk.search_lore(a.query, a.explored, client=c, about=a.about)),
        "get_note": (_NoteArgs, lambda a, c: lk.get_note(a.title, a.explored, client=c)),
        "open_mysteries": (_NoArgs, lambda a, c: lk.open_mysteries(client=c)),
    }

    @mcp.custom_route("/api/tools", methods=["GET"])
    async def api_tools(request: Request) -> JSONResponse:
        tools = [{"name": t.name, "description": t.description, "input_schema": t.inputSchema,
                  "output_schema": t.outputSchema} for t in await mcp.list_tools()]
        return JSONResponse({"instructions": persona.SERVER_INSTRUCTIONS, "prompt": persona.prompt_text(),
                             "tools": tools})

    @mcp.custom_route("/api/tools/{name}", methods=["POST"])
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
        return JSONResponse(run(args, _request_key(request, nets)).model_dump(mode="json"))

    return mcp


# ---------------------------------------------------------------------------------------------- the web page
# The browser calls the player's provider directly (their key never reaches us), so connect-src lists the provider
# hosts of the page's presets, the local Ollama and LM Studio, and CSP_CONNECT_EXTRA (space-separated: a custom
# provider, or later the QUORMA backend for the login). Keep in step with web/src/providers.ts.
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
            f"font-src 'self'; connect-src {connect}; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")


def web_dir() -> Path | None:
    """WEB_DIR (default lorekeeper/web/dist; /app/web/dist in the container); "off" disables. None when not built."""
    v = os.environ.get("WEB_DIR", "").strip()
    if v.lower() in ("off", "none", "0"):
        return None
    d = Path(v) if v else Path(__file__).resolve().parents[1] / "web" / "dist"
    return d if (d / "index.html").is_file() else None


class _PageFiles(StaticFiles):
    """The built page, with the client routes (`/regole`) answered by index.html. A missing file with an extension
    stays a 404, so a broken asset link is not hidden behind the page."""

    async def get_response(self, path: str, scope):
        try:
            return await super().get_response(path, scope)
        except HTTPException as e:
            if e.status_code != 404 or "." in path.rsplit("/", 1)[-1]:
                raise
            return await super().get_response("index.html", scope)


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


def http_app(mcp: FastMCP):
    """The Starlette app for streamable HTTP, with CORS when CORS_ORIGINS lists the web page's origins (needed only
    when the page is not served from this same origin, such as a dev server), and the built page at `/`."""
    app = mcp.streamable_http_app()
    page = web_dir()
    if page:          # last: /mcp, /api, /health and /reindex are matched first
        app.router.routes.append(Mount("/", app=_PageFiles(directory=page, html=True), name="web"))
    app.add_middleware(_SecurityHeaders, csp=content_security_policy())
    origins = [o.strip() for o in os.environ.get("CORS_ORIGINS", "").split(",") if o.strip()]
    if origins:
        from starlette.middleware.cors import CORSMiddleware
        app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=["GET", "POST"],
                           allow_headers=["content-type"], max_age=600)
    return app


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(prog="lorekeeper")
    ap.add_argument("--transport", choices=["streamable-http", "stdio"],
                    default=os.environ.get("TRANSPORT", "streamable-http"))
    ap.add_argument("--host", default=os.environ.get("HOST", "127.0.0.1"))
    ap.add_argument("--port", type=int, default=int(os.environ.get("PORT", "8090")))
    a = ap.parse_args(argv)
    # stdio owns stdout for the protocol: logs go to stderr
    logging.basicConfig(level=os.environ.get("LOG_LEVEL", "INFO"), stream=sys.stderr,
                        format="%(asctime)s %(levelname)s %(name)s %(message)s")
    engine = config.engine()
    report = engine.build()
    log.info("index built in %.3fs, disclosure=%s\n%s", engine.build_seconds, engine.disclosure, format_report(report))
    mcp = build_app(engine, a.host, a.port)
    if a.transport == "stdio":
        mcp.run(transport="stdio")
    else:
        import uvicorn
        # proxy_headers off: the forwarded address is read by client_ip, and only from TRUSTED_PROXIES
        uvicorn.run(http_app(mcp), host=a.host, port=a.port, log_level=os.environ.get("LOG_LEVEL", "INFO").lower(),
                    proxy_headers=False)


if __name__ == "__main__":
    main()
