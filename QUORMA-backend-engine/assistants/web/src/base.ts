// Where the page lives. Behind the site's proxy it is at /assistant/ (the server sends <base href="/assistant/">,
// lorekeeper/core/http.py, PUBLIC_PATH); run alone it is at /. Every own URL (the API, /health, the routes, the
// ruleset view) goes through at(), and the route is read with appPath(), so the same build works in both places.

/** The path of the page's own `<base href>`, or "" without one. Not `document.baseURI`: with no `<base>` element it is
 * the page's address, so inside Quorma (`/app/regole`, no `<base>`) every call went to `/app/regole/assistant/api/…`,
 * got the site's HTML and read as «L'archivio non risponde» (2026-12-07). */
export function readBase(doc: Pick<Document, "querySelector" | "baseURI"> | undefined =
  typeof document === "undefined" ? undefined : document): string {
  const href = doc?.querySelector("base[href]")?.getAttribute("href");
  if (!doc || !href) return "";
  return new URL(href, doc.baseURI).pathname.replace(/\/+$/, "");
}

/** "" at the root, "/assistant" behind the proxy. */
export const BASE = readBase();

/** A path of the page («/regole», «/api/tools») as the browser reaches it. */
export function at(path: string, base: string = BASE): string {
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

/** The page's route of a browser path: «/assistant/regole» → «/regole». */
export function appPath(pathname: string, base: string = BASE): string {
  if (!base) return pathname || "/";
  if (pathname === base) return "/";
  return pathname.startsWith(`${base}/`) ? pathname.slice(base.length) : pathname;
}
