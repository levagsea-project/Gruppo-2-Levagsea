// Provider presets. The browser calls the provider directly with
// the player's key. Browser access is "untested" until someone tries the preset from a real browser; a preset that
// fails stays listed as "broken" with the reason. Hosts must also be in the server's CSP (core/http.py, PROVIDER_HOSTS).

export type Adapter = "openai-compatible" | "openai" | "google" | "anthropic" | "none";
// untested: nothing checked. preflight: the provider answers the browser's CORS preflight for this page (checked
// 2026-11-27 with curl, Origin http://127.0.0.1:8090); a real request with a key from a browser is still to do.
// works: a real request from a browser worked (Ollama: Edge, 2026-11-27; Ollama and Gemini by hand, 2026-11-28).
export type BrowserAccess = "untested" | "preflight" | "works" | "broken";

export type Preset = {
  id: string;
  label: string;
  adapter: Adapter;
  /** Empty: the SDK default for that adapter. */
  baseURL: string;
  needsKey: boolean;
  keyHint: string;
  models: string[];
  local: boolean;
  access: BrowserAccess;
  note: string;
};

export const PRESETS: Preset[] = [
  {
    id: "ollama", label: "Ollama (locale)", adapter: "openai-compatible", baseURL: "http://localhost:11434/v1",
    needsKey: false, keyHint: "", models: ["qwen3:8b", "qwen2.5:7b-instruct"], local: true, access: "works",
    note: "Con la pagina su localhost funziona così com'è. Da un altro indirizzo: OLLAMA_ORIGINS con l'indirizzo esatto della pagina, mai *.",
  },
  {
    id: "lmstudio", label: "LM Studio (locale)", adapter: "openai-compatible", baseURL: "http://localhost:1234/v1",
    needsKey: false, keyHint: "", models: [], local: true, access: "untested",
    note: "Attiva CORS nelle impostazioni del server di LM Studio.",
  },
  {
    id: "gemini", label: "Gemini", adapter: "google", baseURL: "", needsKey: true,
    keyHint: "Chiave di Google AI Studio", models: [], local: false, access: "works", note: "",
  },
  {
    id: "claude", label: "Claude", adapter: "anthropic", baseURL: "", needsKey: true,
    keyHint: "Chiave Anthropic", models: ["claude-haiku-5-5", "claude-sonnet-5-5"], local: false, access: "preflight",
    note: "",
  },
  {
    id: "openrouter", label: "OpenRouter", adapter: "openai-compatible", baseURL: "https://openrouter.ai/api/v1",
    needsKey: true, keyHint: "Chiave OpenRouter", models: [], local: false, access: "preflight",
    note: "Una chiave per molti modelli, alcuni gratuiti.",
  },
  {
    id: "deepseek", label: "DeepSeek", adapter: "openai-compatible", baseURL: "https://api.deepseek.com/v1",
    needsKey: true, keyHint: "Chiave DeepSeek", models: ["deepseek-chat"], local: false, access: "preflight", note: "",
  },
  {
    id: "openai", label: "OpenAI", adapter: "openai", baseURL: "", needsKey: true, keyHint: "Chiave OpenAI",
    models: [], local: false, access: "preflight", note: "",
  },
  {
    id: "groq", label: "Groq", adapter: "openai-compatible", baseURL: "https://api.groq.com/openai/v1",
    needsKey: true, keyHint: "Chiave Groq", models: [], local: false, access: "preflight", note: "",
  },
  {
    id: "mistral", label: "Mistral", adapter: "openai-compatible", baseURL: "https://api.mistral.ai/v1",
    needsKey: true, keyHint: "Chiave Mistral", models: [], local: false, access: "preflight", note: "",
  },
  {
    id: "custom", label: "Personalizzato (compatibile OpenAI)", adapter: "openai-compatible", baseURL: "",
    needsKey: false, keyHint: "Chiave (se il server la chiede)", models: [], local: false, access: "untested",
    note: "Il server deve accettare chiamate dal browser e comparire nella CSP (CSP_CONNECT_EXTRA).",
  },
  {
    id: "none", label: "Nessun modello", adapter: "none", baseURL: "", needsKey: false, keyHint: "", models: [],
    local: true, access: "works",
    note: "Nessun testo generato: la pagina mostra gli atti trovati dall'archivio.",
  },
];

export function presetById(id: string): Preset {
  return PRESETS.find((p) => p.id === id) ?? PRESETS[0];
}

export const ACCESS_LABEL: Record<BrowserAccess, string> = {
  untested: "da verificare dal browser",
  preflight: "CORS verificato, da provare con una chiave",
  works: "funziona dal browser",
  broken: "non funziona dal browser",
};
