import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import { handName } from '../../data/profile'
import { label } from '../../lib/api'
import { DECK_SIZE } from '../../lib/cards'
import { locale, tx } from '../../lib/i18n'
import { useRules, type Glossary, type Rule, type RuleSection } from '../../lib/rules'
import ArbitroMascot from '../assistant/ArbitroMascot'
import CurrencyBar from '../layout/CurrencyBar'
import PageTitle from '../layout/PageTitle'
import { RuleText, inline } from './RuleBlocks'
import '../../styles/landing/quorma-ds.css'
import '../../styles/rules.css'

// Una riga del riferimento rapido: numero (facoltativo), voce, valore. Senza numero la voce parte dal bordo.
function Row({ n, label, value }: { n?: number; label: string; value: string }) {
  return (
    <div className={n === undefined ? 'r-mano r-mano--libera' : 'r-mano'}>
      {n !== undefined && <span className="r-mano__n">{n}</span>}
      <span>{label}</span>
      <span className="r-mano__v">{value}</span>
    </div>
  )
}

// Numeri fissi del tavolo che il glossario non manda (regolamento 4.1, 5 e 6).
const LANES = 5
const MAX_TURNS = 50

const number = (n: number) => n.toLocaleString(locale())
const factor = (permille: number) => `×${number(permille / 1000)}`

// Il nome di una mano come lo dice il resto del sito (Profilo, partita): «Pokerissimo», non «Five of a kind».
const handLabel = (h: Glossary['handTypes'][number]) => {
  const name = handName(h.code) // un codice che il sito non conosce torna com'è: allora vale l'etichetta del backend
  return name === h.code ? (label(h.labelKey) ?? h.code) : tx(name)
}

// Colonna di destra: mani, vantaggio e numeri della partita, tutti da GET /glossary.
function QuickReference({ glossary }: { glossary: Glossary }) {
  // dalla più forte alla più debole; "nessuna mano" non è una mano
  const hands = glossary.handTypes.filter((h) => h.code !== 'NONE').reverse()
  const { strong, weak } = glossary.subfactionAdvantage
  return (
    <aside className="r-rapido" aria-label={tx('Riferimento rapido')}>
      <div className="r-gruppo">
        <span className="r-etichetta">{tx('Mani di poker')}</span>
        {hands.map((h, i) => (
          <Row key={h.code} n={i + 1} label={handLabel(h)} value={h.multiplier} />
        ))}
        <span className="r-nota-piccola">{tx('Moltiplicatore del danno da traboccamento')}</span>
      </div>
      <div className="r-gruppo">
        <span className="r-etichetta">{tx('Vantaggio')}</span>
        <Row label={tx('Forte contro il difensore')} value={factor(strong)} />
        <Row label={tx('Debole contro il difensore')} value={factor(weak)} />
      </div>
      <div className="r-gruppo">
        <span className="r-etichetta">{tx('Partita')}</span>
        <Row label={tx('Punti vita iniziali')} value={number(glossary.startingLife)} />
        <Row label={tx('Corsie per giocatore')} value={String(LANES)} />
        <Row label={tx('Turni massimi')} value={String(MAX_TURNS)} />
        <Row label={tx('Carte nel mazzo')} value={String(DECK_SIZE)} />
      </div>
    </aside>
  )
}

// Una regola: il numero è un link all'ancora (#r-7.3.1), poi il testo e gli esempi.
function RuleItem({ rule }: { rule: Rule }) {
  return (
    <div id={rule.anchor} className="r-regola">
      <a className="r-num" href={`#${rule.anchor}`} aria-label={tx('Regola {0}', rule.number)}>{rule.number}</a>
      <div className="r-regola__testo">
        <RuleText text={rule.text} />
        {rule.examples.map((e, i) => (
          <p key={i} className="r-esempio">
            <b>{tx('Esempio')}</b> {inline(e)}
          </p>
        ))}
        {rule.provisional && <p className="r-provvisoria">{tx('Numero provvisorio: verrà fissato con il playtesting.')}</p>}
      </div>
    </div>
  )
}

type Chapter = { section: RuleSection; children: RuleSection[] }

/** Le sezioni principali (0-13), ciascuna con le sue sottosezioni (4.1, 4.2…). */
function chapters(sections: RuleSection[]): Chapter[] {
  return sections.filter((s) => !s.parent).map((section) => ({ section, children: sections.filter((s) => s.parent === section.number) }))
}

/** Il capitolo che contiene un'ancora (#s-7, #s-7.3, #r-7.3.1), oppure -1. */
function chapterOf(list: Chapter[], anchor: string) {
  const inSection = (s: RuleSection) => s.anchor === anchor || s.rules.some((r) => r.anchor === anchor)
  return list.findIndex((c) => inSection(c.section) || c.children.some(inSection))
}

