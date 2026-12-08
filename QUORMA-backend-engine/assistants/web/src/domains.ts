// One page, two assistants. Everything that differs
// between the archivist and l'Arbitro is here; the loop and the UI take a DomainConfig and never say "lore".

export type DomainId = "lore" | "rules";

export type DomainConfig = {
  id: DomainId;
  /** Client route; the server answers it with index.html. */
  path: "/" | "/regole";
  tabLabel: string;
  /** false: the tab shows "in arrivo" and no chat. */
  enabled: boolean;
  /** The part of /health that must say "ok" for the chat to open (l'Arbitro: a loaded rules pack). */
  requires?: "rules";
  /** «§7.8» in answers and sources links to the ruleset view. */
  rulesetLinks: boolean;
  /** Base of the JSON API for this domain. */
  apiBase: string;
  /** Called by the page with the player's question before the model writes anything. */
  prefetchTool: string;
  /** Opens one record (depth on request; l'Arbitro: a card by name). */
  lookupTool: string;
  /** Words that ask for more ("dettagli", "tutto"…): the page then opens the record itself. */
  depthWords: string[];
  /** A refusal of this kind offers to open the other tab with the question filled in. */
  handOff: { kind: string; to: DomainId; label: string } | null;
  /** Rules only: check numbers in the answer against the results. */
  numberCheck: boolean;
  title: string;
  subtitle: string;
  emptyText: string;
  placeholder: string;
  suggestions: string[];
  /** Shown instead of the first suggestion when the player is logged in (questions about their own games). */
  playerSuggestion?: string;
  /** Sends `match` (the game the conversation is about) with the prefetch: l'Arbitro only. */
  matchAware?: boolean;
};

export const DOMAINS: Record<DomainId, DomainConfig> = {
  lore: {
    id: "lore",
    path: "/",
    tabLabel: "Archivio",
    enabled: true,
    apiBase: "/api",
    prefetchTool: "search_lore",
    lookupTool: "get_note",
    depthWords: ["dettagli", "tutto", "di più", "di piu", "approfondisci", "raccontami tutto"],
    handOff: { kind: "rules", to: "rules", label: "Chiedilo all'Arbitro" },
    numberCheck: false,
    rulesetLinks: false,
    title: "L'Archivio",
    subtitle: "Chiedi all'archivista ciò che i registri custodiscono del mondo di QUORMA.",
    emptyText: "Gli atti sono aperti. Chiedi di un nome, di un luogo, di un'epoca.",
    placeholder: "Chiedi all'archivista…",
    suggestions: ["Chi è Lorna?", "Che cosa sono le Potenze Artificiali?", "Che cosa nessuno sa?"],
  },
  rules: {
    id: "rules",
    path: "/regole",
    tabLabel: "Regole",
    enabled: true,
    requires: "rules",
    apiBase: "/api/rules",
    prefetchTool: "search_rules",
    lookupTool: "get_card",
    depthWords: [],
    handOff: { kind: "lore", to: "lore", label: "Chiedilo all'Archivio" },
    numberCheck: true,
    rulesetLinks: true,
    title: "L'Arbitro",
    subtitle: "Le regole del gioco, lette dal regolamento e dalle carte.",
    emptyText: "Chiedi una regola, una parola chiave o una carta: ti dico cosa dice il regolamento, e dove.",
    placeholder: "Chiedi una regola…",
    suggestions: ["Come si calcola lo spill?", "Cosa fa Scudo?", "Quante carte deve avere un mazzo?"],
    playerSuggestion: "Com'è andata la mia ultima partita?",
    matchAware: true,
  },
};

export const DOMAIN_LIST: DomainConfig[] = [DOMAINS.lore, DOMAINS.rules];

/** The tab of a path: «/regole/testo» (the ruleset view) belongs to the Regole tab. */
export function domainForPath(path: string): DomainConfig {
  return DOMAIN_LIST.find((d) => d.path === path || (d.path !== "/" && path.startsWith(`${d.path}/`))) ?? DOMAINS.lore;
}
