import { APICallError } from "ai";

declare const process: { env: Record<string, string | undefined> };
import { describe, expect, it } from "vitest";
import { createModel, explain, listModels, SetupError, testConnection } from "./models";
import { applyPreset, defaults, type Settings } from "./settings";

const settings = (preset: string, extra: Partial<Settings> = {}): Settings => ({
  ...applyPreset(defaults(), preset),
  ...extra,
});

function fakeFetch(body: unknown, status = 200) {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  const f = (async (url: string, init?: RequestInit) => {
    calls.push({ url, headers: (init?.headers ?? {}) as Record<string, string> });
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { f, calls };
}

describe("listModels", () => {
  it("reads an OpenAI-compatible list with the bearer key", async () => {
    const { f, calls } = fakeFetch({ data: [{ id: "b" }, { id: "a" }, { id: "a" }] });
    expect(await listModels(settings("openrouter", { apiKey: "k" }), undefined, f)).toEqual(["a", "b"]);
    expect(calls[0].url).toBe("https://openrouter.ai/api/v1/models");
    expect(calls[0].headers.authorization).toBe("Bearer k");
  });

  it("reads Gemini's list, only models that generate content", async () => {
    const { f, calls } = fakeFetch({
      models: [
        { name: "models/gemini-x", supportedGenerationMethods: ["generateContent"] },
        { name: "models/embed-y", supportedGenerationMethods: ["embedContent"] },
      ],
    });
    expect(await listModels(settings("gemini", { apiKey: "g" }), undefined, f)).toEqual(["gemini-x"]);
    expect(calls[0].headers["x-goog-api-key"]).toBe("g");
    expect(calls[0].url).not.toContain("key=");          // the key never goes in a URL
  });

  it("sends Anthropic's browser header", async () => {
    const { f, calls } = fakeFetch({ data: [{ id: "claude-x" }] });
    await listModels(settings("claude", { apiKey: "c" }), undefined, f);
    expect(calls[0].headers["anthropic-dangerous-direct-browser-access"]).toBe("true");
    expect(calls[0].headers["x-api-key"]).toBe("c");
  });

  it("turns an HTTP error into a key problem", async () => {
    const { f } = fakeFetch({ error: "bad key" }, 401);
    const s = settings("openai", { apiKey: "x" });
    const err = await listModels(s, undefined, f).catch((e) => e);
    expect(explain(err, s).problem).toBe("key");
  });
});

describe("createModel and explain", () => {
  it("refuses an incomplete setup before any request", () => {
    expect(() => createModel(settings("claude", { model: "m" }))).toThrow(SetupError);       // no key
    expect(() => createModel(settings("custom", { model: "m" }))).toThrow(SetupError);       // no address
    expect(() => createModel(settings("none"))).toThrow(SetupError);
    expect(createModel(settings("ollama"))).toBeTruthy();                                    // no key needed
  });

  it("explains the common failures", () => {
    const s = settings("ollama");
    const api = (statusCode: number, responseBody = "") =>
      new APICallError({ message: "x", url: "u", requestBodyValues: {}, statusCode, responseBody });
    expect(explain(new TypeError("Failed to fetch"), s).problem).toBe("network");
    expect(explain(new TypeError("Failed to fetch"), s).message).toContain("OLLAMA_ORIGINS");
    expect(explain(api(404), s).problem).toBe("model");
    expect(explain(api(429), s).problem).toBe("limit");
    expect(explain(api(400, "model does not support tools"), s).problem).toBe("tools");
  });

  it("reports a refused connection as a network problem", async () => {
    const r = await testConnection(settings("ollama", { baseURL: "http://127.0.0.1:9/v1" }));
    expect(r.ok).toBe(false);
    expect(r.problem).toBe("network");
  });
});

// The real provider path in Node (no CORS here: the browser check is separate). Opt-in, it runs a local model:
//   LK_LIVE=1 npx vitest run src/models.test.ts            (Ollama, LK_MODEL default qwen2.5:7b-instruct)
describe.runIf(process.env.LK_LIVE)("live: local Ollama", () => {
  const s = settings("ollama", { model: process.env.LK_MODEL ?? "qwen2.5:7b-instruct" });
  it("lists models and streams a tool call", async () => {
    expect(await listModels(s)).toContain(s.model);
    const r = await testConnection(s);
    expect(r.ok, r.message).toBe(true);
    expect(r.toolCalled).toBe(true);
  }, 120_000);
});
