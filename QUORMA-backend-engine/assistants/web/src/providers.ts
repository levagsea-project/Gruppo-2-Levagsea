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

/** The site's address as the player's browser sees it (the server's address once deployed): what Ollama must accept. */
const SITE = typeof window === "undefined" ? "l'indirizzo di questo sito" : window.location.origin;
/** For a provider reached with the player's own key. */
const OWN_KEY = (who: string) =>
  `Serve una tua chiave ${who}. Resta nel tuo browser e va solo a ${who}, mai al server del gioco; l'eventuale costo è tuo.`;

// The notes are for players: they reach the game at the server's address, and the model is theirs (a key of their own,
// or Ollama / LM Studio on their own computer, which is what «localhost» means here).
export const PRESETS: Preset[] = [
  {
    id: "ollama", label: "Ollama (locale)", adapter: "openai-compatible", baseURL: "http://localhost:11434/v1",
    needsKey: false, keyHint: "", models: ["qwen3:8b", "qwen2.5:7b-instruct"], local: true, access: "works",
    note: "Un modello sul tuo computer, gratis e senza chiave. Installa Ollama (ollama.com), scarica un modello " +
      "(ollama pull qwen3:8b) e lascialo acceso. L'indirizzo resta http://localhost:11434/v1: è il tuo computer, non " +
      `il server del gioco. Perché questo sito possa usarlo, imposta OLLAMA_ORIGINS=${SITE} e ` +
      "OLLAMA_CONTEXT_LENGTH=8192, poi riavvia Ollama. Se il browser chiede di accedere ai dispositivi della rete " +
      "locale, consentilo.",
  },
  {
    id: "lmstudio", label: "LM Studio (locale)", adapter: "openai-compatible", baseURL: "http://localhost:1234/v1",
    needsKey: false, keyHint: "", models: [], local: true, access: "untested",
    note: "Un modello sul tuo computer, senza chiave. In LM Studio avvia il server con «Enable CORS» attivo e carica " +
      "un modello. L'indirizzo resta http://localhost:1234/v1: è il tuo computer, non il server del gioco.",
  },
  {
    id: "gemini", label: "Gemini", adapter: "google", baseURL: "", needsKey: true,
    keyHint: "Chiave di Google AI Studio", models: [], local: false, access: "works",
    note: "La chiave è gratuita su aistudio.google.com, con un limite di richieste al giorno. " + OWN_KEY("Google"),
  },
  {
    id: "claude", label: "Claude", adapter: "anthropic", baseURL: "", needsKey: true,
    keyHint: "Chiave Anthropic", models: ["claude-haiku-5-5", "claude-sonnet-5-5"], local: false, access: "preflight",
    note: OWN_KEY("Anthropic"),
  },
  {
    id: "openrouter", label: "OpenRouter", adapter: "openai-compatible", baseURL: "https://openrouter.ai/api/v1",
    needsKey: true, keyHint: "Chiave OpenRouter", models: [], local: false, access: "preflight",
    note: "Una chiave per molti modelli, alcuni gratuiti. " + OWN_KEY("OpenRouter"),
  },
  {
    id: "deepseek", label: "DeepSeek", adapter: "openai-compatible", baseURL: "https://api.deepseek.com/v1",
    needsKey: true, keyHint: "Chiave DeepSeek", models: ["deepseek-chat"], local: false, access: "preflight",
    note: OWN_KEY("DeepSeek"),
  },
  {
    id: "openai", label: "OpenAI", adapter: "openai", baseURL: "", needsKey: true, keyHint: "Chiave OpenAI",
    models: [], local: false, access: "preflight", note: OWN_KEY("OpenAI"),
  },
  {
    id: "groq", label: "Groq", adapter: "openai-compatible", baseURL: "https://api.groq.com/openai/v1",
    needsKey: true, keyHint: "Chiave Groq", models: [], local: false, access: "preflight", note: OWN_KEY("Groq"),
  },
  {
    id: "mistral", label: "Mistral", adapter: "openai-compatible", baseURL: "https://api.mistral.ai/v1",
    needsKey: true, keyHint: "Chiave Mistral", models: [], local: false, access: "preflight", note: OWN_KEY("Mistral"),
  },
  {
    id: "custom", label: "Personalizzato (compatibile OpenAI)", adapter: "openai-compatible", baseURL: "",
    needsKey: false, keyHint: "Chiave (se il server la chiede)", models: [], local: false, access: "untested",
    note: "Un altro servizio compatibile con OpenAI. Funziona solo se accetta chiamate dal browser e se il gioco lo " +
      "consente: chiedi agli amministratori di aggiungerlo.",
  },
  {
    id: "none", label: "Nessun modello", adapter: "none", baseURL: "", needsKey: false, keyHint: "", models: [],
    local: true, access: "works",
    note: "Nessuna risposta scritta: vedi solo i testi trovati (regole, schede, partite, atti).",
  },
];

export function presetById(id: string): Preset {
  return PRESETS.find((p) => p.id === id) ?? PRESETS[0];
}
