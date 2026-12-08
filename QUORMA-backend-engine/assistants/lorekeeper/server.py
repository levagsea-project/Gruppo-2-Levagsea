"""The service: the archivist (lore) at `/mcp` and l'Arbitro (rules) at `/rules/mcp`, each with its tools, prompt and
instructions, in one process. /health and /reindex cover both. Streamable HTTP, or stdio for one domain at a time.
The plumbing shared by the domains (proxy key, JSON API, page, CSP, CORS) is in core/http.py.

Also a plain JSON API for the BYOK web page, so the browser needs no MCP library: `GET /api/tools` and
`GET /api/rules/tools` give the server instructions, the prompt and the tools with their schemas (taken from the MCP
tools: one source); `POST /api/tools/{name}` and `POST /api/rules/tools/{name}` run a tool with the same guard, rate
limit and result as over MCP. The built page (`web/dist`, see «The chat page» in `AGENTS.md`) is served at `/` with a strict
Content Security Policy. Without a rules pack the server runs the archivist alone.

Run: python -m lorekeeper            (streamable HTTP on :8090, or TRANSPORT=stdio for a local client)
     python -m lorekeeper serve --transport stdio [--domain rules]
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
from .core.http import (add_json_api, client_ip, content_security_policy, context_key, current_bearer, mount_mcp,
                        site_api, trusted_proxies, transport_security, web_dir, wrap_app)
from .lore import persona
from .lore.index import Engine
from .lore.parser import format_report
from .lore.tools import LoreResult, Lorekeeper, MysteriesResult
from .rules import voice
from .rules.index import RulesEngine
from .player.tools import PlayerTools
from .rules.tools import Arbitro, RulesResult

# client_ip, content_security_policy and web_dir live in core.http; re-exported for the callers of this module
__all__ = ["build_app", "client_ip", "content_security_policy", "http_app", "main", "trusted_proxies", "web_dir"]

log = logging.getLogger("lorekeeper")


# Arguments of the JSON API, checked before a tool runs (unknown fields refused). The MCP path is checked by FastMCP.
class _SearchArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")
    query: str
    about: str | None = None
    explored: list[str] | None = Field(default=None, max_length=50)


class _RulesSearchArgs(_SearchArgs):
    match: str | None = Field(default=None, max_length=64)


class _NoteArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str
    explored: list[str] | None = Field(default=None, max_length=50)


class _NoArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")


class _RuleArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")
    ref: str


class _CardArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str


class _MatchesArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")
    size: int | None = Field(default=None, ge=1, le=10)


class _GameArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")
    series_id: str | None = Field(default=None, max_length=64)
    game: int | None = Field(default=None, ge=1, le=3)
    turn: int | None = Field(default=None, ge=1, le=100)


class _MyCardsArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")
    query: str | None = Field(default=None, max_length=400)


def rules_health(rules: RulesEngine | None) -> dict:
    if rules is None or rules.index is None:
        return {"status": "off", "reason": "no rules pack (python -m lorekeeper rules-pack)"}
    r = rules.report()
    return {"status": "ok", "stamp": r["stamp"], "documents": r["docs"], "cards": r["cards"],
            "pack_loaded_at": rules.loaded_at}


def build_rules_app(rules: RulesEngine, limiter: RateLimiter, nets: list, host: str = "127.0.0.1",
                    port: int = 8090) -> tuple[FastMCP, Arbitro, PlayerTools]:
    """L'Arbitro's MCP app (mounted at /rules by http_app), sharing the rate limit with the archivist: one budget
    per player. With the player's tools, which read their own games and cards from the backend."""
    player = config.player_tools(rules, limiter)
    arbitro = Arbitro(rules, limiter, player)

    def _client_key(ctx: Context | None) -> str:
        return context_key(ctx, nets)

    mcp = FastMCP("arbitro", instructions=voice.SERVER_INSTRUCTIONS, host=host, port=port,
                  stateless_http=True, json_response=True, transport_security=transport_security())

    @mcp.tool(structured_output=True)
    def search_rules(query: str, about: str | None = None, explored: list[str] | None = None,
                     match: str | None = None, ctx: Context | None = None) -> RulesResult:
        """Search the rules of QUORMA: the ruleset, the keywords, the Evolutions, the suit synergies and the cards.
        Call it first for every question, with the player's question as written (not shortened, not rewritten).
        `about` = the card or rule the question refers to when it does not say it, from earlier in the chat
        (question «Che abilità ha?» after talking of ARACNO: about «ARACNO»). A question that names a card gets
        the card's sheet too. A question about the player's own game or cards («perché ho perso?», «cosa è successo
        al turno 3?») gets their replay or collection instead; `match` = the `match` of an earlier result, so a
        follow-up stays on that game. Returns rules (answer only from them), silence or a refusal (not a rules
        question)."""
        return arbitro.search_rules(query, explored, client=_client_key(ctx), about=about,
                                    token=current_bearer(ctx), match=match)

    @mcp.tool(structured_output=True)
    def get_rule(ref: str, ctx: Context | None = None) -> RulesResult:
        """Open a rule by its number («7.8»), the rules of a section («7», «Fase di Valutazione»), or a keyword,
        Evolution or synergy by name («Scudo», «Vincolo 3»)."""
        return arbitro.get_rule(ref, client=_client_key(ctx))

    @mcp.tool(structured_output=True)
    def get_card(name: str, ctx: Context | None = None) -> RulesResult:
        """Read a card by its name, a part of it, or its id: its data and its abilities as written on the card
        (card text overrides the ruleset)."""
        return arbitro.get_card(name, client=_client_key(ctx))

    @mcp.tool(structured_output=True)
    def list_my_matches(size: int | None = None, ctx: Context | None = None) -> RulesResult:
        """The player's latest series (needs the player logged in): opponent, result, each game with its number,
        and the `series_id` to pass to explain_game."""
        return player.list_my_matches(current_bearer(ctx), client=_client_key(ctx), size=size or 5)

    @mcp.tool(structured_output=True)
    def explain_game(series_id: str | None = None, game: int | None = None, turn: int | None = None,
                     ctx: Context | None = None) -> RulesResult:
        """A game the player played, from its verified replay (needs the player logged in). Without `turn`: the
        result and one line per turn. With `turn`: that turn in full (hands, attacks, damage, abilities) with the
        rules it follows. No `series_id`: the latest series; no `game`: its last game. Explain, never advise."""
        return player.explain(current_bearer(ctx), series_id, game, turn, client=_client_key(ctx))

    @mcp.tool(structured_output=True)
    def my_cards(query: str | None = None, ctx: Context | None = None) -> RulesResult:
        """The cards the player owns (needs the player logged in), one line each with the copies owned. `query` =
        the player's question when it asks for some of them («quali delle mie carte hanno Scudo?»)."""
        return player.my_cards(current_bearer(ctx), query, client=_client_key(ctx))

    @mcp.prompt(name="arbitro", description="Voice and rules of l'Arbitro, the rules referee of QUORMA.")
    def arbitro_prompt() -> str:
        return voice.prompt_text()

    return mcp, arbitro, player


