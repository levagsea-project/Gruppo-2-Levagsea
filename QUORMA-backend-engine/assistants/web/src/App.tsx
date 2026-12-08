import { AssistantRuntimeProvider, useLocalRuntime } from "@assistant-ui/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { makeAdapter } from "./adapter";
import { fetchHealth, type Health, setAuthProvider } from "./api";
import { at } from "./base";
import { SettingsDialog } from "./components/SettingsDialog";
import { RulesetView } from "./components/RulesetView";
import { HandOffContext, PlayerContext, type PlayerInfo, Thread } from "./components/Thread";
import { DOMAIN_LIST, DOMAINS, type DomainConfig, type DomainId, domainForPath } from "./domains";
import type { HandOff } from "./loop";
import { presetById } from "./providers";
import { usePath } from "./router";
import { RULESET_PATH } from "./ruleLinks";
import { linkedMatch, readSiteSession, serviceTokenProvider } from "./session";
import { loadSettings, saveSettings, type Settings } from "./settings";

/** The site's login page (Quorma), at the root of the same origin. */
const SITE_LOGIN = "/accedi";

/** One runtime per tab, each with its own thread; kept mounted so switching tabs keeps the conversation. */
function DomainChat({
  domain,
  getSettings,
  getLinked,
  prefill,
  onPrefilled,
  note,
}: {
  domain: DomainConfig;
  getSettings: () => Settings;
  getLinked: () => string | null;
  prefill: string | null;
  onPrefilled: () => void;
  note?: string;
}) {
  const adapter = useMemo(() => makeAdapter(domain, getSettings, getLinked), [domain, getSettings, getLinked]);
  const runtime = useLocalRuntime(adapter);
  useEffect(() => {
    if (prefill === null) return;
    runtime.thread.composer.setText(prefill); // a hand-off from the other tab: the player sends it
    onPrefilled();
  }, [prefill, runtime, onPrefilled]);
  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <Thread domain={domain} note={note} />
    </AssistantRuntimeProvider>
  );
}

function ComingSoon({ domain, text = "In arrivo." }: { domain: DomainConfig; text?: string }) {
  return (
    <div className="thread">
      <div className="viewport">
        <div className="welcome">
          <h1>{domain.title}</h1>
          <p className="subtitle">{domain.subtitle}</p>
          <p className="empty-text">{text}</p>
        </div>
      </div>
    </div>
  );
}

