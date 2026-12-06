import {
  ActionBarPrimitive,
  ComposerPrimitive,
  MessagePrimitive,
  ThreadPrimitive,
  useAuiState,
} from "@assistant-ui/react";
import { createContext, type ReactNode, useContext } from "react";
import { MarkdownTextPrimitive } from "@assistant-ui/react-markdown";
import remarkGfm from "remark-gfm";
import { at } from "../base";
import { DOMAINS, type DomainConfig } from "../domains";
import type { HandOff, TurnMeta } from "../loop";
import { RULESET_PATH, refOfTitle, remarkRuleLinks, ruleHref } from "../ruleLinks";

/** Opens the other tab with the question filled in (set by App). */
export const HandOffContext = createContext<(h: HandOff) => void>(() => {});

/** The player (set by App): logged in through the site, the game a link opened, where the site's login is. */
export type PlayerInfo = { loggedIn: boolean; linked: string | null; loginUrl: string | null };
export const PlayerContext = createContext<PlayerInfo>({ loggedIn: false, linked: null, loginUrl: null });

/** The thread's domain, for the parts assistant-ui renders without props. */
const DomainContext = createContext<DomainConfig>(DOMAINS.lore);

// A link of the answer: the ruleset view opens in a new browser tab, so the chat stays as it was.
function AnswerLink({ href, children }: { href?: string; children?: ReactNode }) {
  // the server writes the ruleset view as «/regole/testo»: under a prefix it is at(«/regole/testo»)
  const url = href && href.startsWith(`${RULESET_PATH}`) ? at(href) : href;
  const internal = !!url && url.startsWith(at(RULESET_PATH));
  return (
    <a href={url} target="_blank" rel={internal ? "noopener" : "noopener noreferrer nofollow"}>
      {children}
    </a>
  );
}

// Markdown without raw HTML (react-markdown's default): a model's answer can never inject markup into the page.
// For l'Arbitro, «§7.8» becomes a link to that rule.
function MarkdownText() {
  const domain = useContext(DomainContext);
  return (
    <MarkdownTextPrimitive
      remarkPlugins={domain.rulesetLinks ? [remarkGfm, remarkRuleLinks] : [remarkGfm]}
      components={{ a: AnswerLink }}
      className="md"
    />
  );
}

function UserMessage() {
  return (
    <MessagePrimitive.Root className="msg msg-user">
      <div className="bubble">
        <MessagePrimitive.Parts />
      </div>
    </MessagePrimitive.Root>
  );
}

/** Under each answer: the records returned for this question, collapsed (for curiosity and for checking). A rule
 * of the ruleset links to it. */
function Sources({ sources, links }: { sources: string[]; links: boolean }) {
  if (!sources.length) return null;
  return (
    <details className="sources">
      <summary>Fonti ({sources.length})</summary>
      <ul>
        {sources.map((t) => {
          const ref = links ? refOfTitle(t) : null;
          return (
            <li key={t}>
              {ref ? (
                <a href={ruleHref(ref)} target="_blank" rel="noopener">
                  {t}
                </a>
              ) : (
                t
              )}
            </li>
          );
        })}
      </ul>
    </details>
  );
}

/** The number check: numbers of the answer that no source of this turn contains, or a worked sum. */
function Unverified({ numbers, calculation }: { numbers: string[]; calculation: boolean }) {
  if (!numbers.length && !calculation) return null;
  return (
    <p className="unverified" role="note">
      {calculation && "Contiene un calcolo: il risultato esatto lo calcola il gioco, controllalo prima di fidarti. "}
      {numbers.length > 0 &&
        `Numeri da verificare: ${numbers.join(", ")}. Non compaiono nelle fonti di questa risposta: possono essere un ` +
          "calcolo o un errore. Controllali nel regolamento, o rigenera la risposta."}
    </p>
  );
}