def build_app(engine: Engine, host: str = "127.0.0.1", port: int = 8090, limiter: RateLimiter | None = None,
              rules: RulesEngine | None = None) -> FastMCP:
    """The archivist's MCP app, which also carries the routes of the whole service (/health, /reindex, both JSON
    APIs). With a loaded rules pack, l'Arbitro's app is built too and kept as `mcp.rules_app` for http_app."""
    limiter = limiter or RateLimiter(max_calls=int(os.environ.get("RATE_LIMIT_PER_MIN", "60")))
    lk = Lorekeeper(engine, limiter)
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
            "rules": rules_health(rules),
            # the page's login: where the site's API is on this origin (None: no login on this deployment)
            "player": {"login": site_api()},
        })

    @mcp.custom_route("/reindex", methods=["POST"])
    async def reindex(request: Request) -> JSONResponse:
        """Rebuild the lore index and reload the rules pack (a new pack is a new file: nothing is rebuilt from the
        repository here)."""
        report = engine.build()
        log.info("reindex: %d documents in %.3fs", report["docs"], engine.build_seconds)
        if rules is not None:
            try:
                rules.build()
            except (OSError, ValueError, KeyError) as e:      # a broken pack keeps the one already loaded
                log.warning("rules pack not reloaded: %s", e)
        return JSONResponse({"documents": report["docs"], "index_build_seconds": engine.build_seconds,
                             "embeddings": engine.embed_status,
                             "unresolved_links": len(report["unresolved_links"]), "rules": rules_health(rules)})

    # ------------------------------------------------------------------ JSON API for the web page
    runners = {
        "search_lore": (_SearchArgs, lambda a, c: lk.search_lore(a.query, a.explored, client=c, about=a.about)),
        "get_note": (_NoteArgs, lambda a, c: lk.get_note(a.title, a.explored, client=c)),
        "open_mysteries": (_NoArgs, lambda a, c: lk.open_mysteries(client=c)),
    }
    add_json_api(mcp, "/api", runners,
                 lambda: {"instructions": persona.SERVER_INSTRUCTIONS, "prompt": persona.prompt_text()}, nets)

    mcp.rules_app = None          # type: ignore[attr-defined]
    if rules is not None and rules.index is not None:
        rules_mcp, arbitro, player = build_rules_app(rules, limiter, nets, host, port)
        rules_runners = {
            "search_rules": (_RulesSearchArgs, lambda a, c: arbitro.search_rules(
                a.query, a.explored, client=c, about=a.about, token=current_bearer(), match=a.match)),
            "get_rule": (_RuleArgs, lambda a, c: arbitro.get_rule(a.ref, client=c)),
            "get_card": (_CardArgs, lambda a, c: arbitro.get_card(a.name, client=c)),
            "list_my_matches": (_MatchesArgs, lambda a, c: player.list_my_matches(current_bearer(), client=c,
                                                                                   size=a.size or 5)),
            "explain_game": (_GameArgs, lambda a, c: player.explain(current_bearer(), a.series_id, a.game,
                                                                         a.turn, client=c)),
            "my_cards": (_MyCardsArgs, lambda a, c: player.my_cards(current_bearer(), a.query, client=c)),
        }
        add_json_api(mcp, "/api/rules", rules_runners,
                     lambda: {"instructions": voice.SERVER_INSTRUCTIONS, "prompt": voice.prompt_text(),
                              "version": rules.stamp}, nets, tools_from=rules_mcp)

        @mcp.custom_route("/api/rules/ruleset", methods=["GET"])
        async def api_ruleset(request: Request) -> JSONResponse:
            """The ruleset as the pack holds it, for the page's reading view (§ links in answers open it)."""
            docs = rules.index.docs if rules.index else []
            return JSONResponse({"version": rules.stamp, "golden_rules": rules.golden,
                                 "rules": [{"ref": d.ref, "title": d.title, "section": d.section, "text": d.text,
                                            "examples": d.examples}
                                           for d in docs if d.kind == "regola"]})
        mcp.rules_app = rules_mcp  # type: ignore[attr-defined]
    return mcp


