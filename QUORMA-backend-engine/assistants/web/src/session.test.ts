import { describe, expect, it } from "vitest";
import { appPath, at } from "./base";
import { linkedMatch, readSiteSession, SESSION_KEY, serviceTokenProvider, type SiteSession } from "./session";

function store(value: unknown): Storage {
  const data = new Map<string, string>(value === undefined ? [] : [[SESSION_KEY, JSON.stringify(value)]]);
  return { getItem: (k: string) => data.get(k) ?? null } as Storage;
}
const NOW = 1_000_000;
const session = (over: Partial<SiteSession> = {}): SiteSession => ({ token: "login-1", username: "mattia", expiresAt: NOW + 60_000, role: "PLAYER", ...over });

describe("base path", () => {
  it("at() and appPath() under a prefix and at the root", () => {
    expect(at("/api/tools", "/assistant")).toBe("/assistant/api/tools");
    expect(at("/regole", "")).toBe("/regole");
    expect(appPath("/assistant/regole/testo", "/assistant")).toBe("/regole/testo");
    expect(appPath("/assistant", "/assistant")).toBe("/");
    expect(appPath("/assistant/", "/assistant")).toBe("/");
    expect(appPath("/regole", "")).toBe("/regole");
  });
});

describe("the site's session", () => {
  it("reads the local session, else the tab's", () => {
    expect(readSiteSession([store(undefined), store(session())], NOW)?.username).toBe("mattia");
    expect(readSiteSession([store(session({ username: "a" })), store(session({ username: "b" }))], NOW)?.username).toBe("a");
  });

  it("no session for an expired one, the demo, an admin or garbage", () => {
    for (const s of [session({ expiresAt: NOW - 1 }), session({ token: "demo" }), session({ role: "ADMIN" }), { token: 1 }, "x"]) {
      expect(readSiteSession([store(s)], NOW)).toBeNull();
    }
    expect(readSiteSession([store(undefined)], NOW)).toBeNull();
  });
});

describe("the service token", () => {
  const ok = (token: string) => new Response(JSON.stringify({ token, expiresInSeconds: 900 }), { status: 200 });

  it("asks the backend once with the login token and caches the answer", async () => {
    const calls: [string, RequestInit][] = [];
    const fetchFn = (async (url: string, init: RequestInit) => {
      calls.push([url, init]);
      return ok("svc-1");
    }) as unknown as typeof fetch;
    const provider = serviceTokenProvider("/api", () => session(), fetchFn);
    expect(await provider()).toBe("svc-1");
    expect(await provider()).toBe("svc-1");
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toBe("/api/auth/service-token");
    expect((calls[0][1].headers as Record<string, string>).authorization).toBe("Bearer login-1");
    expect(JSON.parse(String(calls[0][1].body))).toEqual({ audience: "assistants" });
  });

  it("a new site login gets a new token; no login or a refusal gives none", async () => {
    let current: SiteSession | null = session();
    let n = 0;
    const fetchFn = (async () => ok(`svc-${++n}`)) as unknown as typeof fetch;
    const provider = serviceTokenProvider("/api", () => current, fetchFn);
    expect(await provider()).toBe("svc-1");
    current = session({ token: "login-2" });
    expect(await provider()).toBe("svc-2");
    current = null;
    expect(await provider()).toBeNull();
    const refused = serviceTokenProvider("/api", () => session(), (async () => new Response("{}", { status: 401 })) as unknown as typeof fetch);
    expect(await refused()).toBeNull();
  });
});

describe("the link that opens a game", () => {
  const id = "3cd44684-2282-4240-8287-e70e9b6df587";
  it("reads ?partita and ?gioco", () => {
    expect(linkedMatch(`?partita=${id}&gioco=2`)).toBe(`${id}:2`);
    expect(linkedMatch(`?partita=${id.toUpperCase()}`)).toBe(id);
    expect(linkedMatch(`?partita=${id}&gioco=9`)).toBe(id);
    expect(linkedMatch("?partita=nope")).toBeNull();
    expect(linkedMatch("")).toBeNull();
  });
});
