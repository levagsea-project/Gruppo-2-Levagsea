// «§7.8» in l'Arbitro's answers and sources becomes a link to that rule in the ruleset view (/regole/testo#r-7.8).
// A remark plugin on the Markdown tree, so links are made from text nodes only: never inside code or another link,
// and never from raw HTML (the answer is rendered without it).

import { at } from "./base";

/** The route of the ruleset view; links to it go through at() (the page may be served under a prefix). */
export const RULESET_PATH = "/regole/testo";
const REF = /§\s?(\d+(?:\.\d+)*)/g;

export const anchorId = (ref: string) => `r-${ref}`;
export const ruleHref = (ref: string) => `${at(RULESET_PATH)}#${anchorId(ref)}`;

/** The rule number a source title starts with («§9.6 Fase di Combattimento» → 9.6), or null. */
export function refOfTitle(title: string): string | null {
  const m = /^§(\d+(?:\.\d+)*)\b/.exec(title);
  return m ? m[1] : null;
}

type Node = { type: string; value?: string; url?: string; children?: Node[] };

/** A text split into text and link nodes at each «§N.N». */
export function splitRefs(value: string): Node[] {
  const out: Node[] = [];
  let last = 0;
  for (const m of value.matchAll(REF)) {
    const at = m.index ?? 0;
    if (at > last) out.push({ type: "text", value: value.slice(last, at) });
    out.push({ type: "link", url: ruleHref(m[1]), children: [{ type: "text", value: m[0] }] });
    last = at + m[0].length;
  }
  if (last < value.length) out.push({ type: "text", value: value.slice(last) });
  return out;
}

function walk(node: Node): void {
  if (!node.children || node.type === "link" || node.type === "linkReference") return;
  const next: Node[] = [];
  for (const child of node.children) {
    if (child.type === "text" && child.value && REF.test(child.value)) {
      REF.lastIndex = 0;
      next.push(...splitRefs(child.value));
    } else {
      REF.lastIndex = 0;
      walk(child);
      next.push(child);
    }
  }
  node.children = next;
}

/** remark plugin: `remarkPlugins={[remarkRuleLinks]}`. */
export function remarkRuleLinks() {
  return (tree: Node) => walk(tree);
}
