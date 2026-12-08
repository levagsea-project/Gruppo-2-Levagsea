"""The JSON API for the BYOK web page, the rate-limit key behind a proxy, and CORS. No network: Starlette's TestClient."""
import pytest
from starlette.testclient import TestClient

from lorekeeper import server
from lorekeeper.lore import persona
from lorekeeper.lore.guard import RateLimiter
from lorekeeper.lore.index import Engine


@pytest.fixture()
def app(mini_vault, monkeypatch):
    monkeypatch.delenv("CORS_ORIGINS", raising=False)
    monkeypatch.delenv("TRUSTED_PROXIES", raising=False)
    e = Engine(mini_vault, "full")
    e.build()
    return server.build_app(e, limiter=RateLimiter(max_calls=1000))


def client(mcp):
    return TestClient(server.http_app(mcp), base_url="http://localhost")


def test_tools_listing_comes_from_the_mcp_tools(app):
    body = client(app).get("/api/tools").json()
    assert body["instructions"] == persona.SERVER_INSTRUCTIONS and "IDENTITY" in body["prompt"]
    tools = {t["name"]: t for t in body["tools"]}
    assert set(tools) == {"search_lore", "get_note", "open_mysteries"}
    props = tools["search_lore"]["input_schema"]["properties"]
    assert {"query", "about", "explored"} <= set(props) and "ctx" not in props
    assert all(t["output_schema"] for t in tools.values())


def test_call_returns_the_same_result_as_mcp(app):
    c = client(app)
    r = c.post("/api/tools/search_lore", json={"query": "E chi gli ha insegnato il mestiere?", "about": "Gino"}).json()
    assert r["status"] == "notes" and r["subject"] == "«Gino», Posatore"
    assert c.post("/api/tools/get_note", json={"title": "faro"}).json()["notes"][0]["title"] == "Faro cieco"
    assert c.post("/api/tools/open_mysteries", json={}).json()["mysteries"]
    assert c.post("/api/tools/search_lore", json={"query": "Chi sei?"}).json()["refusal"] == persona.SELF_TEXT


@pytest.mark.parametrize("path,kwargs,status", [
    ("/api/tools/nope", {"json": {}}, 404),
    ("/api/tools/search_lore", {"content": "query=x", "headers": {"content-type": "text/plain"}}, 415),
    ("/api/tools/search_lore", {"json": {"query": "x", "extra": 1}}, 400),
    ("/api/tools/search_lore", {"json": {"about": "Gino"}}, 400),
    ("/api/tools/search_lore", {"json": {"query": "x", "explored": ["t"] * 51}}, 400),
    ("/api/tools/search_lore", {"json": {"query": "x" * 20000}}, 413),
])
def test_bad_requests(app, path, kwargs, status):
    r = client(app).post(path, **kwargs)
    assert r.status_code == status
    assert "x" * 50 not in r.text            # the player's text is never echoed in an error


def test_rate_limit_applies_to_the_api(mini_vault, monkeypatch):
    monkeypatch.delenv("TRUSTED_PROXIES", raising=False)
    e = Engine(mini_vault, "full")
    e.build()
    c = client(server.build_app(e, limiter=RateLimiter(max_calls=1)))
    assert c.post("/api/tools/search_lore", json={"query": "Chi è Gino?"}).json()["status"] == "notes"
    assert c.post("/api/tools/search_lore", json={"query": "Chi è Gino?"}).json()["refusal"] == persona.REFUSAL_RATE