// Sotto i 1024px l'indice è una striscia orizzontale: porta al centro la voce aperta, senza far scorrere la pagina.
// Sopra, l'indice non scorre di lato e non succede niente.
function centerChip(i: number) {
  const strip = document.querySelector<HTMLElement>('.r-indice')
  const chip = strip?.querySelectorAll<HTMLElement>('.r-voce')[i]
  if (!strip || !chip || strip.scrollWidth <= strip.clientWidth) return
  strip.scrollTo({ left: chip.offsetLeft - (strip.clientWidth - chip.offsetWidth) / 2 })
}

const hashAnchor = () => decodeURIComponent(window.location.hash.replace(/^#/, ''))

// La chat con l'Arbitro (il bot del servizio degli assistenti) si scarica solo quando il giocatore la apre.
// Il codice si chiede già quando il puntatore va sul sigillo o ci arriva il focus (prepareChat); import() ripetuto
// non riscarica niente.
const loadChat = () => import('../assistant/ArbitroChat')
const ArbitroChat = lazy(loadChat)

/** Porta una regola al centro dello schermo e la illumina per un momento (i «§» dell'Arbitro). */
function flashRule(anchor: string) {
  const el = document.getElementById(anchor)
  if (!el) return
  const reduced = document.documentElement.dataset.motion === 'reduced' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  el.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' })
  el.classList.remove('r-evidenzia')
  void el.offsetWidth // riavvia l'animazione se la stessa regola viene aperta di nuovo
  el.classList.add('r-evidenzia')
  window.setTimeout(() => el.classList.remove('r-evidenzia'), 2400)
}

/**
 * Pagina Regole: indice a sinistra, un capitolo alla volta al centro, riferimento rapido a destra
 * (da 1024 a 1279px il riferimento rapido va in una fascia sotto il testo, che così resta leggibile).
 * Testo da GET /ruleset; un link con #r-<numero> (es. i «§» dell'Arbitro) apre il capitolo giusto e porta alla regola.
 */
export default function RulesPage() {
  const rules = useRules()
  const [index, setIndex] = useState(0) // capitolo aperto
  const [target, setTarget] = useState(hashAnchor) // ancora da raggiungere appena il capitolo è sullo schermo
  const textRef = useRef<HTMLDivElement>(null)
  const [chatOpen, setChatOpen] = useState(false)
  const [chatLoaded, setChatLoaded] = useState(false) // dopo la prima apertura la chat resta montata: la conversazione non si perde
  const [flash, setFlash] = useState<{ anchor: string; at: number } | null>(null)
  const list = rules.state === 'ready' ? chapters(rules.ruleset.sections) : []

  // Un'ancora nell'indirizzo (all'apertura o cambiata dopo): apre il suo capitolo.
  useEffect(() => {
    const onHash = () => setTarget(hashAnchor())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const targetChapter = target ? chapterOf(list, target) : -1
  useEffect(() => {
    if (targetChapter < 0) return
    setIndex(targetChapter)
    requestAnimationFrame(() => {
      document.getElementById(target)?.scrollIntoView({ block: 'start' })
      centerChip(targetChapter) // un link #r-7.3.1 dall'Arbitro: nella striscia si vede il capitolo 7
    })
  }, [targetChapter, target])

  // Un «§7.3.1» cliccato in una risposta dell'Arbitro: la stessa strada di un link #r-7.3.1 (apre il capitolo),
  // senza perdere lo stato del router; poi la regola si illumina.
  const openRule = (anchor: string) => {
    history.replaceState(history.state, '', window.location.pathname + window.location.search + `#${anchor}`)
    setTarget(anchor)
    setFlash({ anchor, at: Date.now() })
  }
  useEffect(() => {
    if (!flash) return
    const id = requestAnimationFrame(() => requestAnimationFrame(() => flashRule(flash.anchor))) // dopo il disegno del capitolo
    return () => cancelAnimationFrame(id)
  }, [flash, index])

  // La prima volta la chat si monta chiusa e il pannello parte due fotogrammi dopo: così il costo del montaggio
  // non cade dentro lo scorrimento. Le volte dopo è già montata e si apre subito.
  const openChat = () => {
    if (chatLoaded) return setChatOpen(true)
    void loadChat().then(() => {
      setChatLoaded(true)
      requestAnimationFrame(() => requestAnimationFrame(() => setChatOpen(true)))
    })
  }
  // Puntatore o focus sul sigillo: si scarica la chat e la si monta già, chiusa. Così il clic cambia solo «open» e il
  // pannello entra al primo fotogramma; montarla al clic passerebbe da Suspense, che React mostra con ~300 ms di ritardo.
  const prepareChat = () => {
    if (!chatLoaded) void loadChat().then(() => setChatLoaded(true))
  }

  // «Spiega questa partita» (dettaglio di una partita nel profilo) arriva con ?partita=<seriesId>&gioco=<n>: la chat si apre
  // sull'Arbitro con quella partita collegata.
  const { search } = useLocation()
  const matchQuery = new URLSearchParams(search).has('partita') ? search : ''
  useEffect(() => {
    if (matchQuery) openChat()
    // solo quando cambia la partita: openChat cambia a ogni disegno
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchQuery])

  const open = (i: number) => {
    setIndex(i)
    setTarget('')
    // Nell'indirizzo va il capitolo aperto (#s-7), così ricaricando si torna lì; l'ancora di una regola se ne va,
    // e un rimando alla stessa regola, seguito di nuovo, cambia l'indirizzo e funziona.
    // history.state resta quello del router: senza, Indietro e Avanti non saprebbero più dove sono.
    const anchor = list[i]?.section.anchor
    history.replaceState(history.state, '', window.location.pathname + window.location.search + (anchor ? `#${anchor}` : ''))
    const text = textRef.current
    if (!text) return
    // Sotto i 1024px scorre tutta la pagina: si torna all'inizio del testo
    // e la voce scelta resta visibile nella striscia dell'indice.
    if (window.matchMedia('(max-width: 1023px)').matches) {
      text.scrollIntoView({ block: 'start' })
      centerChip(i)
    } else {
      text.scrollTo({ top: 0 }) // il nuovo capitolo parte dall'alto
    }
  }

  const version = rules.state === 'ready' ? rules.ruleset.version.toUpperCase() : ''
  const chapter = list[Math.min(index, list.length - 1)]
  const prev = list[index - 1]
  const next = list[index + 1]

  return (
    <main className={`page rules-page${chatOpen ? ' rules-page--chat' : ''}`}>
      <CurrencyBar />
      <header className="rules-header">
        <PageTitle title={tx('REGOLE')} subtitle={version ? tx('REGOLAMENTO BASE · V{0}', version) : tx('REGOLAMENTO BASE')} />
        {rules.state === 'ready' && rules.ruleset.note && <p className="rules-alpha">{inline(rules.ruleset.note)}</p>}
      </header>

      {rules.state === 'loading' && <p className="r-stato" role="status">{tx('Carico il regolamento…')}</p>}
      {rules.state === 'error' && (
        <div className="r-stato" role="alert">
          <p>{rules.message || tx('Non riesco a caricare il regolamento.')}</p>
          <button type="button" className="q-btn q-btn--acciaio" onClick={rules.reload}>
            <span className="q-btn__in">{tx('Riprova')}</span>
          </button>
        </div>
      )}

      {rules.state === 'ready' && chapter && (
        <div className="rules-body">
          <nav className="r-indice" aria-label={tx('Indice del regolamento')}>
            <span className="r-etichetta">{tx('Indice')}</span>
            {list.map((c, i) => (
              <button
                key={c.section.anchor}
                type="button"
                className="r-voce"
                aria-current={i === index ? 'true' : undefined}
                onClick={() => open(i)}
              >
                <span className="r-voce-num">{c.section.number}</span>
                {c.section.title}
              </button>
            ))}
          </nav>

          <article className="q-tela rules-tela">
            <div ref={textRef} className="q-tela__in r-testo">
              <section id={chapter.section.anchor} aria-labelledby={`t-${chapter.section.anchor}`}>
                <div className="r-titolo">
                  <span className="q-marker__num">
                    <span>{chapter.section.number}</span>
                  </span>
                  <h2 id={`t-${chapter.section.anchor}`}>{chapter.section.title}</h2>
                </div>
                {chapter.section.summary && (
                  <p className="r-breve">
                    <b>{tx('In breve')}</b> {inline(chapter.section.summary)}
                  </p>
                )}
                {chapter.section.rules.map((r) => <RuleItem key={r.anchor} rule={r} />)}
                {chapter.children.map((sub) => (
                  <section key={sub.anchor} id={sub.anchor} aria-labelledby={`t-${sub.anchor}`}>
                    <h3 id={`t-${sub.anchor}`} className="r-h3">
                      <span className="r-h3__num">{sub.number}</span>
                      {sub.title}
                    </h3>
                    {sub.rules.map((r) => <RuleItem key={r.anchor} rule={r} />)}
                  </section>
                ))}
              </section>

              <div className="r-sfoglia">
                {/* al primo e all'ultimo capitolo c'è un pulsante solo: uno spento non direbbe niente */}
                {prev && (
                  <button type="button" className="q-btn q-btn--acciaio" onClick={() => open(index - 1)}>
                    <span className="q-btn__in"><span className="r-sfoglia__t">← {prev.section.title}</span></span>
                  </button>
                )}
                {next && (
                  <button type="button" className="q-btn q-btn--acciaio r-sfoglia__avanti" onClick={() => open(index + 1)}>
                    <span className="q-btn__in"><span className="r-sfoglia__t">{next.section.title} →</span></span>
                  </button>
                )}
              </div>
            </div>
          </article>

          <QuickReference glossary={rules.glossary} />
        </div>
      )}

      {rules.state === 'ready' && <ArbitroMascot open={chatOpen} onOpen={openChat} onIntent={prepareChat} />}
      <Suspense fallback={null}>
        {chatLoaded && <ArbitroChat open={chatOpen} onClose={() => setChatOpen(false)} onRule={openRule} matchQuery={matchQuery} />}
      </Suspense>
    </main>
  )
}
