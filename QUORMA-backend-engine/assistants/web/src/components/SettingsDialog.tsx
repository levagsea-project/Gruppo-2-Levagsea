import { useEffect, useRef, useState } from "react";
import { type CheckResult, explain, listModels, testConnection } from "../models";
import { ACCESS_LABEL, PRESETS, presetById } from "../providers";
import { applyPreset, clampWindow, clearKey, type Settings, WINDOW_MAX, WINDOW_MIN } from "../settings";

type Props = {
  open: boolean;
  settings: Settings;
  onSave: (s: Settings) => void;
  onClose: () => void;
};

export function SettingsDialog({ open, settings, onSave, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(settings);
  const [loaded, setLoaded] = useState<{ preset: string; names: string[] } | null>(null);
  const [busy, setBusy] = useState<"" | "models" | "test">("");
  const [status, setStatus] = useState<CheckResult | { ok: boolean; message: string } | null>(null);
  const pending = useRef<AbortController | null>(null);

  // a new provider or address makes the last test and model list stale
  useEffect(() => {
    pending.current?.abort();
    setStatus(null);
    setBusy("");
  }, [draft.preset, draft.baseURL]);

  async function run(kind: "models" | "test") {
    pending.current?.abort();
    const ctl = new AbortController();
    pending.current = ctl;
    setBusy(kind);
    setStatus(null);
    try {
      if (kind === "models") {
        const names = await listModels(draft, ctl.signal);
        setLoaded({ preset: draft.preset, names });
        setStatus({ ok: names.length > 0, message: names.length ? `${names.length} modelli trovati.` : "Nessun modello trovato." });
      } else {
        setStatus(await testConnection(draft, ctl.signal));
      }
    } catch (e) {
      if (!ctl.signal.aborted) setStatus({ ok: false, ...explain(e, draft) });
    } finally {
      if (pending.current === ctl) setBusy("");
    }
  }

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open) {
      setDraft(settings);
      if (!d.open) d.showModal();
    } else {
      pending.current?.abort();
      if (d.open) d.close();
    }
  }, [open, settings]);

  const preset = presetById(draft.preset);
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setDraft((s) => ({ ...s, [k]: v }));
  const hasModel = preset.adapter !== "none";
  const suggestions = loaded?.preset === draft.preset && loaded.names.length ? loaded.names : preset.models;

  return (
    <dialog ref={ref} className="settings" onClose={onClose} aria-labelledby="settings-title">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSave({ ...draft, window: clampWindow(draft.window) });
        }}
      >
        <header className="settings-head">
          <h2 id="settings-title">Impostazioni del modello</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Chiudi">
            ×
          </button>
        </header>

        <label className="field">
          <span>Provider</span>
          <select value={draft.preset} onChange={(e) => setDraft(applyPreset(draft, e.target.value))}>
            {PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
                {p.access === "broken" ? " (non funziona dal browser)" : ""}
              </option>
            ))}
          </select>
          <small className={`access access-${preset.access}`}>{ACCESS_LABEL[preset.access]}</small>
          {preset.note && <small>{preset.note}</small>}
          {preset.id === "ollama" && <code className="hint">OLLAMA_ORIGINS={window.location.origin}</code>}
        </label>

        {hasModel && (
          <>
            <label className="field">
              <span>Indirizzo</span>
              <input
                type="url"
                value={draft.baseURL}
                placeholder="predefinito del provider"
                onChange={(e) => set("baseURL", e.target.value.trim())}
              />
            </label>

            <label className="field">
              <span>Modello</span>
              <input
                list="model-suggestions"
                value={draft.model}
                placeholder="nome del modello"
                onChange={(e) => set("model", e.target.value.trim())}
              />
              <datalist id="model-suggestions">
                {suggestions.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            </label>

            {(preset.needsKey || preset.id === "custom") && (
              <div className="field">
                <label htmlFor="api-key">Chiave</label>
                <input
                  id="api-key"
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  value={draft.apiKey}
                  placeholder={preset.keyHint}
                  onChange={(e) => set("apiKey", e.target.value.trim())}
                />
                <div className="row">
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={draft.rememberKey}
                      onChange={(e) => set("rememberKey", e.target.checked)}
                    />
                    Ricorda la chiave su questo dispositivo
                  </label>
                  <button
                    type="button"
                    className="btn btn-small"
                    onClick={() => {
                      clearKey();
                      set("apiKey", "");
                    }}
                  >
                    Cancella chiave
                  </button>
                </div>
              </div>
            )}

            <div className="row row-start">
              <button type="button" className="btn btn-small" disabled={busy !== ""} onClick={() => run("test")}>
                {busy === "test" ? "Prova in corso…" : "Prova connessione"}
              </button>
              <button type="button" className="btn btn-small" disabled={busy !== ""} onClick={() => run("models")}>
                {busy === "models" ? "Carico…" : "Carica modelli"}
              </button>
            </div>
            {status && (
              <p className={`status ${status.ok ? "status-ok" : "status-bad"}`} role="status">
                {status.message}
              </p>
            )}

            <div className="row">
              <label className="field field-narrow">
                <span>Scambi ricordati</span>
                <input
                  type="number"
                  min={WINDOW_MIN}
                  max={WINDOW_MAX}
                  value={draft.window}
                  onChange={(e) => set("window", Number(e.target.value))}
                />
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={draft.useTools}
                  onChange={(e) => set("useTools", e.target.checked)}
                />
                Usa gli strumenti
              </label>
            </div>
            {!draft.useTools && (
              <small className="note">
                Per i modelli che non sanno usare gli strumenti: la pagina cerca negli atti e li passa al modello nel testo.
              </small>
            )}
          </>
        )}

        <p className="privacy">
          La chiave resta in questo browser e va solo al provider scelto. Gli atti trovati dall'archivio vengono
          inviati al tuo provider insieme alla domanda: con un modello locale non lasciano il tuo computer.
        </p>

        <footer className="settings-foot">
          <button type="button" className="btn" onClick={onClose}>
            Annulla
          </button>
          <button type="submit" className="btn btn-primary">
            Salva
          </button>
        </footer>
      </form>
    </dialog>
  );
}