function AssistantMessage() {
  const meta = useAuiState((s) => s.message.metadata?.custom as Partial<TurnMeta> | undefined);
  const running = useAuiState((s) => s.message.status?.type === "running");
  const empty = useAuiState((s) => !s.message.content.some((p) => p.type === "text" && p.text.length > 0));
  const handOff = useContext(HandOffContext);
  const domain = useContext(DomainContext);
  const player = useContext(PlayerContext);
  const target = meta?.handOff ? DOMAINS[meta.handOff.to] : null;
  return (
    <MessagePrimitive.Root className={`msg msg-assistant${meta?.error ? " msg-error" : ""}`}>
      <div className="bubble">
        {running && empty ? (
          <p className="thinking">{meta?.sources ? "Leggo gli atti…" : "Consulto l'archivio…"}</p>
        ) : (
          <MessagePrimitive.Parts components={{ Text: MarkdownText }} />
        )}
      </div>
      {meta?.handOff && target?.enabled && (
        <button type="button" className="btn btn-small handoff" onClick={() => handOff(meta.handOff!)}>
          {meta.handOff.label}
        </button>
      )}
      {meta?.login && player.loginUrl && (
        <a className="btn btn-small handoff" href={player.loginUrl}>
          Accedi a QUORMA
        </a>
      )}
      {!running && <Unverified numbers={meta?.unverified ?? []} calculation={!!meta?.calculation} />}
      {!running && <Sources sources={meta?.sources ?? []} links={domain.rulesetLinks} />}
      <ActionBarPrimitive.Root className="actions" hideWhenRunning autohide="not-last">
        <ActionBarPrimitive.Copy className="action" title="Copia">
          Copia
        </ActionBarPrimitive.Copy>
        <ActionBarPrimitive.Reload className="action" title="Rigenera la risposta">
          Rigenera
        </ActionBarPrimitive.Reload>
      </ActionBarPrimitive.Root>
    </MessagePrimitive.Root>
  );
}

const LINKED_QUESTION = "Spiegami questa partita";

function Welcome({ domain, note }: { domain: DomainConfig; note?: string }) {
  const player = useContext(PlayerContext);
  const linked = domain.matchAware && player.linked;
  let suggestions = domain.suggestions;
  if (player.loggedIn && domain.playerSuggestion) suggestions = [domain.playerSuggestion, ...suggestions.slice(1)];
  if (linked) suggestions = [LINKED_QUESTION, ...suggestions.slice(1)];
  return (
    <div className="welcome">
      <h1>{domain.title}</h1>
      <p className="subtitle">{domain.subtitle}</p>
      {note && <p className="version">{note}</p>}
      <p className="empty-text">{domain.emptyText}</p>
      {linked && (
        <p className="version">
          {player.loggedIn
            ? "Hai aperto una tua partita: chiedimi cosa è successo, anche turno per turno."
            : "Hai aperto una tua partita: accedi a QUORMA per fartela spiegare."}
        </p>
      )}
      {domain.rulesetLinks && (
        <p>
          <a href={at(RULESET_PATH)} target="_blank" rel="noopener">
            Leggi il regolamento
          </a>
        </p>
      )}
      {suggestions.length > 0 && (
        <div className="suggestions">
          {suggestions.map((s) => (
            <ThreadPrimitive.Suggestion key={s} prompt={s} send className="suggestion">
              {s}
            </ThreadPrimitive.Suggestion>
          ))}
        </div>
      )}
    </div>
  );
}

/** `note`: a line under the subtitle (l'Arbitro: which ruleset and data it answers from). */
export function Thread({ domain, note }: { domain: DomainConfig; note?: string }) {
  return (
    <DomainContext.Provider value={domain}>
    <ThreadPrimitive.Root className="thread">
      <ThreadPrimitive.Viewport className="viewport">
        <ThreadPrimitive.Empty>
          <Welcome domain={domain} note={note} />
        </ThreadPrimitive.Empty>
        <ThreadPrimitive.Messages components={{ UserMessage, AssistantMessage }} />
      </ThreadPrimitive.Viewport>
      <ComposerPrimitive.Root className="composer">
        <ComposerPrimitive.Input
          className="composer-input"
          placeholder={domain.placeholder}
          rows={1}
          maxLength={400}
          autoFocus
        />
        <ThreadPrimitive.If running={false}>
          <ComposerPrimitive.Send className="btn btn-primary">Chiedi</ComposerPrimitive.Send>
        </ThreadPrimitive.If>
        <ThreadPrimitive.If running>
          <ComposerPrimitive.Cancel className="btn">Ferma</ComposerPrimitive.Cancel>
        </ThreadPrimitive.If>
      </ComposerPrimitive.Root>
    </ThreadPrimitive.Root>
    </DomainContext.Provider>
  );
}
