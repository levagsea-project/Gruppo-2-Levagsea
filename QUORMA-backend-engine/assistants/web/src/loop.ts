// The turn loop, driven by a DomainConfig: nothing here says "lore".
//
// 1. Prefetch: the page calls the domain's search tool with the question as written, before the model writes
//    anything; on a bare follow-up it calls once more with `about` = the last subject. (Measured with
//    qwen2.5:7b-instruct: chat 9/15 without, 15/15 with; a 7B model stops searching after the first turn.)
// 2. A refusal or a silence is shown as it is: lines written for this, in voice, no model call.
// 3. Depth on request: "raccontami tutto" opens the first record with more to read (the 7B model never does).
// 4. Messages: server instructions + persona; the last N exchanges as text; the question; the prefetched calls as
//    the model's own tool calls with their results.
// 5. streamText with the server's tools (at most 3 steps, no tools on the last), each call adding `explored`.
//
// Modes: "tools" as above; "text" for models without tool calling (the records go into the system text,
// one step, no tools: prefetch makes this possible); "none" without any model (the records are shown as they are).
import {
  jsonSchema,
  type LanguageModel,
  type ModelMessage,
  stepCountIs,
  streamText,
  type ToolSet,
  tool,
} from "ai";
import type { LoreResult, ToolsInfo } from "./api";
import type { DomainConfig, DomainId } from "./domains";
import { hasCalculation, unverifiedNumbers } from "./numbers";

export const MAX_STEPS = 3;
export const MAX_EXPLORED = 50; // the server refuses more

export type Exchange = { question: string; answer: string };
/** What the page remembers of a thread, rebuilt from the earlier answers' metadata. */
export type Memory = { explored: string[]; lastSubject: string | null; lastMatch?: string | null };
export type HandOff = { to: DomainId; label: string; question: string };
/** Kept on each answer (assistant-ui metadata.custom): the sources line, the next turn's memory, the hand-off. */
export type TurnMeta = {
  sources: string[];
  subject: string | null;
  handOff?: HandOff;
  /** Shown as it came from the server, without a model. */
  direct?: boolean;
  /** Not an answer (a failure explained to the player): left out of the window. */
  error?: boolean;
  /** Number check (domains with `numberCheck`): numbers of the answer that no source of this turn contains. */
  unverified?: string[];
  /** Number check: the answer works out a sum (the player's own case, which the game computes). */
  calculation?: boolean;
  /** The player's game the answer is about («<seriesId>:<game>»): sent as `match` with the next question. */
  match?: string | null;
  /** The server asked the player to log in (refusal of kind `login`): the page offers the site's login. */
  login?: boolean;
};
export type Update = { text: string; meta: TurnMeta };

export type Mode = "tools" | "text" | "none";

export type LoopDeps = {
  /** null only in mode "none". */
  model: LanguageModel | null;
  tools: ToolsInfo;
  callTool: (name: string, args: Record<string, unknown>, signal?: AbortSignal) => Promise<unknown>;
};

export type TurnInput = {
  domain: DomainConfig;
  question: string;
  history: Exchange[];
  memory: Memory;
  /** Exchanges sent back to the model. */
  window: number;
  prompt: "persona" | "none";
  mode?: Mode;
  temperature?: number;
  signal?: AbortSignal;
};

type Call = { name: string; args: Record<string, unknown>; result: LoreResult };

