// The player's login, reused from the site: the page is on the same origin as Quorma (the site at /, the page at
// /assistant/), so the site's session is readable here. It is turned into a 15-minute service token at the backend
// (POST {siteApi}/auth/service-token, decision 2026-12-06-service-tokens), which reads only the player's cards and
// matches; the login token itself never leaves this module. Inside Quorma later, the provider is fed by Quorma's own
// session instead (setAuthProvider in api.ts is the one hook).

/** As Quorma/src/lib/auth.ts writes it. */
export type SiteSession = { token: string; username: string; expiresAt: number; role?: string };
export const SESSION_KEY = "quorma.session";
const MARGIN_MS = 60_000; // ask again a minute before the service token expires

function storages(): Storage[] {
  try {
    return [window.localStorage, window.sessionStorage];
  } catch {
    return [];
  }
}

/** The site's session, or null (none, expired, the demo session, an admin: admins do not play). */
export function readSiteSession(from: Storage[] = storages(), now = Date.now()): SiteSession | null {
  for (const s of from) {
    let raw: string | null = null;
    try {
      raw = s.getItem(SESSION_KEY);
    } catch {
      continue;
    }
    if (!raw) continue;
    try {
      const v = JSON.parse(raw) as Partial<SiteSession>;
      if (typeof v.token !== "string" || typeof v.username !== "string" || typeof v.expiresAt !== "number") return null;
      if (v.expiresAt <= now || v.token === "demo" || v.role === "ADMIN") return null;
      return v as SiteSession;
    } catch {
      return null;
    }
  }
  return null;
}

type Cached = { login: string; token: string; until: number };

/**
 * A token provider for api.ts: the service token of the site's current session, cached until a minute before it
 * expires; null when nobody is logged in or the backend refuses (an expired site login: 401).
 */
export function serviceTokenProvider(
  siteApi: string,
  read: () => SiteSession | null = readSiteSession,
  fetchFn: typeof fetch = (...a) => fetch(...a),
): () => Promise<string | null> {
  let cached: Cached | null = null;
  let pending: Promise<string | null> | null = null;
  return async () => {
    const session = read();
    if (!session) {
      cached = null;
      return null;
    }
    if (cached && cached.login === session.token && cached.until > Date.now()) return cached.token;
    if (pending) return pending;
    pending = (async () => {
      try {
        const res = await fetchFn(`${siteApi}/auth/service-token`, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${session.token}` },
          body: JSON.stringify({ audience: "assistants" }),
        });
        if (!res.ok) return null;
        const body = (await res.json()) as { token?: string; expiresInSeconds?: number };
        if (!body.token) return null;
        cached = { login: session.token, token: body.token, until: Date.now() + (body.expiresInSeconds ?? 0) * 1000 - MARGIN_MS };
        return body.token;
      } catch {
        return null;
      } finally {
        pending = null;
      }
    })();
    return pending;
  };
}

/** `?partita=<seriesId>&gioco=<n>`: the game a link opens, as the server's `match` («<seriesId>:<n>»). */
export function linkedMatch(search: string): string | null {
  const p = new URLSearchParams(search);
  const id = (p.get("partita") ?? "").trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
  const game = (p.get("gioco") ?? "").trim();
  return /^[1-3]$/.test(game) ? `${id.toLowerCase()}:${game}` : id.toLowerCase();
}
