import {
  ActionBarPrimitive,
  AssistantRuntimeProvider,
  ComposerPrimitive,
  MessagePrimitive,
  ThreadPrimitive,
  useAuiState,
  useLocalRuntime,
} from '@assistant-ui/react'
import { MarkdownTextPrimitive } from '@assistant-ui/react-markdown'
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import remarkGfm from 'remark-gfm'
import { useIsPhone } from '../../hooks/useIsPhone'
import { tx } from '../../lib/i18n'
import ArbitroSettings from './ArbitroSettings'
import {
  ARBITRO,
  fetchAssistantHealth,
  isConfigured,
  loadSettings,
  makeAdapter,
  markConfigured,
  presetById,
  refOfTitle,
  remarkRuleLinks,
  ruleAnchor,
  saveSettings,
  type Health,
  type Settings,
  type TurnMeta,
} from './bot'
import '../../styles/arbitro.css'

// La chat con l'Arbitro nella pagina Regole: solo l'interfaccia. Il bot (ricerca, modello, controllo dei numeri,
// errori) è quello del servizio degli assistenti, collegato con makeAdapter come nella sua pagina (./bot).
// Desktop: pannello a destra accanto al testo delle regole. Telefono: schermo intero.
// Caricata solo quando il giocatore la apre (lazy in RulesPage), perché il bot porta con sé l'AI SDK.

type Props = {
  open: boolean
  onClose: () => void
  /** Un «§7.8» cliccato: l'ancora della regola nella pagina («r-7.8»). */
  onRule: (anchor: string) => void
}

// Il bot legge le impostazioni a ogni domanda, dal browser dove le salva (loadSettings, il suo): una modifica salvata
// vale dalla domanda dopo.
const adapter = makeAdapter(ARBITRO, loadSettings)

const RuleContext = createContext<(anchor: string) => void>(() => {})

// ---------- Messaggi ----------

// I link del testo: un «§» diventa una targhetta che apre la regola nella pagina; gli altri link escono dal sito.
function AnswerLink({ href, children }: { href?: string; children?: ReactNode }) {
  const onRule = useContext(RuleContext)
  const anchor = ruleAnchor(href)
  if (anchor) {
    return (
      <button type="button" className="arb-ref" onClick={() => onRule(anchor)} title={tx('Apri la regola')}>
        {children}
      </button>
    )
  }
  return (
    <a href={href} target="_blank" rel="noopener noreferrer nofollow">
      {children}
    </a>
  )
}

// Markdown senza HTML (il modello non può inserire markup nella pagina); «§7.8» → link alla regola (remarkRuleLinks).
function MarkdownText() {
  return <MarkdownTextPrimitive remarkPlugins={[remarkGfm, remarkRuleLinks]} components={{ a: AnswerLink }} className="arb-md" />
}

function UserMessage() {
  return (
    <MessagePrimitive.Root className="arb-msg arb-msg--tu">
      <span className="sr-only">{tx('Tu:')} </span>
      <div className="arb-msg--tu__testo">
        <MessagePrimitive.Parts />
      </div>
    </MessagePrimitive.Root>
  )
}

/** Sotto ogni risposta: le regole trovate per questa domanda, chiuse (per chi vuole controllare). */
function Sources({ sources }: { sources: string[] }) {
  const onRule = useContext(RuleContext)
  if (!sources.length) return null
  return (
    <details className="arb-fonti">
      <summary>{tx('Fonti ({0})', sources.length)}</summary>
      <ul>
        {sources.map((t) => {
          const ref = refOfTitle(t)
          return (
            <li key={t}>
              {ref ? (
                <button type="button" className="arb-fonte" onClick={() => onRule(`r-${ref}`)}>
                  {t}
                </button>
              ) : (
                t
              )}
            </li>
          )
        })}
      </ul>
    </details>
  )
}

