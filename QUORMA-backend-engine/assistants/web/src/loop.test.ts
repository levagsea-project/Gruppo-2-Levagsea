import type { ThreadMessage } from "@assistant-ui/react";
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";
import { fromThread } from "./adapter";
import type { LoreResult, ToolsInfo } from "./api";
import { DOMAINS } from "./domains";
import { cleanAnswer, EmptyAnswer, forModel, modelSchema, runTurn, type TurnInput, type Update, wantsDepth } from "./loop";

// The schemas exactly as GET /api/tools publishes them (FastMCP), 2026-11-27.
const OPTIONAL_STR = { anyOf: [{ type: "string" }, { type: "null" }], default: null, title: "About" };
const EXPLORED = { anyOf: [{ items: { type: "string" }, type: "array" }, { type: "null" }], default: null, title: "Explored" };
const TOOLS: ToolsInfo = {
  instructions: "SERVER-INSTRUCTIONS",
  prompt: "PERSONA-PROMPT",
  tools: [
    {
      name: "search_lore", description: "search", output_schema: null,
      input_schema: { type: "object", title: "a", required: ["query"],
        properties: { query: { title: "Query", type: "string" }, about: OPTIONAL_STR, explored: EXPLORED } },
    },
    {
      name: "get_note", description: "note", output_schema: null,
      input_schema: { type: "object", required: ["title"], properties: { title: { type: "string" }, explored: EXPLORED } },
    },
    { name: "open_mysteries", description: "mysteries", output_schema: null, input_schema: { type: "object", properties: {} } },
  ],
};

function lore(over: Partial<LoreResult>): LoreResult {
  return {
    status: "notes", notes: null, silence: null, refusal: null, subject: null, instructions: "REMINDER",
    followup: false, more: [], refusal_kind: null, ...over,
  };
}
const note = (title: string) => ({ title, kind: "scheda", tiers: ["surface" as const], text: `<<<ATTO ${title}>>>`, threads: [] });

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};
const say = (text: string) => ({
  stream: simulateReadableStream({
    chunks: [
      { type: "stream-start" as const, warnings: [] },
      { type: "text-start" as const, id: "t" },
      ...text.split(" ").map((w, i) => ({ type: "text-delta" as const, id: "t", delta: (i ? " " : "") + w })),
      { type: "text-end" as const, id: "t" },
      { type: "finish" as const, finishReason: { unified: "stop" as const, raw: undefined }, usage },
    ],
  }),
});
const callsTool = (toolName: string, input: Record<string, unknown>, id = "m1") => ({
  stream: simulateReadableStream({
    chunks: [
      { type: "stream-start" as const, warnings: [] },
      { type: "tool-call" as const, toolCallId: id, toolName, input: JSON.stringify(input) },
      { type: "finish" as const, finishReason: { unified: "tool-calls" as const, raw: undefined }, usage },
    ],
  }),
});

type Served = { name: string; args: Record<string, unknown> };
function server(answer: (name: string, args: Record<string, unknown>) => LoreResult) {
  const calls: Served[] = [];
  return {
    calls,
    callTool: async (name: string, args: Record<string, unknown>) => {
      calls.push({ name, args });
      return answer(name, args);
    },
  };
}

function input(over: Partial<TurnInput> = {}): TurnInput {
  return {
    domain: DOMAINS.lore, question: "Chi è Gino?", history: [], memory: { explored: [], lastSubject: null },
    window: 6, prompt: "persona", ...over,
  };
}

async function collect(gen: AsyncGenerator<Update>): Promise<Update[]> {
  const out: Update[] = [];
  for await (const u of gen) out.push(u);
  return out;
}

// the prompt the model received: messages of the first model call, as the provider layer sees them
const promptOf = (m: MockLanguageModelV4, i = 0) => m.doStreamCalls[i].prompt;

