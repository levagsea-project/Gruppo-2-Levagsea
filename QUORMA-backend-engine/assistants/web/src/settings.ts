// Settings stay in the browser. The key: sessionStorage by default (gone with the tab), localStorage only when the
// player ticks "Ricorda la chiave su questo dispositivo". Nothing here is ever sent to the lorekeeper.
import { presetById } from "./providers";

export type Settings = {
  preset: string;
  baseURL: string;
  model: string;
  apiKey: string;
  rememberKey: boolean;
  /** Exchanges (question + final answer) sent back to the model. */
  window: number;
  useTools: boolean;
  /** Developer switch, not in the player's panel: "persona" (default) or "none" (server instructions only). */
  prompt: "persona" | "none";
};

const SETTINGS_KEY = "lk.settings";
const KEY_KEY = "lk.apiKey";
export const WINDOW_MIN = 0;
export const WINDOW_MAX = 20;

export function defaults(): Settings {
  const p = presetById("ollama");
  return {
    preset: p.id, baseURL: p.baseURL, model: p.models[0] ?? "", apiKey: "", rememberKey: false, window: 6,
    useTools: true, prompt: "persona",
  };
}

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function loadSettings(local: Store = localStorage, session: Store = sessionStorage): Settings {
  const base = defaults();
  let saved: Partial<Settings> = {};
  try {
    saved = JSON.parse(local.getItem(SETTINGS_KEY) ?? "{}") as Partial<Settings>;
  } catch {
    /* corrupt: defaults */
  }
  const s: Settings = { ...base, ...saved, apiKey: "" };
  s.window = clampWindow(s.window);
  s.apiKey = (s.rememberKey ? local.getItem(KEY_KEY) : session.getItem(KEY_KEY)) ?? "";
  return s;
}

export function saveSettings(s: Settings, local: Store = localStorage, session: Store = sessionStorage): void {
  const { apiKey, ...rest } = s;
  local.setItem(SETTINGS_KEY, JSON.stringify(rest));
  // the key lives in exactly one place
  if (s.rememberKey) {
    session.removeItem(KEY_KEY);
    if (apiKey) local.setItem(KEY_KEY, apiKey);
    else local.removeItem(KEY_KEY);
  } else {
    local.removeItem(KEY_KEY);
    if (apiKey) session.setItem(KEY_KEY, apiKey);
    else session.removeItem(KEY_KEY);
  }
}

export function clearKey(local: Store = localStorage, session: Store = sessionStorage): void {
  local.removeItem(KEY_KEY);
  session.removeItem(KEY_KEY);
}

export function clampWindow(n: unknown): number {
  const v = Math.round(Number(n));
  return Number.isFinite(v) ? Math.min(WINDOW_MAX, Math.max(WINDOW_MIN, v)) : 6;
}

/** Choosing a preset fills its base URL and first model; every field stays editable afterwards. */
export function applyPreset(s: Settings, presetId: string): Settings {
  const p = presetById(presetId);
  return { ...s, preset: p.id, baseURL: p.baseURL, model: p.models[0] ?? "" };
}