/** Il controllo dei numeri del bot: numeri che nessuna fonte contiene, o un calcolo svolto. */
function Unverified({ numbers, calculation }: { numbers: string[]; calculation: boolean }) {
  if (!numbers.length && !calculation) return null
  return (
    <p className="arb-verifica" role="note">
      {calculation && tx('Contiene un calcolo: il risultato esatto lo calcola il gioco, controllalo prima di fidarti.')}{' '}
      {numbers.length > 0 &&
        tx('Numeri da verificare: {0}. Non compaiono nelle fonti di questa risposta: controllali nel regolamento, o rigenera la risposta.', numbers.join(', '))}
    </p>
  )
}

function AssistantMessage() {
  const meta = useAuiState((s) => s.message.metadata?.custom as Partial<TurnMeta> | undefined)
  const running = useAuiState((s) => s.message.status?.type === 'running')
  const empty = useAuiState((s) => !s.message.content.some((p) => p.type === 'text' && p.text.length > 0))
  const error = !!meta?.error
  return (
    <MessagePrimitive.Root className={`arb-msg arb-msg--arbitro${error ? ' arb-msg--errore' : ''}`}>
      <span className="arb-msg__chi">{error ? tx('Errore') : tx('Arbitro')}</span>
      {running && empty ? (
        <div className="arb-attesa" role="status">
          <span className="arb-rombi" aria-hidden="true"><i /><i /><i /></span>
          <span className="arb-attesa__testo">{meta?.sources ? tx('Leggo le regole…') : tx('Consulto il regolamento…')}</span>
        </div>
      ) : (
        <div className="arb-msg__testo">
          <MessagePrimitive.Parts components={{ Text: MarkdownText }} />
        </div>
      )}
      {!running && <Unverified numbers={meta?.unverified ?? []} calculation={!!meta?.calculation} />}
      {!running && <Sources sources={meta?.sources ?? []} />}
      <ActionBarPrimitive.Root className="arb-azioni" hideWhenRunning autohide="not-last">
        <ActionBarPrimitive.Copy className="arb-link">{tx('Copia')}</ActionBarPrimitive.Copy>
        <ActionBarPrimitive.Reload className="arb-link">{tx('Rigenera')}</ActionBarPrimitive.Reload>
      </ActionBarPrimitive.Root>
    </MessagePrimitive.Root>
  )
}

function Welcome({ note }: { note?: string }) {
  return (
    <div className="arb-vuoto">
      <p className="arb-vuoto__lead">{ARBITRO.emptyText}</p>
      <p className="arb-vuoto__nota">
        {tx('Tocca un')} <span className="arb-ref arb-ref--finto">§</span> {tx('in una risposta per aprire la regola nel regolamento.')}
        {note && <span className="arb-vuoto__versione"> {note}</span>}
      </p>
      <div className="arb-suggerimenti">
        {ARBITRO.suggestions.map((s) => (
          <ThreadPrimitive.Suggestion key={s} prompt={s} send className="arb-suggerimento">
            {s}
          </ThreadPrimitive.Suggestion>
        ))}
      </div>
    </div>
  )
}

// ---------- Pannello ----------

type Status = { kind: 'loading' } | { kind: 'down' } | { kind: 'noRules' } | { kind: 'ok'; stamp?: string }

function statusOf(h: Health | null | 'down'): Status {
  if (h === null) return { kind: 'loading' }
  if (h === 'down') return { kind: 'down' }
  return h.rules?.status === 'ok' ? { kind: 'ok', stamp: h.rules.stamp } : { kind: 'noRules' }
}