describe("prefetch", () => {
  it("searches with the question before the model, and hands the result over as the model's own call", async () => {
    const srv = server(() => lore({ notes: [note("«Gino», Posatore")], subject: "«Gino», Posatore", more: ["x"] }));
    const model = new MockLanguageModelV4({ doStream: [say("Gino posa le pietre.")] });
    const out = await collect(runTurn(input(), { model, tools: TOOLS, callTool: srv.callTool }));

    expect(srv.calls).toEqual([{ name: "search_lore", args: { query: "Chi è Gino?" } }]);
    const prompt = promptOf(model);
    expect(prompt[0]).toMatchObject({ role: "system", content: "SERVER-INSTRUCTIONS\n\nPERSONA-PROMPT" });
    expect(prompt[1]).toMatchObject({ role: "user" });
    const call = prompt[2].content[0] as { type: string; input: unknown; toolCallId: string };
    expect(call).toMatchObject({ type: "tool-call", toolName: "search_lore", input: { query: "Chi è Gino?" } });
    const result = prompt[3].content[0] as { type: string; toolCallId: string; output: { value: Record<string, unknown> } };
    expect(result.toolCallId).toBe(call.toolCallId);
    // the page's own fields stay with the page
    expect(result.output.value).not.toHaveProperty("followup");
    expect(result.output.value).not.toHaveProperty("more");
    expect(result.output.value).toHaveProperty("subject", "«Gino», Posatore");

    const last = out.at(-1)!;
    expect(last.text).toBe("Gino posa le pietre.");
    expect(last.meta).toMatchObject({ sources: ["«Gino», Posatore"], subject: "«Gino», Posatore" });
    expect(out[0]).toMatchObject({ text: "", meta: { sources: ["«Gino», Posatore"] } }); // sources before the text
  });

  it("asks again with `about` on a bare follow-up, and passes explored", async () => {
    const srv = server((_, a) =>
      a.about ? lore({ notes: [note("YLM-66 «Sei Dita»")], subject: "YLM-66 «Sei Dita»" }) : lore({ status: "silence", silence: "…", followup: true }),
    );
    const model = new MockLanguageModelV4({ doStream: [say("YLMOR.")] });
    const memory = { explored: ["YLM-66 «Sei Dita»", "Sereno"], lastSubject: "YLM-66 «Sei Dita»" };
    const out = await collect(runTurn(input({ question: "A quale fazione appartiene?", memory }), { model, tools: TOOLS, callTool: srv.callTool }));

    expect(srv.calls.map((c) => c.args)).toEqual([
      { query: "A quale fazione appartiene?", explored: memory.explored },
      { query: "A quale fazione appartiene?", about: "YLM-66 «Sei Dita»", explored: memory.explored },
    ]);
    expect(out.at(-1)!.text).toBe("YLMOR.");
    const call = promptOf(model)[2].content[0] as { input: Record<string, unknown> };
    expect(call.input).toEqual({ query: "A quale fazione appartiene?", about: "YLM-66 «Sei Dita»" }); // no explored
  });

  it("does not retry a follow-up without a previous subject", async () => {
    const srv = server(() => lore({ status: "silence", silence: "I registri tacciono.", followup: true }));
    const model = new MockLanguageModelV4({ doStream: [] });
    const out = await collect(runTurn(input({ question: "E lei?" }), { model, tools: TOOLS, callTool: srv.callTool }));
    expect(srv.calls).toHaveLength(1);
    expect(out.at(-1)!).toMatchObject({ text: "I registri tacciono.", meta: { direct: true } });
  });

  it("opens the record itself when the player asks for everything", async () => {
    const srv = server((name) =>
      name === "get_note" ? lore({ notes: [note("Lorna")], subject: "Lorna" }) : lore({ notes: [note("Lorna"), note("Faro")], subject: "Lorna", more: ["Lorna"] }),
    );
    const model = new MockLanguageModelV4({ doStream: [say("Tutto su Lorna.")] });
    await collect(runTurn(input({ question: "Raccontami tutto su Lorna" }), { model, tools: TOOLS, callTool: srv.callTool }));
    expect(srv.calls[1]).toEqual({ name: "get_note", args: { title: "Lorna", explored: ["Lorna", "Faro"] } });
    const prompt = promptOf(model);
    expect(prompt.filter((m) => m.role === "tool")).toHaveLength(2);
  });

  it("no depth call without the words, or without more to read", async () => {
    const srv = server(() => lore({ notes: [note("Lorna")], more: ["Lorna"] }));
    const model = new MockLanguageModelV4({ doStream: [say("Lorna.")] });
    await collect(runTurn(input({ question: "Chi è Lorna?" }), { model, tools: TOOLS, callTool: srv.callTool }));
    expect(srv.calls).toHaveLength(1);
    expect(wantsDepth("Dimmi di più su di lei", DOMAINS.lore.depthWords)).toBe(true);
    expect(wantsDepth("Dimmi DI PIÙ!", DOMAINS.lore.depthWords)).toBe(true);
    expect(wantsDepth("Chi è il suo tutore?", DOMAINS.lore.depthWords)).toBe(false); // «tutto» is a word, not a prefix
  });
});

