import { useFriendsButton } from '../../lib/friendsButton'
import { locale, tx } from '../../lib/i18n'
import { initials, type Friend, type Player } from '../../lib/trades'

// ---------- Iniziali nell'ogiva d'argento ----------
/** Le iniziali del giocatore nell'ogiva d'argento, al posto dell'immagine. */
export function Initials({ player }: { player: Player }) {
  return (
    <span className="scambi-ini" aria-hidden="true">
      <span className="q-ogiva"><span className="q-ogiva__in">{initials(player)}</span></span>
    </span>
  )
}

type Props = {
  friends: Friend[]
  /** l'amico scelto: a destra ci sono i patti con lui */
  selected?: string
  onSelect: (username: string) => void
  /** patti aperti per amico: la riga lo dice senza doverla aprire */
  pacts?: Record<string, FriendPacts>
  /** non più amici ma con un patto ancora aperto: si possono aprire per rifiutarlo o ritirarlo */
  others?: Player[]
}

/** I patti aperti con un amico: da sigillare (tocca a te) e in attesa (tocca a lui). */
export type FriendPacts = { incoming: number; waiting: number }

/**
 * Colonna degli amici, il punto di partenza della pagina: si sceglie l'amico e a destra compaiono i patti con lui.
 * Ogni riga dice lo stato dei patti aperti (da sigillare, in attesa). Richieste, nuovi amici, togliere e bloccare
 * stanno in un posto solo, il pannello Amici (layout/FriendsDrawer.tsx): «Gestisci» lo apre.
 */
export default function FriendsPanel({ friends, selected, onSelect, pacts = {}, others = [] }: Props) {
  const { onOpen: openFriends } = useFriendsButton()
  const since = (iso: string) => tx('Amici dal {0}', new Date(iso).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' }))

  return (
    <section className="q-tela scambi-amici" aria-labelledby="scambi-amici-titolo">
      <div className="q-tela__in">
        <div className="scambi-amici__testa">
          <h2 id="scambi-amici-titolo" className="q-elenco__titolo">{tx('Amici · {0}', friends.length)}</h2>
          <button type="button" className="m-chip" aria-label={tx('Gestisci gli amici')} onClick={openFriends}>{tx('Gestisci')}</button>
        </div>

        {friends.length === 0 ? (
          <div className="scambi-amici__vuoto">
            <p className="scambi-vuoto">{tx('I patti si stringono solo tra amici. Cerca un giocatore per nome e chiedigli l’amicizia.')}</p>
            <button type="button" className="m-chip" onClick={openFriends}>{tx('Aggiungi un amico')}</button>
          </div>
        ) : (
          <ul className="scambi-elenco">
            {friends.map((f) => (
              <li key={f.username} className="scambi-amico amico" aria-current={selected === f.username || undefined}>
                <button type="button" className="amico__scegli" aria-current={selected === f.username || undefined} onClick={() => onSelect(f.username)}>
                  <Initials player={f} />
                  <span className="scambi-amico__nome">
                    <b>{f.displayName}</b>
                    <FriendState pacts={pacts[f.username]} fallback={since(f.since)} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {others.length > 0 && (
          <div className="scambi-gruppo">
            <span className="scambi-freccia">{tx('Non più amici')}</span>
            <ul className="scambi-elenco">
              {others.map((p) => (
                <li key={p.username} className="scambi-amico amico" aria-current={selected === p.username || undefined}>
                  <button type="button" className="amico__scegli" aria-current={selected === p.username || undefined} onClick={() => onSelect(p.username)}>
                    <Initials player={p} />
                    <span className="scambi-amico__nome"><b>{p.displayName}</b><FriendState pacts={pacts[p.username]} fallback={p.username} /></span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  )
}

/** Sotto il nome: lo stato dei patti aperti con quell'amico, o (se non ce ne sono) da quando siete amici. */
function FriendState({ pacts, fallback }: { pacts?: FriendPacts; fallback: string }) {
  if (pacts?.incoming) return <small className="amico__stato amico__stato--azione">{pacts.incoming === 1 ? tx('1 patto da sigillare') : tx('{0} patti da sigillare', pacts.incoming)}</small>
  if (pacts?.waiting) return <small className="amico__stato amico__stato--attesa">{pacts.waiting === 1 ? tx('Patto in attesa della sua risposta') : tx('{0} patti in attesa della sua risposta', pacts.waiting)}</small>
  return <small>{fallback}</small>
}
