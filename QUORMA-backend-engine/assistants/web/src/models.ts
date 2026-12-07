// The player's model, called from the browser with their key (Vercel AI SDK). Three jobs: build the model for a
// preset, list the provider's models ("Carica modelli"), and one short test request ("Prova connessione") whose
// failure is explained in plain Italian. Nothing here talks to the lorekeeper.
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { APICallError, jsonSchema, type LanguageModel, stepCountIs, streamText, tool } from "ai";
import { presetById } from "./providers";
import type { Settings } from "./settings";

const ANTHROPIC_BASE = "https://api.anthropic.com/v1";
const GOOGLE_BASE = "https://generativelanguage.googleapis.com/v1beta";
const OPENAI_BASE = "https://api.openai.com/v1";
// Anthropic refuses browser calls unless the page says it knows the key is exposed to the browser. Here that is the
// point: the key is the player's own and never leaves their browser except to Anthropic.
const ANTHROPIC_BROWSER = { "anthropic-dangerous-direct-browser-access": "true" };

export class SetupError extends Error {}

function pageOrigin(): string {
  return typeof window === "undefined" ? "l'origine della pagina" : window.location.origin;
}

function base(s: Settings, fallback: string): string {
  return (s.baseURL || fallback).replace(/\/+$/, "");
}

export function createModel(s: Settings): LanguageModel {
  const p = presetById(s.preset);
  if (p.adapter === "none") throw new SetupError("Con «Nessun modello» non c'è un modello da chiamare.");
  if (!s.model) throw new SetupError("Scegli un modello.");
  if (p.needsKey && !s.apiKey) throw new SetupError("Manca la chiave.");
  const apiKey = s.apiKey || undefined;
  switch (p.adapter) {
    case "anthropic":
      return createAnthropic({ apiKey, baseURL: base(s, ANTHROPIC_BASE), headers: ANTHROPIC_BROWSER })(s.model);
    case "google":
      return createGoogleGenerativeAI({ apiKey, baseURL: base(s, GOOGLE_BASE) })(s.model);
    case "openai":
      return createOpenAI({ apiKey, baseURL: base(s, OPENAI_BASE) }).chat(s.model);
    case "openai-compatible":
      if (!s.baseURL) throw new SetupError("Manca l'indirizzo del server.");
      return createOpenAICompatible({ name: p.id, apiKey, baseURL: base(s, ""), fetch: noThinking(s) })(s.model);
  }
}

/** Ollama's qwen3 thinks before every answer unless told not to: seconds of hidden text per turn, and a chat does
 * not need it (measured 2026-12-07: 39/42 with thinking off). Ollama's OpenAI endpoint takes `reasoning_effort`. */
export function noThinking(s: Settings): typeof fetch | undefined {
  if (s.preset !== "ollama" || !/^qwen3/i.test(s.model)) return undefined;
  return async (input, init) => {
    if (init?.body && typeof init.body === "string") {
      try {
        const body = JSON.parse(init.body);
        if (body && typeof body === "object" && !("reasoning_effort" in body)) {
          init = { ...init, body: JSON.stringify({ ...body, reasoning_effort: "none" }) };
        }
      } catch { /* not JSON: send as it is */ }
    }
    return fetch(input, init);
  };
}