describe("refusal and silence", () => {
  it("shows a refusal as it is, with the hand-off for rules, and never calls the model", async () => {
    const srv = server(() => lore({ status: "refusal", refusal: "Le regole non sono negli atti.", refusal_kind: "rules" }));
    const model = new MockLanguageModelV4({ doStream: [] });
    const out = await collect(runTurn(input({ question: "Quanto danno fa Nono?" }), { model, tools: TOOLS, callTool: srv.callTool }));
    expect(model.doStreamCalls).toHaveLength(0);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({
      text: "Le regole non sono negli atti.",
      meta: { direct: true, handOff: { to: "rules", question: "Quanto danno fa Nono?" } },
    });
  });

  it("no hand-off for other refusals", async () => {
    const srv = server(() => lore({ status: "refusal", refusal: "Sono l'archivista.", refusal_kind: "self" }));
    const out = await collect(runTurn(input({ question: "Chi sei?" }), { model: new MockLanguageModelV4(), tools: TOOLS, callTool: srv.callTool }));
    expect(out[0].meta.handOff).toBeUndefined();
    expect(out[0].text).toBe("Sono l'archivista.");
  });
});

describe("the model's turn", () => {
  it("gives the model simplified schemas and adds explored to its calls", async () => {
    const srv = server((name) => (name === "get_note" ? lore({ notes: [note("Faro cieco")], subject: "Faro cieco" }) : lore({ notes: [note("Gino")], subject: "Gino" })));
    const model = new MockLanguageModelV4({ doStream: [callsTool("get_note", { title: "Faro cieco" }), say("Il faro.")] });
    const out = await collect(runTurn(input({ memory: { explored: ["Vecchio"], lastSubject: null } }), { model, tools: TOOLS, callTool: srv.callTool }));

    expect(srv.calls[1]).toEqual({ name: "get_note", args: { title: "Faro cieco", explored: ["Vecchio", "Gino"] } });
    const tools = model.doStreamCalls[0].tools as unknown as { name: string; inputSchema: Record<string, unknown> }[];
    const search = tools.find((t) => t.name === "search_lore")!.inputSchema as { properties: Record<string, unknown>; required: string[] };
    expect(Object.keys(search.properties)).toEqual(["query", "about"]);
    expect(search.properties.about).toEqual({ type: "string" });
    expect(search.required).toEqual(["query"]);
    expect(out.at(-1)!.meta.sources).toEqual(["Gino", "Faro cieco"]);
    expect(out.at(-1)!.meta.subject).toBe("Faro cieco");
  });

  it("stops after three steps, the last without tools", async () => {
    const srv = server(() => lore({ notes: [note("Gino")] }));
    const model = new MockLanguageModelV4({
      doStream: [callsTool("search_lore", { query: "a" }, "a"), callsTool("search_lore", { query: "b" }, "b"), say("Basta.")],
    });
    const out = await collect(runTurn(input(), { model, tools: TOOLS, callTool: srv.callTool }));
    expect(model.doStreamCalls).toHaveLength(3);
    expect(model.doStreamCalls[0].toolChoice?.type).not.toBe("none");
    expect(model.doStreamCalls[2].toolChoice).toEqual({ type: "none" });
    expect(out.at(-1)!.text).toBe("Basta.");
  });

  it("keeps the last N exchanges as text only", async () => {
    const srv = server(() => lore({ notes: [note("Gino")] }));
    const model = new MockLanguageModelV4({ doStream: [say("ok")] });
    const history = Array.from({ length: 5 }, (_, i) => ({ question: `q${i}`, answer: `a${i}` }));
    await collect(runTurn(input({ history, window: 2 }), { model, tools: TOOLS, callTool: srv.callTool }));
    const texts = promptOf(model)
      .filter((m) => m.role === "user" || (m.role === "assistant" && m.content.some((p) => p.type === "text")))
      .map((m) => (m.content as { type: string; text?: string }[]).map((p) => p.text ?? "").join(""));
    expect(texts).toEqual(["q3", "a3", "q4", "a4", "Chi è Gino?"]);
  });

  it("the persona can be left out (developer switch)", async () => {
    const srv = server(() => lore({ notes: [note("Gino")] }));
    const model = new MockLanguageModelV4({ doStream: [say("ok")] });
    await collect(runTurn(input({ prompt: "none" }), { model, tools: TOOLS, callTool: srv.callTool }));
    expect(promptOf(model)[0]).toMatchObject({ role: "system", content: "SERVER-INSTRUCTIONS" });
  });

  it("an empty answer is an error, not silence", async () => {
    const srv = server(() => lore({ notes: [note("Gino")] }));
    const model = new MockLanguageModelV4({ doStream: [say("")] });
    await expect(collect(runTurn(input(), { model, tools: TOOLS, callTool: srv.callTool }))).rejects.toBeInstanceOf(EmptyAnswer);
  });
});

