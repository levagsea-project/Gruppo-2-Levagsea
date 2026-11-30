import { describe, expect, it } from "vitest";
import { canonical, hasCalculation, numbersIn, unverifiedNumbers } from "./numbers";
import { refOfTitle, remarkRuleLinks, splitRefs } from "./ruleLinks";

describe("the number check", () => {
  it("reads numbers in one form", () => {
    expect(canonical("12 000")).toBe("12000");
    expect(canonical("12.000")).toBe("12000");
    expect(canonical("1.100")).toBe("1100");
    expect(canonical("1,1")).toBe("1.1");
    expect(canonical("1.10")).toBe("1.1");
    expect(numbersIn("×1,1 e 1.1 e [12 000] punti, 35%")).toEqual(["1.1", "12000", "35"]);
  });

  it("flags only the numbers no source has", () => {
    const sources = ["Ogni giocatore inizia con 12 000 (provvisorio) punti vita.", "- Coppia: ×1,1 (1100 per-mille)"];
    expect(unverifiedNumbers("Parti con 12.000 punti vita; la coppia vale ×1.1.", sources)).toEqual([]);
    expect(unverifiedNumbers("Con 3000 di ATK fai 3300 danni.", sources)).toEqual(["3000", "3300"]);
  });

  it("sees a worked sum, in plain text or LaTeX", () => {
    expect(hasCalculation("Il danno è (3000 - 2000) = 1000.")).toBe(true);
    expect(hasCalculation("\\( 1000 \\times 1,1 = 1100 \\)")).toBe(true);
    expect(hasCalculation("Moltiplica per ×1,1 (1100 per-mille), come dice §9.6.")).toBe(false);
  });

  it("leaves small counts and ordinals alone, and accepts the question's numbers", () => {
    expect(unverifiedNumbers("1. Le 2 creature accoppiate attaccano (Tier 4).", [])).toEqual([]);
    expect(unverifiedNumbers("Con 3000 di ATK…", ["Se ho 3000 di ATK?"])).toEqual([]);
  });
});

describe("§ links", () => {
  it("splits a text at each rule number", () => {
    expect(splitRefs("vedi §9.6 e § 7.8.")).toEqual([
      { type: "text", value: "vedi " },
      { type: "link", url: "/regole/testo#r-9.6", children: [{ type: "text", value: "§9.6" }] },
      { type: "text", value: " e " },
      { type: "link", url: "/regole/testo#r-7.8", children: [{ type: "text", value: "§ 7.8" }] },
      { type: "text", value: "." },
    ]);
  });

  it("links text nodes only, never inside code or a link", () => {
    const tree = {
      type: "root",
      children: [
        { type: "paragraph", children: [{ type: "text", value: "Lo dice §9.6" }, { type: "inlineCode", value: "§1" }] },
        { type: "link", url: "x", children: [{ type: "text", value: "§2" }] },
      ],
    };
    remarkRuleLinks()(tree);
    const p = tree.children[0].children!;
    expect(p.map((n) => n.type)).toEqual(["text", "link", "inlineCode"]);
    expect(tree.children[1].children![0]).toEqual({ type: "text", value: "§2" });
  });

  it("finds the rule of a source title", () => {
    expect(refOfTitle("§9.6 Fase di Combattimento")).toBe("9.6");
    expect(refOfTitle("Scudo")).toBeNull();
  });
});
