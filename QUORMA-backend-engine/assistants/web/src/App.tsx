import { AssistantRuntimeProvider, useLocalRuntime } from "@assistant-ui/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { makeAdapter } from "./adapter";
import { fetchHealth, type Health } from "./api";
import { SettingsDialog } from "./components/SettingsDialog";
import { RulesetView } from "./components/RulesetView";
import { HandOffContext, Thread } from "./components/Thread";
import { DOMAIN_LIST, DOMAINS, type DomainConfig, type DomainId, domainForPath } from "./domains";
import type { HandOff } from "./loop";
import { presetById } from "./providers";
import { usePath } from "./router";
import { RULESET_PATH } from "./ruleLinks";
import { loadSettings, saveSettings, type Settings } from "./settings";

/** One runtime per tab, each with its own thread; kept mounted so switching tabs keeps the conversation. */
function DomainChat({
  domain,
  getSettings,
  prefill,
  onPrefilled,
  note,
}: {
  domain: DomainConfig;
  getSettings: () => Settings;
  prefill: string | null;
  onPrefilled: () => void;
  note?: string;
}) {
  const adapter = useMemo(() => makeAdapter(domain, getSettings), [domain, getSettings]);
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
              href={d.path}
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
          {/* the optional login, later: api.ts setAuthProvider */}
          <button type="button" className="btn btn-small" disabled title="Accesso con l'account QUORMA: in arrivo">
            Accedi
          </button>
        </div>
      </header>

      {health === "down" && (
        <div className="banner" role="alert">
          L'archivio non risponde: il servizio lorekeeper è avviato?
        </div>
      )}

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

      <footer className="foot">
        {active.requires === "rules" ? (
          <>
            Progetto in lavorazione: il regolamento è in sviluppo e i valori sono provvisori.
            {rules?.status === "ok" && (
              <span className="foot-meta">
                {" "}
                · {rules.stamp}
                {rules.open_mismatches ? ` · ${rules.open_mismatches} punti in revisione` : ""}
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
