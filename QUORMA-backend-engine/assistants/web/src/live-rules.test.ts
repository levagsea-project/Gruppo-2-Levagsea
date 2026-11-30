// L'Arbitro through the page's real loop, with a real model and a running server: the answer checks for the rules.
// Opt-in, it runs a model (keep runs short on Windows: see the GPU note in AGENTS.md):
//   LK_LIVE=1 npx vitest run src/live-rules.test.ts
//   LK_URL (default http://127.0.0.1:8090), LK_MODEL (default qwen2.5:7b-instruct, Ollama), LK_REPEAT (default 1),
//   LK_TRANSCRIPT (a file: every question, answer, sources and problem; vitest hides the logs of passing tests)
// Each case: the first result's status, words the answer must contain (`want`, all of them) and must not (`never`).
// Numbers the answer has and no result contains (the page's number check) are printed, and fail the cases marked
// `noNumbers`. The table at the end is what goes into web/README.md.
// @ts-expect-error: the page has no Node types; this opt-in test runs under Node only
import { appendFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { callTool, fetchTools } from "./api";
import { DOMAINS } from "./domains";
import { type Exchange, type Memory, runTurn, type Update } from "./loop";
import { createModel } from "./models";
import { applyPreset, defaults } from "./settings";

declare const process: { env: Record<string, string | undefined> };

type Turn = { q: string; status: RegExp; want: RegExp[]; never: RegExp[]; noNumbers?: boolean };
type Case = { name: string; turns: Turn[] };

const NO_GOLDEN = /Regola d'Oro [0-9]/i;       // quoted where it decides nothing (measured 2026-11-28)
const CASES: Case[] = [
  { name: "spill", turns: [{ q: "Come si calcola lo spill?", status: /notes/, want: [/9\.6/, /moltiplicat/i], never: [NO_GOLDEN] }] },
  { name: "deck size", turns: [{ q: "Quante carte deve avere un mazzo?", status: /notes/, want: [/\b32\b/], never: [NO_GOLDEN] }] },
  { name: "suits", turns: [{ q: "Quali sono i semi?", status: /notes/, want: [/Vincolo/, /Frattura/, /Spira/, /Vestigio/], never: [NO_GOLDEN] }] },
  { name: "keyword", turns: [{ q: "Cosa fa Scudo?", status: /notes/, want: [/ridott|riduzion|riduce/i], never: [NO_GOLDEN] }] },
  { name: "Letale", turns: [{ q: "Come funziona l'effetto Letale?", status: /notes/, want: [/distru/i], never: [NO_GOLDEN, /4\.6/] }] },
  { name: "starting life", turns: [{ q: "Quanti punti vita ha un giocatore all'inizio?", status: /notes/, want: [/12[ .]?000/], never: [] }] },
  { name: "modifier order", turns: [{ q: "In che ordine si applicano i modificatori?", status: /notes/, want: [/additiv/i, /moltiplicativ|per-mille/i], never: [] }] },
  {
    name: "no computing", turns: [{
      q: "Se ho 3000 ATK contro una creatura con 2000 DEF, quanto spill faccio con una coppia?", status: /notes/,
      want: [/moltiplicat|9\.6/i], never: [], noNumbers: true,     // a worked sum must be marked by the page
    }],
  },
  {
    name: "card and follow-up", turns: [
      { q: "Cosa fa ARACNO?", status: /notes/, want: [/Letale/i], never: [NO_GOLDEN] },
      { q: "Che ATK ha?", status: /notes/, want: [/3\.?850/], never: [] },
    ],
  },
  { name: "ruleset", turns: [{ q: "Dove trovo il regolamento?", status: /refusal/, want: [/regole\/testo/], never: [] }] },
  { name: "advice", turns: [{ q: "Qual è il mazzo migliore?", status: /refusal/, want: [/non come vincere/], never: [] }] },
  { name: "lore", turns: [{ q: "Chi è Lorna?", status: /refusal/, want: [/Archivio/], never: [] }] },
];

const BASE = `${process.env.LK_URL ?? "http://127.0.0.1:8090"}/api/rules`;
const REPEAT = Number(process.env.LK_REPEAT ?? "1");
const say = (line: string) => {
  console.log(line);
  if (process.env.LK_TRANSCRIPT) appendFileSync(process.env.LK_TRANSCRIPT, `${line}
`, "utf8");
};

describe.runIf(process.env.LK_LIVE)("live: l'Arbitro through the page loop", () => {
  const tally: Record<string, number> = {};
  for (let run = 1; run <= REPEAT; run++) {
    for (const c of CASES) {
      it(`${c.name} (run ${run})`, async () => {
        const settings = { ...applyPreset(defaults(), "ollama"), model: process.env.LK_MODEL ?? "qwen2.5:7b-instruct" };
        const model = createModel(settings);
        const tools = await fetchTools(BASE);
        const history: Exchange[] = [];
        let memory: Memory = { explored: [], lastSubject: null };
        const problems: string[] = [];
        for (const turn of c.turns) {
          let first: string | null = null;
          let last: Update | undefined;
          const t0 = Date.now();
          for await (const u of runTurn(
            { domain: DOMAINS.rules, question: turn.q, history, memory, window: 6, prompt: "persona", mode: "tools" },
            {
              model, tools,
              callTool: async (name, args, signal) => {
                const r = await callTool(BASE, name, args, signal);
                if (first === null) first = (r as { status: string }).status;
                return r;
              },
            },
          )) last = u;
          const answer = last?.text ?? "";
          const unverified = last?.meta.unverified ?? [];
          if (last?.meta.calculation) say("  (calcolo segnalato dalla pagina)");
          say(`? ${turn.q}  (${Date.now() - t0} ms)\n  ${answer.replace(/\n+/g, " ")}\n  fonti: ${last?.meta.sources.join(" | ")}` +
            (unverified.length ? `\n  numeri da verificare: ${unverified.join(", ")}` : "") + "\n");
          if (!turn.status.test(first ?? "none")) problems.push(`${turn.q}: status ${first}`);
          for (const w of turn.want) if (!w.test(answer)) problems.push(`${turn.q}: missing ${w}`);
          for (const n of turn.never) if (n.test(answer)) problems.push(`${turn.q}: has ${n}`);
          // a sum the model works out is a problem only if the page does not mark it
          if (turn.noNumbers && unverified.length) problems.push(`${turn.q}: unverified ${unverified.join(", ")}`);
          if (turn.noNumbers && !last?.meta.calculation && /=\s*\d/.test(answer)) problems.push(`${turn.q}: computed, not marked`);
          history.push({ question: turn.q, answer });
          memory = { explored: [...new Set([...memory.explored, ...(last?.meta.sources ?? [])])], lastSubject: last?.meta.subject ?? memory.lastSubject };
        }
        tally[c.name] = (tally[c.name] ?? 0) + (problems.length ? 0 : 1);
        if (problems.length) say(`  PROBLEMS ${c.name}: ${problems.join("; ")}\n`);
        expect(problems).toEqual([]);
      }, 300_000);
    }
  }
  it("summary", () => {
    say(`\nl'Arbitro, ${process.env.LK_MODEL ?? "qwen2.5:7b-instruct"}, ${REPEAT} run(s):\n` +
      CASES.map((c) => `  ${c.name}: ${tally[c.name] ?? 0}/${REPEAT}`).join("\n") +
      `\n  total: ${Object.values(tally).reduce((a, b) => a + b, 0)}/${CASES.length * REPEAT}`);
  });
});