// ------------------------------------------------------------------------------------------------ small helpers
function fold(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function wantsDepth(question: string, words: string[]): boolean {
  const q = ` ${fold(question).replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  return words.some((w) => q.includes(` ${fold(w)} `));
}

function isLoreResult(x: unknown): x is LoreResult {
  return typeof x === "object" && x !== null && "status" in x && "instructions" in x;
}

/** The data blocks' delimiters (`<<<REGOLA | … >>>`, `<<<FINE ATTO>>>`) are for the model: a model that copies one into
 * its answer (seen with qwen2.5:7b) shows the player the plumbing. They are taken out of what the player reads. */
export function cleanAnswer(text: string): string {
  return text.replace(/<<<[^<>\n]{0,200}>>>[ \t]*\n?/g, "");
}

/** The result as the model sees it: the fields for the page stay with the page (they were not in the measured runs). */
export function forModel(r: unknown): unknown {
  if (!isLoreResult(r)) return r;
  const { followup: _f, more: _m, refusal_kind: _k, match: _g, ...rest } = r;
  return rest;
}

/**
 * The server's JSON Schema, simplified for every provider: no `explored` (the page adds it), optional = not
 * required instead of `anyOf [X, null]` (Gemini accepts a subset of JSON Schema), no titles or null defaults.
 */
export function modelSchema(schema: Record<string, unknown>): Record<string, unknown> {
  const clean = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(clean);
    if (typeof node !== "object" || node === null) return node;
    const n = { ...(node as Record<string, unknown>) };
    if (Array.isArray(n.anyOf)) {
      const kept = (n.anyOf as Record<string, unknown>[]).filter((a) => a.type !== "null");
      if (kept.length === 1) {
        delete n.anyOf;
        Object.assign(n, kept[0]);
      }
    }
    delete n.title;
    if (n.default === null) delete n.default;
    for (const [k, v] of Object.entries(n)) {
      if (k === "properties" && v && typeof v === "object") {
        n[k] = Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([p, s]) => [p, clean(s)]));
      } else if (typeof v === "object") n[k] = clean(v);
    }
    return n;
  };
  const out = clean(schema) as Record<string, unknown>;
  const props = { ...((out.properties as Record<string, unknown>) ?? {}) };
  delete props.explored;
  out.properties = props;
  if (Array.isArray(out.required)) out.required = (out.required as string[]).filter((r) => r !== "explored");
  return out;
}

function acceptsExplored(info: ToolsInfo, name: string): boolean {
  const t = info.tools.find((x) => x.name === name);
  const props = (t?.input_schema as { properties?: Record<string, unknown> } | undefined)?.properties;
  return !!props && "explored" in props;
}

/** Collects what the turn has read: titles for "Fonti" and `explored`, and the last subject. */
class Reading {
  readonly sources: string[] = [];
  /** Everything the calls returned that the answer may quote: titles, record texts, the Regole d'Oro. */
  readonly texts: string[] = [];
  subject: string | null;
  match: string | null;
  private readonly memory: Memory;      // not a parameter property: Quorma builds with `erasableSyntaxOnly`
  constructor(memory: Memory) {
    this.memory = memory;
    this.subject = memory.lastSubject;
    this.match = memory.lastMatch ?? null;
  }
  explored(): string[] {
    return [...new Set([...this.memory.explored, ...this.sources])].slice(-MAX_EXPLORED);
  }
  add(r: unknown): void {
    if (!isLoreResult(r)) return;
    for (const n of r.notes ?? []) {
      if (!this.sources.includes(n.title)) this.sources.push(n.title);
      this.texts.push(n.title, n.text);
    }
    if (r.golden_rules) this.texts.push(r.golden_rules);
    if (r.version) this.texts.push(r.version);
    if (r.subject) this.subject = r.subject;
    if (r.match) this.match = r.match;
  }
}

// --------------------------------------------------------------------------------------------------- the turn
async function prefetch(input: TurnInput, deps: LoopDeps, reading: Reading): Promise<Call[]> {
  const { domain, question, signal } = input;
  const withExplored = (name: string, args: Record<string, unknown>) => {
    const ex = reading.explored();
    return acceptsExplored(deps.tools, name) && ex.length ? { ...args, explored: ex } : args;
  };
  const search = async (args: Record<string, unknown>): Promise<Call> => {
    const a = withExplored(domain.prefetchTool, args);
    return { name: domain.prefetchTool, args: a, result: (await deps.callTool(domain.prefetchTool, a, signal)) as LoreResult };
  };
  // l'Arbitro: the game the conversation is about, so «E al turno 4?» stays on it (the server picks another one
  // when the question names it)
  const match = domain.matchAware && input.memory.lastMatch ? { match: input.memory.lastMatch } : {};
  let first = await search({ query: question, ...match });
  // a bare follow-up («A quale fazione appartiene?»): the referent is the last subject, sent as `about`
  if (first.result.followup && !first.result.subject && input.memory.lastSubject) {
    first = await search({ query: question, about: input.memory.lastSubject, ...match });
  }
  reading.add(first.result);
  const calls = [first];
  if (first.result.status === "notes" && first.result.more?.length && wantsDepth(question, domain.depthWords)) {
    const name = domain.lookupTool;
    const args = withExplored(name, { title: first.result.more[0] });
    const result = (await deps.callTool(name, args, signal)) as LoreResult;
    if (result.status === "notes") {
      reading.add(result);
      calls.push({ name, args, result });
    }
  }
  return calls;
}

export function buildMessages(input: TurnInput, calls: Call[], asToolCalls = true): ModelMessage[] {
  const past = input.window > 0 ? input.history.slice(-input.window) : [];
  const msgs: ModelMessage[] = [];
  for (const ex of past) {
    msgs.push({ role: "user", content: ex.question }, { role: "assistant", content: ex.answer });
  }
  msgs.push({ role: "user", content: input.question });
  if (!asToolCalls) return msgs;
  calls.forEach((c, i) => {
    // the page's own calls, handed over as if the model had made them (synthetic ids, one result per call)
    const toolCallId = `prefetch-${i + 1}`;
    const { explored: _e, ...shown } = c.args;
    msgs.push(
      { role: "assistant", content: [{ type: "tool-call", toolCallId, toolName: c.name, input: shown }] },
      {
        role: "tool",
        content: [{ type: "tool-result", toolCallId, toolName: c.name, output: { type: "json", value: forModel(c.result) as never } }],
      },
    );
  });
  return msgs;
}

export function systemText(info: ToolsInfo, prompt: "persona" | "none"): string {
  return prompt === "none" ? info.instructions : `${info.instructions}\n\n${info.prompt}`;
}

/** The records the calls returned, once each; a later call wins (get_note's depth over the search's surface). */
function records(calls: Call[]) {
  const byTitle = new Map<string, NonNullable<LoreResult["notes"]>[number]>();
  for (const c of calls) for (const n of c.result.notes ?? []) byTitle.set(n.title, n);
  return [...byTitle.values()];
}

/** Mode "text": what a tool result would have carried, in the system text (records, threads, the reminder). */
export function recordsBlock(calls: Call[]): string {
  const notes = records(calls).map((n) => (n.threads.length ? `${n.text}\nAtti collegati: ${n.threads.join(", ")}` : n.text));
  const rules = [...new Set(calls.map((c) => c.result.instructions))];
  const golden = [...new Set(calls.map((c) => c.result.golden_rules).filter((g): g is string => !!g))];
  return [
    "The archive has already been searched for the player's latest question and the results are below; you have no " +
      "tools. Answer only from these records.",
    notes.join("\n\n"),
    ...golden,
    ...rules,
  ].join("\n\n");
}

/** Mode "none": the records as the player reads them, without the delimiters meant for a model. */
export function recordsMarkdown(calls: Call[]): string {
  return records(calls)
    .map((n) => {
      const lines = n.text.split("\n").filter((l) => !/^<<<.*>>>$/.test(l.trim()));
      const threads = n.threads.length ? `\n\n*Atti collegati: ${n.threads.join(", ")}*` : "";
      return `**${n.title}**\n\n${lines.join("\n\n")}${threads}`;
    })
    .join("\n\n---\n\n");
}

function buildTools(input: TurnInput, deps: LoopDeps, reading: Reading): ToolSet {
  const tools: ToolSet = {};
  for (const t of deps.tools.tools) {
    tools[t.name] = tool({
      description: t.description,
      inputSchema: jsonSchema<Record<string, unknown>>(modelSchema(t.input_schema)),
      execute: async (args: Record<string, unknown>) => {
        const ex = reading.explored();
        const a = acceptsExplored(deps.tools, t.name) && ex.length ? { ...args, explored: ex } : args;
        const r = await deps.callTool(t.name, a, input.signal);
        reading.add(r);
        return forModel(r);
      },
    });
  }
  return tools;
}

/** One player message: the updates to show while it streams. Throws on a failure (the adapter explains it). */
export async function* runTurn(input: TurnInput, deps: LoopDeps): AsyncGenerator<Update> {
  const reading = new Reading(input.memory);
  const calls = await prefetch(input, deps, reading);
  const first = calls[0].result;
  const meta = (): TurnMeta => ({
    sources: [...reading.sources],
    subject: reading.subject,
    ...(reading.match ? { match: reading.match } : {}),
  });

  if (first.status !== "notes") {
    const text = first.refusal ?? first.silence ?? "";
    const h = input.domain.handOff;
    const handOff = h && first.refusal_kind === h.kind ? { to: h.to, label: h.label, question: input.question } : undefined;
    const login = first.refusal_kind === "login" ? { login: true } : {};
    yield { text, meta: { ...meta(), direct: true, ...(handOff ? { handOff } : {}), ...login } };
    return;
  }
  const mode = input.mode ?? "tools";
  if (mode === "none" || !deps.model) {
    yield { text: recordsMarkdown(calls), meta: { ...meta(), direct: true } };
    return;
  }
  yield { text: "", meta: meta() }; // the sources are known before the model writes

  const withTools = mode === "tools";
  const result = streamText({
    model: deps.model,
    system: withTools
      ? systemText(deps.tools, input.prompt)
      : `${systemText(deps.tools, input.prompt)}\n\n${recordsBlock(calls)}`,
    messages: buildMessages(input, calls, withTools),
    ...(withTools
      ? {
          tools: buildTools(input, deps, reading),
          stopWhen: stepCountIs(MAX_STEPS),
          // the last step answers: a small model otherwise keeps searching
          prepareStep: ({ stepNumber }: { stepNumber: number }) =>
            stepNumber >= MAX_STEPS - 1 ? { toolChoice: "none" as const } : undefined,
        }
      : {}),
    temperature: input.temperature ?? 0.2,
    maxRetries: 1,
    abortSignal: input.signal,
  });
  let text = "";
  for await (const part of result.fullStream) {
    if (part.type === "error") throw part.error;
    if (part.type === "text-delta") {
      text += part.text;
      yield { text: cleanAnswer(text), meta: meta() };
    } else if (part.type === "tool-result") {
      yield { text: cleanAnswer(text), meta: meta() }; // new sources from the model's own call
    }
  }
  text = cleanAnswer(text);
  if (!text.trim()) throw new EmptyAnswer();
  if (input.domain.numberCheck) {
    const unverified = unverifiedNumbers(text, [...reading.texts, input.question]);
    const calculation = hasCalculation(text);
    if (unverified.length || calculation) {
      yield { text, meta: { ...meta(), ...(unverified.length ? { unverified } : {}), ...(calculation ? { calculation } : {}) } };
    }
  }
}

export class EmptyAnswer extends Error {
  constructor() {
    super("Il modello non ha dato una risposta.");
  }
}
