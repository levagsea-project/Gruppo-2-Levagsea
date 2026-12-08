import { describe, expect, it } from "vitest";
import { at, readBase } from "./base";

const doc = (base: string | null, url: string) => ({
  baseURI: url,
  querySelector: () => (base === null ? null : ({ getAttribute: () => base } as unknown as Element)),
});

describe("where the page lives", () => {
  it("behind the proxy, from the server's <base href>", () => {
    expect(readBase(doc("/assistant/", "https://quorma.example/assistant/regole"))).toBe("/assistant");
  });

  it("inside Quorma, with no <base>, the root: not the page's own address", () => {
    const base = readBase(doc(null, "https://quorma.example/app/regole"));
    expect(base).toBe("");
    expect(at("/assistant/api/rules/tools", base)).toBe("/assistant/api/rules/tools");
  });

  it("run alone, at the root", () => {
    expect(readBase(doc(null, "http://127.0.0.1:8090/"))).toBe("");
  });
});