describe("helpers", () => {
  it("modelSchema leaves the server's schema untouched", () => {
    const before = JSON.stringify(TOOLS.tools[0].input_schema);
    modelSchema(TOOLS.tools[0].input_schema);
    expect(JSON.stringify(TOOLS.tools[0].input_schema)).toBe(before);
  });

  it("forModel passes non-lore results through", () => {
    expect(forModel({ mysteries: [] })).toEqual({ mysteries: [] });
  });

  it("fromThread rebuilds the window and the memory, leaving failures out", () => {
    const user = (text: string) => ({ role: "user", content: [{ type: "text", text }] });
    const bot = (text: string, custom: unknown) => ({ role: "assistant", content: [{ type: "text", text }], metadata: { custom } });
    const messages = [
      user("Chi è Sei Dita?"), bot("Una creatura.", { sources: ["YLM-66", "Sereno"], subject: "YLM-66" }),
      user("e poi"), bot("*L'archivio non risponde*", { sources: [], subject: null, error: true }),
      user("Chi è Lorna?"), bot("Una voce.", { sources: ["Lorna", "Sereno"], subject: "Lorna" }),
      user("A quale fazione appartiene?"),
    ] as unknown as ThreadMessage[];
    const { history, memory } = fromThread(messages);
    expect(history).toEqual([
      { question: "Chi è Sei Dita?", answer: "Una creatura." },
      { question: "Chi è Lorna?", answer: "Una voce." },
    ]);
    expect(memory).toEqual({ explored: ["YLM-66", "Sereno", "Lorna"], lastSubject: "Lorna", lastMatch: null });
  });
});

