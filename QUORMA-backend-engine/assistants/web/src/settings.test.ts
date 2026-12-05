import { describe, expect, it } from "vitest";
import { domainForPath, DOMAINS } from "./domains";
import { PRESETS } from "./providers";
import { applyPreset, clampWindow, clearKey, defaults, loadSettings, saveSettings } from "./settings";

function memStore() {
  const m = new Map<string, string>();
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

describe("key storage", () => {
  it("keeps the key in the session only, by default", () => {
    const local = memStore();
    const session = memStore();
    saveSettings({ ...defaults(), apiKey: "sk-test" }, local, session);
    expect(session.m.get("lk.apiKey")).toBe("sk-test");
    expect(local.m.has("lk.apiKey")).toBe(false);
    expect(local.m.get("lk.settings")).not.toContain("sk-test");
    expect(loadSettings(local, session).apiKey).toBe("sk-test");
    expect(loadSettings(local, memStore()).apiKey).toBe(""); // a new tab: gone
  });

  it("moves the key to the device on opt-in, and back", () => {
    const local = memStore();
    const session = memStore();
    saveSettings({ ...defaults(), apiKey: "k", rememberKey: true }, local, session);
    expect(local.m.get("lk.apiKey")).toBe("k");
    expect(session.m.has("lk.apiKey")).toBe(false);
    saveSettings({ ...defaults(), apiKey: "k", rememberKey: false }, local, session);
    expect(local.m.has("lk.apiKey")).toBe(false);
    expect(session.m.get("lk.apiKey")).toBe("k");
    clearKey(local, session);
    expect(loadSettings(local, session).apiKey).toBe("");
  });

  it("survives corrupt settings and clamps the window", () => {
    const local = memStore();
    local.setItem("lk.settings", "{not json");
    expect(loadSettings(local, memStore()).window).toBe(6);
    expect(clampWindow(99)).toBe(20);
    expect(clampWindow(-3)).toBe(0);
    expect(clampWindow("x")).toBe(6);
  });
});

describe("presets and domains", () => {
  it("a preset fills base URL and model", () => {
    const s = applyPreset(defaults(), "openrouter");
    expect(s.baseURL).toBe("https://openrouter.ai/api/v1");
    expect(new Set(PRESETS.map((p) => p.id)).size).toBe(PRESETS.length);
  });

  it("routes map to domains, unknown paths to the archive", () => {
    expect(domainForPath("/regole")).toBe(DOMAINS.rules);
    expect(domainForPath("/")).toBe(DOMAINS.lore);
    expect(domainForPath("/nope")).toBe(DOMAINS.lore);
  });
});