def http_app(mcp: FastMCP):
    """The Starlette app for streamable HTTP: the archivist's MCP endpoint and the service's routes, l'Arbitro's MCP
    endpoint at /rules/mcp when it exists, then the page, the security headers and CORS (core.http.wrap_app)."""
    app = mcp.streamable_http_app()
    if getattr(mcp, "rules_app", None) is not None:
        mount_mcp(app, "/rules", mcp.rules_app)        # type: ignore[attr-defined]
    return wrap_app(app)


def load_rules() -> RulesEngine | None:
    """The rules pack, or None (the archivist runs alone) when it is missing or unreadable."""
    rules = config.rules_engine()
    try:
        r = rules.build()
    except (OSError, ValueError, KeyError) as e:
        log.warning("l'Arbitro is off: %s", e)
        return None
    log.info("rules pack loaded: %s, %d documents, %d cards", r["stamp"], r["docs"], r["cards"])
    return rules


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(prog="lorekeeper")
    ap.add_argument("--transport", choices=["streamable-http", "stdio"],
                    default=os.environ.get("TRANSPORT", "streamable-http"))
    ap.add_argument("--host", default=os.environ.get("HOST", "127.0.0.1"))
    ap.add_argument("--port", type=int, default=int(os.environ.get("PORT", "8090")))
    ap.add_argument("--domain", choices=["lore", "rules"], default=os.environ.get("DOMAIN", "lore"),
                    help="stdio only: which assistant this process serves (HTTP serves both)")
    a = ap.parse_args(argv)
    # stdio owns stdout for the protocol: logs go to stderr
    logging.basicConfig(level=os.environ.get("LOG_LEVEL", "INFO"), stream=sys.stderr,
                        format="%(asctime)s %(levelname)s %(name)s %(message)s")
    rules = load_rules()
    if a.transport == "stdio" and a.domain == "rules":
        if rules is None:
            raise SystemExit("no rules pack: python -m lorekeeper rules-pack")
        rules_mcp, _, _ = build_rules_app(rules, RateLimiter(max_calls=int(os.environ.get("RATE_LIMIT_PER_MIN", "60"))),
                                       trusted_proxies(), a.host, a.port)
        rules_mcp.run(transport="stdio")
        return
    engine = config.engine()
    report = engine.build()
    log.info("index built in %.3fs, disclosure=%s\n%s", engine.build_seconds, engine.disclosure, format_report(report))
    mcp = build_app(engine, a.host, a.port, rules=rules)
    if a.transport == "stdio":
        mcp.run(transport="stdio")
    else:
        import uvicorn
        # proxy_headers off: the forwarded address is read by client_ip, and only from TRUSTED_PROXIES
        uvicorn.run(http_app(mcp), host=a.host, port=a.port, log_level=os.environ.get("LOG_LEVEL", "INFO").lower(),
                    proxy_headers=False)


if __name__ == "__main__":
    main()