describe("l'Arbitro: the player's game", () => {
  const rulesInput = (over: Partial<TurnInput> = {}) =>
    input({ domain: DOMAINS.rules, question: "E al turno 4?", ...over });
  const user = (text: string) => ({ role: "user", content: [{ type: "text", text }] });
  const bot = (text: string, custom: unknown) => ({ role: "assistant", content: [{ type: "text", text }], metadata: { custom } });

  it("sends the game of the conversation with the prefetch, keeps the result's game, and hides it from the model", async () => {
    const srv = server(() => lore({ notes: [note("Turno 4")], subject: "serie s, partita 2, turno 4", match: "s:2" }));
    const model = new MockLanguageModelV4({ doStream: [say("Al turno 4…")] });
    const memory = { explored: [], lastSubject: null, lastMatch: "s:2" };
    const out = await collect(runTurn(rulesInput({ memory }), { model, tools: TOOLS, callTool: srv.callTool }));
    expect(srv.calls[0]).toEqual({ name: "search_rules", args: { query: "E al turno 4?", match: "s:2" } });
    expect(out.at(-1)!.meta.match).toBe("s:2");
    const result = promptOf(model)[3].content[0] as { output: { value: Record<string, unknown> } };
    expect(result.output.value).not.toHaveProperty("match");
  });

  it("no game in the conversation: no match sent; the archivist never sends one", async () => {
    const srv = server(() => lore({ notes: [note("x")] }));
    await collect(runTurn(rulesInput(), { model: new MockLanguageModelV4({ doStream: [say("ok")] }), tools: TOOLS, callTool: srv.callTool }));
    await collect(runTurn(input({ memory: { explored: [], lastSubject: null, lastMatch: "s:1" } }),
      { model: new MockLanguageModelV4({ doStream: [say("ok")] }), tools: TOOLS, callTool: srv.callTool }));
    expect(srv.calls.map((c) => c.args.match)).toEqual([undefined, undefined]);
  });

  it("a login refusal is shown as it is and offers the login", async () => {
    const srv = server(() => lore({ status: "refusal", refusal: "Devi accedere.", refusal_kind: "login" }));
    const out = await collect(runTurn(rulesInput({ question: "Perché ho perso?" }), { model: new MockLanguageModelV4(), tools: TOOLS, callTool: srv.callTool }));
    expect(out[0]).toMatchObject({ text: "Devi accedere.", meta: { direct: true, login: true } });
  });

  it("fromThread: the linked game first, then the game of the last answer about one", () => {
    const messages = [
      user("Spiegami questa partita"), bot("Hai perso.", { sources: ["Riepilogo"], subject: "x", match: "s:2" }),
      user("Come funziona lo spill?"), bot("Lo spill…", { sources: ["§9.6"], subject: "§9.6" }),
      user("E al turno 3?"),
    ] as unknown as ThreadMessage[];
    expect(fromThread(messages, "s:1").memory.lastMatch).toBe("s:2");
    expect(fromThread([user("Com'è andata?")] as unknown as ThreadMessage[], "s:1").memory.lastMatch).toBe("s:1");
  });
});

describe("models without tools (mode text)", () => {
  it("puts the records in the system text and sends no tools and no tool messages", async () => {
    const srv = server(() =>
      lore({ notes: [{ ...note("Lorna"), threads: ["Sala dei conteggi"] }], subject: "Lorna", instructions: "REMINDER-X" }),
    );
    const model = new MockLanguageModelV4({ doStream: [say("Lorna recita nomi.")] });
    const out = await collect(runTurn(input({ question: "Chi è Lorna?", mode: "text" }), { model, tools: TOOLS, callTool: srv.callTool }));
    const call = model.doStreamCalls[0];
    expect(model.doStreamCalls).toHaveLength(1);
    expect(call.tools ?? []).toHaveLength(0);
    const prompt = call.prompt;
    expect(prompt.some((m) => m.role === "tool")).toBe(false);
    const system = prompt[0].content as string;
    expect(system).toContain("SERVER-INSTRUCTIONS");
    expect(system).toContain("<<<ATTO Lorna>>>");
    expect(system).toContain("Atti collegati: Sala dei conteggi");
    expect(system).toContain("REMINDER-X");
    expect(system).toContain("you have no tools");
    expect(prompt.at(-1)).toMatchObject({ role: "user" });
    expect(out.at(-1)!).toMatchObject({ text: "Lorna recita nomi.", meta: { sources: ["Lorna"], subject: "Lorna" } });
  });

  it("still shows refusals directly and retries follow-ups", async () => {
    const srv = server((_, a) => (a.about ? lore({ notes: [note("Lorna")], subject: "Lorna" }) : lore({ status: "silence", silence: "…", followup: true })));
    const model = new MockLanguageModelV4({ doStream: [say("ok")] });
    await collect(runTurn(input({ question: "E lei?", mode: "text", memory: { explored: [], lastSubject: "Lorna" } }), { model, tools: TOOLS, callTool: srv.callTool }));
    expect(srv.calls[1].args.about).toBe("Lorna");
  });
});

