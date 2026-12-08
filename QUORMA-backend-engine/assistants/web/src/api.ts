// The lorekeeper's JSON API (GET /api/tools, POST /api/tools/{name}). Every call to our server goes through this
// module, so the login later ("Accedi con QUORMA") is one change here:
// setAuthProvider() hands a function that returns the 15-minute service token, sent as Authorization: Bearer.
// The provider calls (the player's key) never pass through here: they go from the browser to the provider.
import { at } from "./base";

export type NoteView = {
  title: string;
  kind: string;
  /** The archivist only. */
  tiers?: ("surface" | "depth")[];
  /** L'Arbitro only: where the rule comes from («regolamento §9.6, v1.0-alpha»). */
  source?: string;
  text: string;
  threads: string[];
};

export type LoreResult = {
  status: "notes" | "silence" | "refusal";
  notes: NoteView[] | null;
  silence: string | null;
  refusal: string | null;
  subject: string | null;
  instructions: string;
  followup: boolean;
  more: string[];
  refusal_kind: string | null;
  /** L'Arbitro only: the player's game a result is about («<seriesId>:<game>»), sent back as `match`. */
  match?: string | null;
  /** L'Arbitro only: the Regole d'Oro (in every result with rules) and the ruleset and data it answers from. */
  golden_rules?: string | null;
  version?: string;
};

export type ToolInfo = {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
  output_schema: Record<string, unknown> | null;
};

export type ToolsInfo = {
  instructions: string;
  prompt: string;
  tools: ToolInfo[];
};

// Fields declared apart, not as constructor parameter properties: Quorma imports this module and builds with
// `erasableSyntaxOnly`, which forbids them.
export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

type TokenProvider = () => Promise<string | null>;
let tokenProvider: TokenProvider | null = null;

/** The player's service token (session.ts, from the site's login): null signs out. */
export function setAuthProvider(fn: TokenProvider | null): void {
  tokenProvider = fn;
}

async function headers(json: boolean): Promise<Record<string, string>> {
  const h: Record<string, string> = { accept: "application/json" };
  if (json) h["content-type"] = "application/json";
  const token = tokenProvider ? await tokenProvider() : null;
  if (token) h.authorization = `Bearer ${token}`;
  return h;
}

async function parse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let msg = `${res.status}`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) msg = `${res.status} ${body.error}`;
    } catch {
      /* not JSON */
    }
    throw new ApiError(res.status, msg);
  }
  return (await res.json()) as T;
}

/** Tool descriptions, server instructions and the persona prompt: fetched once, so they never drift from MCP. */
export async function fetchTools(
  apiBase: string,
  signal?: AbortSignal,
): Promise<ToolsInfo> {
  return parse(
    await fetch(at(`${apiBase}/tools`), { headers: await headers(false), signal }),
  );
}

export async function callTool<T = LoreResult>(
  apiBase: string,
  name: string,
  args: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<T> {
  const res = await fetch(at(`${apiBase}/tools/${encodeURIComponent(name)}`), {
    method: "POST",
    headers: await headers(true),
    body: JSON.stringify(args),
    signal,
  });
  return parse(res);
}

export type RulesHealth = {
  status: "ok" | "off";
  stamp?: string;
};
export type Health = {
  status: string;
  search: string;
  disclosure: string;
  documents: number;
  rules?: RulesHealth;
  /** `login`: the site's API on this origin, to reuse the player's site session (null: no login here). */
  player?: { login: string | null };
};

export async function fetchHealth(signal?: AbortSignal): Promise<Health> {
  return parse(
    await fetch(at("/health"), { headers: await headers(false), signal }),
  );
}

/** `examples`: the rule's «Esempio» blocks, shown to people only (never sent to the model). */
export type RuleText = {
  ref: string;
  title: string;
  section: string;
  text: string;
  examples?: string[];
};
export type Ruleset = {
  version: string;
  golden_rules: string;
  rules: RuleText[];
};

/** The ruleset as l'Arbitro has it (its rules pack), for the reading view. */
export async function fetchRuleset(signal?: AbortSignal): Promise<Ruleset> {
  return parse(
    await fetch(at("/api/rules/ruleset"), {
      headers: await headers(false),
      signal,
    }),
  );
}
