// The number check (l'Arbitro): every number in an answer must appear in what this question's tool calls returned,
// in the Regole d'Oro or in the question itself. One that does not is a calculation or an invention: the page marks
// the answer. Deterministic, no model.
//
// Numbers are compared in one canonical form: thousands separators dropped («12 000», «12.000» → 12000; the
// ruleset's per-mille «1.100» → 1100), decimal comma read as a point («×1,1» → 1.1). Integers up to 10 are not
// checked: counts and ordinals («le 2 creature», «Tier 4», a numbered list) would raise alarms on every answer.

const NUMBER = /\d{1,3}(?:[ . ]\d{3})+(?!\d)|\d+(?:[.,]\d+)?/g;
const SMALL = 10;

export function canonical(raw: string): string {
  if (/^\d{1,3}(?:[ . ]\d{3})+$/.test(raw)) return raw.replace(/[ . ]/g, "");
  const n = raw.replace(",", ".");
  return n.includes(".") ? n.replace(/0+$/, "").replace(/\.$/, "") : n.replace(/^0+(?=\d)/, "");
}

/** The numbers of a text, canonical, in order, once each. */
export function numbersIn(text: string): string[] {
  return [...new Set([...text.matchAll(NUMBER)].map((m) => canonical(m[0])))];
}

// A worked sum: «1000 × 1,1 = 1100», «3000 - 2000 = 1000», LaTeX «1000 \times 1,1 = 1100». The model computes the
// player's own case although it is told not to (measured with qwen2.5:7b-instruct), and its result may happen to
// contain numbers the sources have, so the number check alone would not see it.
const SUM = /\d[\d.,]*\s*(?:[-+×x*/÷:]|\\times|\\cdot)\s*\d[\d.,]*\s*(?:\\\)|\))?\s*=\s*\\?\(?\s*\d/;

export function hasCalculation(answer: string): boolean {
  return SUM.test(answer);
}

function checked(n: string): boolean {
  return n.includes(".") || Number(n) > SMALL;
}

/** The numbers of the answer that none of the sources contains (as the answer writes them, once each). */
export function unverifiedNumbers(answer: string, sources: string[]): string[] {
  const known = new Set(sources.flatMap(numbersIn));
  const out: string[] = [];
  for (const m of answer.matchAll(NUMBER)) {
    const n = canonical(m[0]);
    if (checked(n) && !known.has(n) && !out.includes(m[0])) out.push(m[0]);
  }
  return out;
}