export function App() {
  const [path, navigate] = usePath();
  const active = domainForPath(path);
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const getSettings = useMemo(() => () => settingsRef.current, []);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [health, setHealth] = useState<Health | null | "down">(null);
  const [prefill, setPrefill] = useState<{ to: DomainId; question: string } | null>(null);
  // a link that opens a game (?partita=<seriesId>&gioco=<n>): l'Arbitro's conversation starts on it
  const [linked] = useState(() => linkedMatch(window.location.search));
  const getLinked = useMemo(() => () => linked, [linked]);
  const [username, setUsername] = useState<string | null>(null);
  const clearPrefill = useMemo(() => () => setPrefill(null), []);
  const handOff = (h: HandOff) => {
    setPrefill({ to: h.to, question: h.question });
    navigate(DOMAINS[h.to].path);
  };

  useEffect(() => {
    const ctl = new AbortController();
    fetchHealth(ctl.signal).then(setHealth, () => {
      if (!ctl.signal.aborted) setHealth("down");
    });
    return () => ctl.abort();
  }, []);

  useEffect(() => {
    if (linked && active.id !== "rules") navigate(DOMAINS.rules.path);
    // once, on load: a later tab switch is the player's choice
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // the player's login, from the site's session on this origin, when the server says where the site's API is
  const loginApi = health && health !== "down" ? (health.player?.login ?? null) : null;
  useEffect(() => {
    if (!loginApi) return;
    setAuthProvider(serviceTokenProvider(loginApi));
    const refresh = () => setUsername(readSiteSession()?.username ?? null);
    refresh();
    window.addEventListener("focus", refresh); // logged in or out on the site in another tab
    return () => {
      window.removeEventListener("focus", refresh);
      setAuthProvider(null);
    };
  }, [loginApi]);
  const player: PlayerInfo = { loggedIn: !!username, linked, loginUrl: loginApi ? SITE_LOGIN : null };

  useEffect(() => {
    document.title = `${active.tabLabel} · QUORMA`;
  }, [active]);

  // a domain that needs part of the server (l'Arbitro: the rules pack) opens when /health says it is there
  const rules = health && health !== "down" ? health.rules : undefined;
  const available = (d: DomainConfig) => d.enabled && (!d.requires || rules?.status === "ok");
  const unavailableText = (d: DomainConfig) =>
    !d.enabled ? "In arrivo." : health === null ? "Mi collego al servizio…" : "Non disponibile: il servizio non ha caricato le regole.";
  const rulesNote = rules?.status === "ok" && rules.stamp ? `Risponde dal ${rules.stamp}.` : undefined;

  const preset = presetById(settings.preset);
  const modelLabel =
    preset.adapter === "none" ? preset.label : `${preset.label} · ${settings.model || "nessun modello"}`;

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden>
            ◈
          </span>
          QUORMA
        </div>
        <nav className="tabs" aria-label="Assistenti">
          {DOMAIN_LIST.map((d) => (
            <a
              key={d.id}
              href={at(d.path)}
              className={`tab${d.id === active.id ? " tab-active" : ""}`}
              aria-current={d.id === active.id ? "page" : undefined}
              onClick={(e) => {
                e.preventDefault();
                navigate(d.path);
              }}
            >
              {d.tabLabel}
              {!d.enabled && <span className="soon">in arrivo</span>}
            </a>
          ))}
        </nav>
        <div className="topbar-right">
          <button type="button" className="chip" onClick={() => setSettingsOpen(true)} title="Impostazioni del modello">
            <span className="gear" aria-hidden>
              ⚙
            </span>
            <span className="chip-label">{modelLabel}</span>
          </button>
          {username ? (
            <span className="chip" title="Le tue partite e le tue carte, lette con il tuo accesso a QUORMA">
              {username}
            </span>
          ) : loginApi ? (
            <a className="btn btn-small" href={SITE_LOGIN} title="Accedi a QUORMA per parlare delle tue partite">
              Accedi
            </a>
          ) : (
            <button type="button" className="btn btn-small" disabled title="L'accesso funziona sul sito di QUORMA">
              Accedi
            </button>
          )}
        </div>
      </header>

      {health === "down" && (
        <div className="banner" role="alert">
          Il servizio degli assistenti non risponde in questo momento. Riprova tra poco.
        </div>
      )}

      <PlayerContext.Provider value={player}>
      <HandOffContext.Provider value={handOff}>
      <main className="main">
        {path === RULESET_PATH ? (
          <section className="pane">
            <RulesetView />
          </section>
        ) : (
          DOMAIN_LIST.map((d) => (
            <section key={d.id} className="pane" hidden={d.id !== active.id}>
              {available(d) ? (
                <DomainChat
                  domain={d}
                  getSettings={getSettings}
                  getLinked={getLinked}
                  prefill={prefill?.to === d.id ? prefill.question : null}
                  onPrefilled={clearPrefill}
                  note={d.requires === "rules" ? rulesNote : undefined}
                />
              ) : (
                <ComingSoon domain={d} text={unavailableText(d)} />
              )}
            </section>
          ))
        )}
      </main>
      </HandOffContext.Provider>
      </PlayerContext.Provider>

      <footer className="foot">
        {active.requires === "rules" ? (
          <>
            Versione beta: il bilanciamento può ancora cambiare i valori.
            {rules?.status === "ok" && (
              <span className="foot-meta">
                {" "}
                · {rules.stamp}
              </span>
            )}
          </>
        ) : (
          <>
            Progetto in lavorazione: la lore non è ancora approvata.
            {health && health !== "down" && (
              <span className="foot-meta">
                {" "}
                · {health.documents} atti · ricerca {health.search === "hybrid" ? "ibrida" : "per parole"}
              </span>
            )}
          </>
        )}
      </footer>

      <SettingsDialog
        open={settingsOpen}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onSave={(s) => {
          saveSettings(s);
          setSettings(s);
          setSettingsOpen(false);
        }}
      />
    </div>
  );
}
