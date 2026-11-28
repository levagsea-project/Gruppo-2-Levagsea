"""The lore domain's FastMCP server: tools, prompt, resource, /health and /reindex. Streamable HTTP or stdio from
the same code. The plumbing shared with other domains (proxy key, JSON API, page, CSP, CORS) is in core/http.py.

Also a plain JSON API for the BYOK web page, so the browser needs no MCP library: `GET /api/tools` gives
the server instructions, the prompt and the tools with their schemas (taken from the MCP tools: one source), and
`POST /api/tools/{name}` runs a tool with the same guard, rate limit and result as over MCP. The built page
(`web/dist`, see `web/README.md`) is served at `/` with a strict Content Security Policy.

Run: python -m lorekeeper            (streamable HTTP on :8090, or TRANSPORT=stdio for a local client)
     python -m lorekeeper serve --transport stdio
"""
from __future__ import annotations

import argparse
import json
import logging
import os
import sys

from mcp.server.fastmcp import Context, FastMCP
from pydantic import BaseModel, ConfigDict, Field
from starlette.requests import Request
from starlette.responses import JSONResponse

from . import config
from .core.guard import RateLimiter
from .core.http import (add_json_api, client_ip, content_security_policy, context_key, trusted_proxies,
                        transport_security, web_dir, wrap_app)
from .lore import persona
from .lore.index import Engine
from .lore.parser import format_report
from .lore.tools import LoreResult, Lorekeeper, MysteriesResult

# client_ip, content_security_policy and web_dir live in core.http; re-exported for the callers of this module
__all__ = ["build_app", "client_ip", "content_security_policy", "http_app", "main", "trusted_proxies", "web_dir"]

log = logging.getLogger("lorekeeper")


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
        return context_key(ctx, nets)

    mcp = FastMCP("lorekeeper", instructions=persona.SERVER_INSTRUCTIONS, host=host, port=port,
                  stateless_http=True, json_response=True, transport_security=transport_security())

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
    add_json_api(mcp, "/api", runners,
                 lambda: {"instructions": persona.SERVER_INSTRUCTIONS, "prompt": persona.prompt_text()}, nets)

    return mcp


def http_app(mcp: FastMCP):
    """The Starlette app for streamable HTTP: the MCP endpoint and the custom routes, then the page, the security
    headers and CORS (core.http.wrap_app)."""
    return wrap_app(mcp.streamable_http_app())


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
