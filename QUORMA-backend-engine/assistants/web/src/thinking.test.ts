import { afterEach, describe, expect, it, vi } from "vitest";
import { noThinking } from "./models";
import { applyPreset, defaults } from "./settings";

describe("qwen3 on Ollama runs without thinking", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is the Ollama preset's first model", () => {
    expect(applyPreset(defaults(), "ollama").model).toBe("qwen3:8b");
  });

  it("adds reasoning_effort none to a qwen3 request on Ollama", async () => {
    const seen: string[] = [];
    vi.stubGlobal("fetch", async (_u: unknown, init?: RequestInit) => {
      seen.push(String(init?.body));
      return new Response("{}");
    });
    const f = noThinking({ ...applyPreset(defaults(), "ollama"), model: "qwen3:8b" })!;
    await f("http://localhost:11434/v1/chat/completions", { method: "POST", body: JSON.stringify({ model: "qwen3:8b" }) });
    expect(JSON.parse(seen[0])).toEqual({ model: "qwen3:8b", reasoning_effort: "none" });
  });

  it("leaves other models and providers alone", () => {
    expect(noThinking({ ...applyPreset(defaults(), "ollama"), model: "qwen2.5:7b-instruct" })).toBeUndefined();
    expect(noThinking({ ...applyPreset(defaults(), "lmstudio"), model: "qwen3:8b" })).toBeUndefined();
  });
});
