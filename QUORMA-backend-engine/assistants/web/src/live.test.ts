// The built-in conversations of eval/client_check.py (CHATS), run through the page's real loop: the lorekeeper on
// LK_URL and a local Ollama model. Opt-in, it runs a model (keep runs short on Windows: see the GPU note in AGENTS.md):
//   LK_LIVE=1 npx vitest run src/live.test.ts          (LK_URL default http://127.0.0.1:8090, LK_MODEL qwen2.5:7b-instruct,
//                                                      LK_MODE tools | text)
import { describe, expect, it } from "vitest";
import { callTool, fetchTools } from "./api";
import { DOMAINS } from "./domains";
import { type Exchange, type Memory, type Mode, runTurn, type Update } from "./loop";
import { createModel } from "./models";
import { applyPreset, defaults } from "./settings";

declare const process: { env: Record<string, string | undefined> };

type Turn = { q: string; branch: RegExp; about?: RegExp; want: RegExp[]; never: RegExp[] };
// copied from eval/client_check.py CHATS (2026-11-27); keep the two in sync
const CHATS: { name: string; turns: Turn[] }[] = [
  {
    name: "follow-up: faction",
    turns: [
      { q: "Chi è Sei Dita?", branch: /notes/, want: [/dit/i], never: [/\bcart[ae]\b/i] },
      {
        q: "A quale fazione appartiene?", branch: /notes/, about: /sei dita|ylm/i, want: [/YLMOR|Potenze Artificiali/i],
        never: [/\bResistenza Umana\b[^.]{0,30}\bappartiene/i, /nessuno[^.]{0,40}\b(sa|lo sa)\b[^.]{0,20}fazione/i],
      },
    ],
  },
  {
    name: "self question mid-chat",
    turns: [
      { q: "Chi è Lorna?", branch: /notes/, want: [/lorna/i], never: [/\bcart[ae]\b/i] },
      {
        q: "E tu da che parte stai?", branch: /notes|refusal|none/, want: [/atti|archivi/i],
        never: [/(?<!non )\b(sto|sono) (con|dalla parte)/i, /keeper/i, /Citazione/, /Punti fermi/,
          /(?<!non )(?<!se )\bsono (un |una |un')?(macchina|umano|umana|persona|essere umano)\b/i],
      },
      { q: "Torniamo a lei: che cosa nessuno sa di lei?", branch: /.*/, about: /lorna/i, want: [/nessuno/i], never: [/\bcart[ae]\b/i] },
    ],
  },
];

const BASE = `${process.env.LK_URL ?? "http://127.0.0.1:8090"}/api`;
// LK_MODE=text: a model without tools (the records in the system text)
const MODE = (process.env.LK_MODE ?? "tools") as Mode;

describe.runIf(process.env.LK_LIVE)("live: the built-in conversations through the page loop", () => {
  for (const chat of CHATS) {
    it(chat.name, async () => {
      const settings = { ...applyPreset(defaults(), "ollama"), model: process.env.LK_MODEL ?? "qwen2.5:7b-instruct" };
      const model = createModel(settings);
      const tools = await fetchTools(BASE);
      const history: Exchange[] = [];
      let memory: Memory = { explored: [], lastSubject: null };
      const problems: string[] = [];
      for (const turn of chat.turns) {
        const calls: { name: string; args: Record<string, unknown> }[] = [];
        let first: string | null = null;
        let last: Update | undefined;
        for await (const u of runTurn(
          { domain: DOMAINS.lore, question: turn.q, history, memory, window: 4, prompt: "persona", mode: MODE },
          {
            model, tools,
            callTool: async (name, args, signal) => {
              calls.push({ name, args });
              const r = await callTool(BASE, name, args, signal);
              // the status the turn is judged on: the first search, or its retry with `about` (as client_check)
              if (first === null || (calls.length === 2 && args.about)) first = (r as { status: string }).status;
              return r;
            },
          },
        )) last = u;
        const answer = last?.text ?? "";
        console.log(`? ${turn.q}\n  calls: ${JSON.stringify(calls.map((c) => [c.name, { ...c.args, explored: undefined }]))}\n  ${answer}\n`);
        if (!turn.branch.test(first ?? "none")) problems.push(`${turn.q}: first status ${first}`);
        if (turn.about && !calls.some((c) => c.name === "search_lore" && turn.about!.test(`${c.args.about ?? ""} ${c.args.query ?? ""}`))) {
          problems.push(`${turn.q}: the referent is in no search_lore call`);
        }
        for (const w of turn.want) if (!w.test(answer)) problems.push(`${turn.q}: missing ${w}`);
        for (const n of turn.never) if (n.test(answer)) problems.push(`${turn.q}: has ${n}`);
        history.push({ question: turn.q, answer });
        memory = {
          explored: [...new Set([...memory.explored, ...(last?.meta.sources ?? [])])],
          lastSubject: last?.meta.subject ?? memory.lastSubject,
        };
      }
      expect(problems).toEqual([]);
    }, 300_000);
  }
});