export default function ArbitroChat({ open, onClose, onRule }: Props) {
  const isPhone = useIsPhone()
  const [settings, setSettings] = useState<Settings>(() => loadSettings())
  const runtime = useLocalRuntime(adapter)

  const localOnPhone = isPhone && presetById(settings.preset).local && presetById(settings.preset).adapter !== 'none'
  const [view, setView] = useState<'chat' | 'impostazioni'>(() => (isConfigured() ? 'chat' : 'impostazioni'))
  const [health, setHealth] = useState<Health | null | 'down'>(null)
  const panelRef = useRef<HTMLElement>(null)
  const status = statusOf(health)

  // stato del servizio all'apertura (di nuovo dopo «Riprova»)
  useEffect(() => {
    if (!open || health !== null) return
    const ctl = new AbortController()
    fetchAssistantHealth(ctl.signal).then(setHealth, () => !ctl.signal.aborted && setHealth('down'))
    return () => ctl.abort()
  }, [open, health])

  // all'apertura il focus va nel pannello (campo della domanda, se c'è); alla chiusura torna al pulsante
  useEffect(() => {
    if (!open) return
    const opener = document.activeElement as HTMLElement | null
    requestAnimationFrame(() => {
      const input = panelRef.current?.querySelector<HTMLElement>('.arb-scrivi__campo')
      ;(input ?? panelRef.current)?.focus({ preventScroll: true })
    })
    return () => opener?.focus?.({ preventScroll: true })
  }, [open])

  // su telefono il pannello copre la pagina: la pagina sotto non deve scorrere
  useEffect(() => {
    if (!open || !isPhone) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [open, isPhone])

  const followRule = (anchor: string) => {
    if (isPhone) onClose() // su telefono la regola si legge a schermo intero
    onRule(anchor)
  }

  const newConversation = () => {
    runtime.thread.cancelRun()
    runtime.thread.reset()
  }

  const preset = presetById(settings.preset)
  const modelLabel = preset.adapter === 'none' ? preset.label : `${preset.label} · ${settings.model || tx('nessun modello')}`
  const note = status.kind === 'ok' && status.stamp ? tx('Risponde dal {0}.', status.stamp) : undefined

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <RuleContext.Provider value={followRule}>
        {/* Sotto i 1280px il pannello copre il testo: un velo lo stacca dalla pagina, e toccarlo chiude la chat
            (con la tastiera si chiude con Esc o con la X). Dai 1280 la pagina gli fa spazio e il velo non c'è. */}
        <div className="arb-velo" hidden={!open} aria-hidden="true" onClick={onClose} />
        <aside
          ref={panelRef}
          className="arb"
          hidden={!open}
          aria-labelledby="arb-titolo"
          tabIndex={-1}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation()
              onClose()
            }
          }}
        >
          <div className="q-tela q-tela--doppia arb-tela">
            <div className="q-tela__in arb-in">
              <header className="arb-testa">
                <span className="q-marker__num arb-sigillo" aria-hidden="true">
                  <span>§</span>
                </span>
                <div className="arb-testa__nome">
                  <h2 id="arb-titolo">{ARBITRO.title}</h2>
                  <p>{view === 'impostazioni' ? tx('Modello e chiave') : tx('Domande sul regolamento')}</p>
                </div>
                <div className="arb-testa__azioni">
                  {view === 'chat' && (
                    <ThreadPrimitive.If empty={false}>
                      <button type="button" className="arb-icona" onClick={newConversation} aria-label={tx('Nuova conversazione')} title={tx('Nuova conversazione')}>
                        <IconNew />
                      </button>
                    </ThreadPrimitive.If>
                  )}
                  {view === 'chat' && (
                    <button type="button" className="arb-icona" onClick={() => setView('impostazioni')} aria-label={tx('Impostazioni del modello')} title={tx('Impostazioni del modello')}>
                      <IconGear />
                    </button>
                  )}
                  <button type="button" className="arb-icona" onClick={onClose} aria-label={tx('Chiudi la chat')} title={tx('Chiudi')}>
                    <IconClose />
                  </button>
                </div>
              </header>
              <span className="q-divisorio-giglio arb-divisorio" aria-hidden="true">
                <span className="q-orn q-orn--giglio" />
              </span>

              {view === 'impostazioni' ? (
                <ArbitroSettings
                  settings={settings}
                  isPhone={isPhone}
                  canCancel={isConfigured()}
                  onCancel={() => setView('chat')}
                  onSave={(s) => {
                    saveSettings(s)
                    setSettings(s)
                    markConfigured()
                    setView('chat')
                  }}
                />
              ) : status.kind !== 'ok' ? (
                <div className="arb-filo">
                  <div className="arb-vuoto">
                    {status.kind === 'loading' ? (
                      <p className="arb-attesa" role="status">
                        <span className="arb-rombi" aria-hidden="true"><i /><i /><i /></span>
                        <span className="arb-attesa__testo">{tx('Mi collego al servizio dell\'Arbitro…')}</span>
                      </p>
                    ) : (
                      <p className="arb-avviso" role="alert">
                        {status.kind === 'down'
                          ? tx('Il servizio dell\'Arbitro non risponde: gli assistenti sono avviati?')
                          : tx('L\'Arbitro non è disponibile: il servizio non ha caricato il regolamento.')}{' '}
                        <button type="button" className="arb-link" onClick={() => setHealth(null)}>{tx('Riprova')}</button>
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <ThreadPrimitive.Root className="arb-thread">
                  {localOnPhone && (
                    <p className="arb-avviso" role="note">
                      {tx('{0} gira sul tuo computer: dal telefono non è raggiungibile.', preset.label)}{' '}
                      <button type="button" className="arb-link" onClick={() => setView('impostazioni')}>{tx('Cambia provider')}</button>
                    </p>
                  )}
                  <ThreadPrimitive.Viewport className="arb-filo" aria-live="polite">
                    <ThreadPrimitive.Empty>
                      <Welcome note={note} />
                    </ThreadPrimitive.Empty>
                    <ThreadPrimitive.Messages components={{ UserMessage, AssistantMessage }} />
                  </ThreadPrimitive.Viewport>

                  <ComposerPrimitive.Root className="arb-scrivi">
                    <label htmlFor="arb-domanda" className="sr-only">{tx('La tua domanda all\'Arbitro')}</label>
                    <ComposerPrimitive.Input
                      id="arb-domanda"
                      className="arb-input arb-scrivi__campo"
                      placeholder={ARBITRO.placeholder}
                      rows={1}
                      maxLength={400}
                      submitMode={isPhone ? 'none' : 'enter'}
                    />
                    <ThreadPrimitive.If running={false}>
                      <ComposerPrimitive.Send className="arb-invia" aria-label={tx('Invia la domanda')}>
                        <IconSend />
                      </ComposerPrimitive.Send>
                    </ThreadPrimitive.If>
                    <ThreadPrimitive.If running>
                      <ComposerPrimitive.Cancel className="arb-invia arb-invia--stop" aria-label={tx('Interrompi la risposta')}>
                        <IconStop />
                      </ComposerPrimitive.Cancel>
                    </ThreadPrimitive.If>
                  </ComposerPrimitive.Root>
                  <p className="arb-piede">
                    {tx('Risponde')} <span className="arb-piede__modello">{modelLabel}</span>
                  </p>
                </ThreadPrimitive.Root>
              )}
            </div>
          </div>
        </aside>
      </RuleContext.Provider>
    </AssistantRuntimeProvider>
  )
}

const svg = { viewBox: '0 0 24 24', width: 18, height: 18, fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, 'aria-hidden': true } as const
const IconClose = () => (
  <svg {...svg}>
    <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
  </svg>
)
const IconGear = () => (
  <svg {...svg}>
    <circle cx="12" cy="12" r="3" />
    <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" strokeLinecap="round" />
  </svg>
)
const IconNew = () => (
  <svg {...svg}>
    <path d="M4 20h4L19 9l-4-4L4 16z" strokeLinejoin="round" />
    <path d="M13.5 6.5l4 4" />
  </svg>
)
const IconSend = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6 12h11M12.5 7l5 5-5 5" />
  </svg>
)
const IconStop = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
    <rect x="6" y="6" width="12" height="12" fill="currentColor" />
  </svg>
)