def test_client_ip_behind_a_trusted_proxy():
    nets = server.trusted_proxies("10.0.0.0/16, 127.0.0.1")
    assert server.client_ip("10.0.3.4", "203.0.113.7", nets) == "203.0.113.7"               # the balancer forwards
    assert server.client_ip("10.0.3.4", "6.6.6.6, 203.0.113.7", nets) == "203.0.113.7"      # forged left part ignored
    assert server.client_ip("10.0.3.4", "203.0.113.7, 10.0.9.9", nets) == "203.0.113.7"     # two proxies in a row
    assert server.client_ip("198.51.100.2", "1.2.3.4", nets) == "198.51.100.2"              # untrusted peer: header ignored
    assert server.client_ip("10.0.3.4", None, nets) == "10.0.3.4"
    assert server.client_ip(None, "1.2.3.4", nets) == "local"
    assert server.client_ip("10.0.3.4", "not-an-ip", nets) == "not-an-ip"   # still one key per value, never a crash
    assert server.client_ip("10.0.3.4", "1.2.3.4", []) == "10.0.3.4"        # nothing trusted by default


def test_cors_only_for_listed_origins(mini_vault, monkeypatch):
    monkeypatch.setenv("CORS_ORIGINS", "http://localhost:5173")
    e = Engine(mini_vault, "full")
    e.build()
    c = client(server.build_app(e))
    pre = {"access-control-request-method": "POST", "access-control-request-headers": "content-type"}
    ok = c.options("/api/tools/search_lore", headers={"origin": "http://localhost:5173", **pre})
    assert ok.headers.get("access-control-allow-origin") == "http://localhost:5173"
    bad = c.options("/api/tools/search_lore", headers={"origin": "https://evil.example", **pre})
    assert "access-control-allow-origin" not in bad.headers


@pytest.fixture()
def page(tmp_path, monkeypatch):
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<!doctype html><html><head><title>Archivio</title></head></html>",
                                         encoding="utf-8")
    (tmp_path / "assets" / "app.js").write_text("console.log(1)", encoding="utf-8")
    monkeypatch.setenv("WEB_DIR", str(tmp_path))
    monkeypatch.setenv("CSP_CONNECT_EXTRA", "https://quorma.example")
    return tmp_path


def test_page_is_served_with_its_routes_and_headers(app, page):
    c = client(app)
    home, tab, asset = c.get("/"), c.get("/regole"), c.get("/assets/app.js")
    assert home.status_code == tab.status_code == asset.status_code == 200
    assert "Archivio" in home.text and "Archivio" in tab.text          # client route: the page itself
    assert c.get("/assets/missing.js").status_code == 404              # a broken asset is not hidden
    csp = home.headers["content-security-policy"]
    assert "script-src 'self';" in csp and "https://api.anthropic.com" in csp and "https://quorma.example" in csp
    assert home.headers["referrer-policy"] == "no-referrer" and home.headers["x-content-type-options"] == "nosniff"
    # the API and health still win over the page
    assert c.get("/health").json()["status"] == "ok"
    assert c.get("/api/tools").json()["tools"]


def test_no_page_when_not_built(app, monkeypatch):
    monkeypatch.setenv("WEB_DIR", "off")
    c = client(app)
    assert c.get("/").status_code == 404 and c.get("/health").status_code == 200


def test_the_page_gets_its_base_and_the_login_setting(app, page, monkeypatch):
    c = client(app)
    assert '<base href="/">' in c.get("/").text and '<base href="/">' in c.get("/regole/testo").text
    assert c.get("/health").json()["player"] == {"login": None}
    monkeypatch.setenv("PUBLIC_PATH", "/assistant/")
    monkeypatch.setenv("SITE_API", "/api")
    c = client(app)                                         # the page is read again: a new app
    assert '<base href="/assistant/">' in c.get("/regole").text
    assert c.get("/health").json()["player"] == {"login": "/api"}
    assert "base-uri 'self'" in c.get("/").headers["content-security-policy"]


@pytest.mark.parametrize("name,value", [("PUBLIC_PATH", "assistant"), ("PUBLIC_PATH", "/a b"),
                                        ("SITE_API", "https://evil.example/api"), ("SITE_API", "/api\">")])
def test_bad_prefixes_stop_the_server(name, value, monkeypatch):
    from lorekeeper.core import http
    monkeypatch.setenv(name, value)
    with pytest.raises(SystemExit):
        http.public_path() if name == "PUBLIC_PATH" else http.site_api()