describe("no model (mode none)", () => {
  it("shows the records without delimiters, the depth when asked, and never needs a model", async () => {
    const srv = server((name) =>
      name === "get_note"
        ? lore({ notes: [{ ...note("Lorna"), text: "<<<ATTO | titolo: Lorna>>>\nSuperficie.\nIn profondità: tutto.\n<<<FINE ATTO>>>", threads: ["Sala"] }] })
        : lore({
            notes: [
              { ...note("Lorna"), text: "<<<ATTO | titolo: Lorna>>>\nSuperficie.\n<<<FINE ATTO>>>", threads: ["Sala"] },
              { ...note("Sala"), text: "<<<ATTO | titolo: Sala>>>\nUna stanza.\n<<<FINE ATTO>>>" },
            ],
            subject: "Lorna",
            more: ["Lorna"],
          }),
    );
    const out = await collect(runTurn(input({ question: "Raccontami tutto su Lorna", mode: "none" }), { model: null, tools: TOOLS, callTool: srv.callTool }));
    expect(out).toHaveLength(1);
    const text = out[0].text;
    expect(text).not.toContain("<<<");
    expect(text).toContain("**Lorna**");
    expect(text).toContain("In profondità: tutto."); // get_note's depth replaced the surface
    expect(text.indexOf("**Lorna**")).toBeLessThan(text.indexOf("**Sala**"));
    expect(text).toContain("*Atti collegati: Sala*");
    expect(text.match(/\*\*Lorna\*\*/g)).toHaveLength(1);
    expect(out[0].meta).toMatchObject({ direct: true, subject: "Lorna", sources: ["Lorna", "Sala"] });
  });
});

describe("l'Arbitro: the number check", () => {
  const rule = (title: string, text: string) => ({ title, kind: "regola", source: `regolamento ${title}`, text, threads: [] });
  const found = () =>
    lore({
      notes: [rule("§5.2 Setup", "<<<REGOLA>>>\nOgni giocatore inizia con 12 000 (provvisorio) punti vita.\n<<<FINE REGOLA>>>")],
      golden_rules: "Regola d'Oro 2: modificatori additivi, poi per-mille (1100 = ×1,1).",
    });

  async function lastUpdate(answer: string, question = "Quanti punti vita ho?") {
    const srv = server(() => found());
    let last: Update | undefined;
    for await (const u of runTurn(input({ domain: DOMAINS.rules, question }), {
      model: new MockLanguageModelV4({ doStream: async () => say(answer) }), tools: TOOLS, callTool: srv.callTool,
    })) last = u;
    return last!;
  }

  it("passes numbers the results contain, golden rules included", async () => {
    expect((await lastUpdate("Inizi con 12.000 punti vita (§5.2); 1100 per-mille è ×1,1.")).meta.unverified).toBeUndefined();
  });

  it("flags a number no result contains", async () => {
    expect((await lastUpdate("Inizi con 15000 punti vita.")).meta.unverified).toEqual(["15000"]);
  });

  it("accepts a number the player wrote", async () => {
    expect((await lastUpdate("Con 3000 ATK infliggi 3000 danni.", "Se ho 3000 ATK?")).meta.unverified).toBeUndefined();
  });

  it("is off for the archivist", async () => {
    const srv = server(() => lore({ notes: [note("Gino")] }));
    let last: Update | undefined;
    for await (const u of runTurn(input(), {
      model: new MockLanguageModelV4({ doStream: async () => say("Gino ha 9999 anni.") }), tools: TOOLS, callTool: srv.callTool,
    })) last = u;
    expect(last!.meta.unverified).toBeUndefined();
  });
});

describe("what the player reads", () => {
  it("takes copied block delimiters out of the answer", () => {
    const copied = "La regola dello Scudo: <<<REGOLA | Scudo | fonte: parola chiave (dati di gioco)>>> Scudo: il danno…\n<<<FINE REGOLA>>>\nFine.";
    expect(cleanAnswer(copied)).toBe("La regola dello Scudo: Scudo: il danno…\nFine.");
    expect(cleanAnswer("ATK 3000 > DEF 2000, e 5 << 7")).toBe("ATK 3000 > DEF 2000, e 5 << 7");
  });
});