/** The provider's model names, sorted. */
export async function listModels(s: Settings, signal?: AbortSignal, f: typeof fetch = fetch): Promise<string[]> {
  const p = presetById(s.preset);
  let url: string;
  const headers: Record<string, string> = { accept: "application/json" };
  switch (p.adapter) {
    case "none":
      return [];
    case "anthropic":
      url = `${base(s, ANTHROPIC_BASE)}/models?limit=100`;
      Object.assign(headers, ANTHROPIC_BROWSER, { "anthropic-version": "2023-06-01" });
      if (s.apiKey) headers["x-api-key"] = s.apiKey;
      break;
    case "google":
      url = `${base(s, GOOGLE_BASE)}/models?pageSize=1000`;
      if (s.apiKey) headers["x-goog-api-key"] = s.apiKey;
      break;
    case "openai":
    case "openai-compatible":
      if (p.adapter === "openai-compatible" && !s.baseURL) throw new SetupError("Manca l'indirizzo del server.");
      url = `${base(s, OPENAI_BASE)}/models`;
      if (s.apiKey) headers.authorization = `Bearer ${s.apiKey}`;
      break;
  }
  const res = await f(url, { headers, signal });
  if (!res.ok) {
    throw new APICallError({
      message: await res.text().catch(() => ""), url, requestBodyValues: {}, statusCode: res.status,
    });
  }
  const body = (await res.json()) as {
    data?: { id: string }[];
    models?: { name: string; supportedGenerationMethods?: string[] }[];
  };
  const names = body.models
    ? body.models
        .filter((m) => !m.supportedGenerationMethods || m.supportedGenerationMethods.includes("generateContent"))
        .map((m) => m.name.replace(/^models\//, ""))
    : (body.data ?? []).map((m) => m.id);
  return [...new Set(names)].sort((a, b) => a.localeCompare(b));
}

export type Problem = "setup" | "network" | "key" | "model" | "limit" | "tools" | "other";

/** A failure in words a player can act on. */
export function explain(e: unknown, s: Settings): { problem: Problem; message: string } {
  if (e instanceof SetupError) return { problem: "setup", message: e.message };
  // the SDK wraps a failed fetch (CORS, refused, wrong host) in an APICallError without a status
  if (APICallError.isInstance(e) && !e.statusCode) return networkProblem(s);
  if (APICallError.isInstance(e)) {
    const status = e.statusCode ?? 0;
    const detail = (e.responseBody || e.message || "").slice(0, 300);
    if (status === 401 || status === 403) {
      return { problem: "key", message: "Il provider rifiuta la chiave (non valida, scaduta o senza permessi)." };
    }
    if (status === 404) {
      return { problem: "model", message: `Modello o indirizzo non trovato. ${detail}`.trim() };
    }
    if (status === 402 || status === 429) {
      return { problem: "limit", message: "Limite o credito esaurito presso il provider. Riprova più tardi." };
    }
    if (status === 400 && /tool|function/i.test(detail)) {
      return {
        problem: "tools",
        message: "Il modello non accetta gli strumenti. Disattiva «Usa gli strumenti» e riprova.",
      };
    }
    return { problem: "other", message: `Errore del provider (${status || "?"}). ${detail}`.trim() };
  }
  const name = e instanceof Error ? e.name : "";
  if (name === "AbortError") return { problem: "other", message: "Annullato." };
  if (e instanceof TypeError || /fetch|network/i.test(String(e))) return networkProblem(s);
  return { problem: "other", message: e instanceof Error ? e.message : String(e) };
}

function networkProblem(s: Settings): { problem: Problem; message: string } {
  const p = presetById(s.preset);
  const local = p.id === "ollama"
    ? ` Ollama è acceso sul tuo computer? Deve accettare questo sito: imposta OLLAMA_ORIGINS=${pageOrigin()} e riavvia Ollama.`
    : p.id === "lmstudio"
      ? " LM Studio è acceso sul tuo computer, con il server avviato e «Enable CORS» attivo?"
      : p.id === "custom"
        ? " Il servizio deve accettare chiamate dal browser, e il gioco deve consentirlo: chiedi agli amministratori."
        : "";
  return {
    problem: "network",
    message: `Il browser non raggiunge il modello: controlla l'indirizzo e che il servizio sia acceso.${local}`,
  };
}

export type CheckResult = {
  ok: boolean;
  message: string;
  problem?: Problem;
  /** With tools on: whether the model called the test tool (a model that never does still works, with prefetch). */
  toolCalled?: boolean;
  ms: number;
};

/** One short streamed request; with tools on, one test tool the model is asked to call. */
export async function testConnection(s: Settings, signal?: AbortSignal): Promise<CheckResult> {
  const t0 = performance.now();
  const ms = () => Math.round(performance.now() - t0);
  let toolCalled = false;
  let text = "";
  try {
    const model = createModel(s);
    const tools = {
      prova: tool({
        description: "Test tool. Call it once with the word given by the user.",
        inputSchema: jsonSchema<{ parola: string }>({
          type: "object",
          properties: { parola: { type: "string" } },
          required: ["parola"],
        }),
        execute: async () => ({ ok: true }),
      }),
    };
    const result = streamText({
      model,
      ...(s.useTools
        ? { tools, stopWhen: stepCountIs(2), prompt: "Call the tool prova with the word «archivio», then reply with one word." }
        : { prompt: "Reply with one word: ok." }),
      maxOutputTokens: 400,
      maxRetries: 0,
      abortSignal: signal,
    });
    for await (const part of result.fullStream) {
      if (part.type === "error") throw part.error;
      if (part.type === "tool-call") toolCalled = true;
      if (part.type === "text-delta") text += part.text;
    }
  } catch (e) {
    return { ok: false, ...explain(e, s), ms: ms() };
  }
  if (!s.useTools) return { ok: true, message: `Connessione riuscita (${ms()} ms).`, ms: ms() };
  return {
    ok: true,
    toolCalled,
    ms: ms(),
    message: toolCalled
      ? `Connessione riuscita, il modello usa gli strumenti (${ms()} ms).`
      : `Connessione riuscita, ma il modello non ha chiamato lo strumento di prova${text ? "" : " e non ha risposto"}. ` +
        "La pagina cerca comunque negli atti prima di chiedere al modello; se le risposte falliscono, disattiva «Usa gli strumenti».",
  };
}
