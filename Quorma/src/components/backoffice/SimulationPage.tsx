import { useState } from 'react'
import balanceData from '../../../../QUORMA-backend-engine/data/balance.json'
import { factionName } from '../../data/backoffice'
import { useAction, type PageProps } from '../../hooks/useBackoffice'
import { FACTIONS, downloadJson, factionOf, simulate, type BackendFaction, type Catalogue, type EngineCard, type SimulationLog } from '../../lib/admin'
import { CREATURE_LIMITS, DECK_SIZE, toFaction } from '../../lib/cards'
import { locale, tx } from '../../lib/i18n'
import { Btn, ErrorBox, Field, Head, Numbers, Panel, Select } from './parts'

// Un mazzo di esempio con le carte pubblicate, sulla regola dei mazzi iniziali: le creature più basse (l'Asso per ultimo),
// una per seme e rango, poi magie ed equipaggiamenti alternati.
function exampleDeck(cat: Catalogue, faction: BackendFaction): EngineCard[] {
  const pool = cat.exported.cards.filter((c) => factionOf(c) === faction)
  const order = (c: EngineCard) => (c.rank === 1 ? 14 : (c.rank ?? 0))
  const slots = new Set<string>()
  const creatures = pool
    .filter((c) => c.kind === 'CREATURE')
    .sort((a, b) => order(a) - order(b) || a.id.localeCompare(b.id))
    .filter((c) => {
      const slot = `${c.suit}/${c.rank}`
      return slots.has(slot) ? false : slots.add(slot)
    })
    .slice(0, CREATURE_LIMITS[toFaction(faction)].min)
  const spells = pool.filter((c) => c.kind === 'SPELL')
  const equipment = pool.filter((c) => c.kind === 'EQUIPMENT')
  const support = Array.from({ length: Math.max(spells.length, equipment.length) }, (_, i) => [spells[i], equipment[i]]).flat().filter((c) => c !== undefined)
  return [...creatures, ...support].slice(0, DECK_SIZE).map((c) => {
    const card = { ...c }
    delete card.sets // il motore rifiuta le chiavi che non conosce
    return card
  })
}

const makeInput = (cat: Catalogue, a: BackendFaction, b: BackendFaction, seed: number) =>
  JSON.stringify(
    {
      schema_version: 1,
      seed,
      ruleset_version: balanceData.ruleset_version,
      players: { A: { faction: a, deck: exampleDeck(cat, a) }, B: { faction: b, deck: exampleDeck(cat, b) } },
    },
    null,
    2,
  )

/** Una partita di prova nel motore: niente viene salvato. */
export default function SimulationPage({ cat }: PageProps) {
  const [a, setA] = useState<BackendFaction>(FACTIONS[0])
  const [b, setB] = useState<BackendFaction>(FACTIONS[1])
  const [seed, setSeed] = useState('1')
  const [input, setInput] = useState(() => makeInput(cat, FACTIONS[0], FACTIONS[1], 1))
  const [log, setLog] = useState<SimulationLog | null>(null)
  const { busy, error, run } = useAction()

  const seedOk = /^-?\d+$/.test(seed.trim()) && Number.isSafeInteger(Number(seed))
  let parsed: unknown = null
  try {
    parsed = JSON.parse(input)
  } catch {
    // il campo mostra l'errore
  }
  const edit = (text: string) => {
    setInput(text)
    setLog(null)
  }
  const play = () =>
    run(async () => {
      setLog(null)
      setLog(await simulate(parsed))
    })

  const options = FACTIONS.map((f) => ({ value: f, label: factionName(f) }))
  return (
    <>
      <Head title={tx('Simulazione')} lead={tx('Gioca una partita di prova nel motore. A parità di mazzi e seed il risultato non cambia.')} />
      <Panel title={tx('Mazzi di esempio')}>
        <div className="bo-griglia">
          <Select label={tx('Giocatore A')} value={a} onChange={(v) => setA(v as BackendFaction)} options={options} />
          <Select label={tx('Giocatore B')} value={b} onChange={(v) => setB(v as BackendFaction)} options={options} />
          <Field label="Seed" error={seedOk ? undefined : tx('Un numero intero.')}>
            {(x) => <input {...x} className="bo-input" inputMode="numeric" value={seed} onChange={(e) => setSeed(e.target.value)} />}
          </Field>
        </div>
        <div className="bo-azioni"><Btn disabled={!seedOk || busy} onClick={() => edit(makeInput(cat, a, b, Number(seed)))}>{tx('Prepara i dati')}</Btn></div>
      </Panel>
      <Panel title={tx('Dati della partita')}>
        <div className="bo-modulo">
          <Field label={tx('Formato del motore (match-input)')} error={parsed === null ? tx('Non è un JSON valido.') : undefined}>
            {(x) => <textarea {...x} className="bo-input bo-codice" rows={14} spellCheck={false} value={input} onChange={(e) => edit(e.target.value)} />}
          </Field>
          <ErrorBox error={error} />
          <div className="bo-azioni"><Btn main disabled={busy || parsed === null} onClick={() => void play()}>{busy ? tx('Attendi…') : tx('Gioca la partita')}</Btn></div>
        </div>
      </Panel>
      {log && (
        <Panel title={tx('Risultato')}>
          <div role="status" className="bo-rapporto">
            <p className="bo-esito">{log.result.outcome === 'DRAW' ? tx('Pareggio') : tx('Vince il giocatore {0}', log.result.outcome[0])}</p>
            <Numbers
              items={[
                [tx('Turni'), log.result.turns_played],
                [tx('Motivo'), log.result.reason],
                ...(['A', 'B'] as const).flatMap((side): [string, string][] => {
                  const t = log.totals?.players[side]
                  return [
                    [tx('Vita finale di {0}', side), log.result.life[side].toLocaleString(locale())],
                    ...(t ? ([[tx('Danni di {0}', side), t.damage_dealt.toLocaleString(locale())]] as [string, string][]) : []),
                  ]
                }),
              ]}
            />
          </div>
          <div className="bo-azioni"><Btn onClick={() => downloadJson('quorma-partita.json', log)}>{tx('Scarica il log completo')}</Btn></div>
        </Panel>
      )}
    </>
  )
}
