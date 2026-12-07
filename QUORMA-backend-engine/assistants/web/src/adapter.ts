// The chat adapter: assistant-ui's LocalRuntime calls run() for every player message. It rebuilds the thread's
// memory from the earlier answers (so edit, regenerate and branches stay right), runs the loop, and turns any
// failure into a line the player can act on.
import type { ChatModelAdapter, ChatModelRunResult, ThreadMessage } from "@assistant-ui/react";
import { ApiError, callTool, fetchTools, type ToolsInfo } from "./api";
import type { DomainConfig } from "./domains";
import type { LanguageModel } from "ai";
import { EmptyAnswer, type Exchange, MAX_EXPLORED, type Memory, type Mode, runTurn, type TurnMeta } from "./loop";
import { createModel, explain } from "./models";
import { presetById } from "./providers";
import type { Settings } from "./settings";

function textOf(m: ThreadMessage): string {
  return m.content
    .map((p) => (p.type === "text" ? p.text : ""))
    .join("")
    .trim();
}

export function lastUserText(messages: readonly ThreadMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i--) if (messages[i].role === "user") return textOf(messages[i]);
  return "";
}

export function metaOf(m: ThreadMessage): TurnMeta | null {
  const c = m.role === "assistant" ? (m.metadata?.custom as Partial<TurnMeta> | undefined) : undefined;
  return c && Array.isArray(c.sources) ? (c as TurnMeta) : null;
}

/** Earlier exchanges (question + final answer, failures left out) and the memory kept in their metadata. */
export function fromThread(
  messages: readonly ThreadMessage[],
  linked: string | null = null,
): { history: Exchange[]; memory: Memory } {
  const history: Exchange[] = [];
  const explored: string[] = [];
  let lastSubject: string | null = null;
  // the game a link opened is the conversation's game until an answer is about another one
  let lastMatch: string | null = linked;
  let question = "";
  // the last message is the player's current question
  for (const m of messages.slice(0, -1)) {
    if (m.role === "user") {
      question = textOf(m);
      continue;
    }
    if (m.role !== "assistant") continue;
    const meta = metaOf(m);
    if (meta) {
      for (const t of meta.sources) if (!explored.includes(t)) explored.push(t);
      if (meta.subject) lastSubject = meta.subject;
      if (meta.match) lastMatch = meta.match;
    }
    const answer = textOf(m);
    if (question && answer && !meta?.error) history.push({ question, answer });
    question = "";
  }
  return { history, memory: { explored: explored.slice(-MAX_EXPLORED), lastSubject, lastMatch } };
}

const toolsCache = new Map<string, Promise<ToolsInfo>>();

/** GET /api/tools once per domain; a failure is forgotten, so the next message tries again. */
function loadTools(apiBase: string): Promise<ToolsInfo> {
  let p = toolsCache.get(apiBase);
  if (!p) {
    p = fetchTools(apiBase);
    toolsCache.set(apiBase, p);
    p.catch(() => toolsCache.delete(apiBase));
  }
  return p;
}

const ARCHIVE_DOWN =
  "Il servizio degli assistenti non risponde in questo momento. Riprova tra poco.";

function failure(text: string): ChatModelRunResult {
  const meta: TurnMeta = { sources: [], subject: null, error: true };
  return {
    content: [{ type: "text", text: `*${text}*` }],
    status: { type: "incomplete", reason: "error" },
    metadata: { custom: meta },
  };
}

export function makeAdapter(
  domain: DomainConfig,
  getSettings: () => Settings,
  getLinked: () => string | null = () => null,
): ChatModelAdapter {
  return {
    async *run({ messages, abortSignal }) {
      const s = getSettings();
      const question = lastUserText(messages);
      const mode: Mode = presetById(s.preset).adapter === "none" ? "none" : s.useTools ? "tools" : "text";
      let model: LanguageModel | null = null;
      if (mode !== "none") {
        try {
          model = createModel(s);
        } catch (e) {
          yield failure(`${explain(e, s).message} Apri le impostazioni (⚙) in alto.`);
          return;
        }
      }
      let tools: ToolsInfo;
      try {
        tools = await loadTools(domain.apiBase);
      } catch {
        yield failure(ARCHIVE_DOWN);
        return;
      }
      const { history, memory } = fromThread(messages, domain.matchAware ? getLinked() : null);
      try {
        for await (const u of runTurn(
          { domain, question, history, memory, window: s.window, prompt: s.prompt, mode, signal: abortSignal },
          { model, tools, callTool: (name, args, signal) => callTool(domain.apiBase, name, args, signal) },
        )) {
          yield { content: [{ type: "text", text: u.text }], metadata: { custom: u.meta } };
        }
      } catch (e) {
        if (abortSignal.aborted) return;
        // a bare TypeError is our own fetch to the lorekeeper: the SDK wraps provider failures in APICallError
        if (e instanceof ApiError || e instanceof TypeError) {
          yield failure(ARCHIVE_DOWN);
        } else if (e instanceof EmptyAnswer) {
          yield failure("Il modello non ha dato una risposta. Riprova, o prova un altro modello.");
        } else {
          yield failure(explain(e, s).message);
        }
      }
    },
  };
}
