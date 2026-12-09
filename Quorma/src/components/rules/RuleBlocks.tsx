import { Fragment, type ReactNode } from 'react'

/** Tabella del regolamento: intestazioni + righe. */
export function Table({ head, rows }: { head: ReactNode[]; rows: ReactNode[][] }) {
  return (
    <div className="r-tabwrap">
      <table className="r-tab">
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={i} scope="col">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// ---------- Markdown del regolamento (GET /ruleset) ----------
// Il testo usa poco Markdown: una riga per paragrafo, elenchi "- " e "1. ", tabelle "| a | b |", **grassetto** e
// *corsivo*. Lo trasformiamo in elementi React (niente HTML inserito a mano, quindi niente da ripulire).

/** **grassetto** e *corsivo* dentro una riga, con i rimandi ad altre regole come link. */
export function inline(text: string): ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*\s][^*]*\*)/g)
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <b key={i}>{refs(part.slice(2, -2))}</b>
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) return <i key={i}>{refs(part.slice(1, -1))}</i>
    return <Fragment key={i}>{refs(part)}</Fragment>
  })
}

// Un rimando a un'altra regola nel testo, «(9.1)»: il numero diventa un link alla sua ancora (#r-9.1).
const REF = /\((\d+\.\d+(?:\.\d+)?)\)/
function refs(text: string): ReactNode {
  const parts = text.split(new RegExp(REF, 'g')) // i numeri catturati stanno nelle posizioni dispari
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    i % 2 === 0 ? (
      <Fragment key={i}>{part}</Fragment>
    ) : (
      <Fragment key={i}>
        (<a className="r-rimando" href={`#r-${part}`}>{part}</a>)
      </Fragment>
    ),
  )
}

const cells = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => inline(c.trim()))
const isSeparator = (line: string) => /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/.test(line.trim())

type Block = { kind: 'p' | 'ul' | 'ol' | 'table'; lines: string[] }

function blocks(text: string): Block[] {
  const out: Block[] = []
  for (const line of text.split('\n')) {
    const kind: Block['kind'] | null = line.trim() === '' ? null : /^\s*\|/.test(line) ? 'table' : /^\s*- /.test(line) ? 'ul' : /^\s*\d+\. /.test(line) ? 'ol' : 'p'
    const last = out[out.length - 1]
    if (kind === null) out.push({ kind: 'p', lines: [] }) // riga vuota: chiude elenco o tabella
    else if (kind !== 'p' && last?.kind === kind) last.lines.push(line)
    else out.push({ kind, lines: [line] })
  }
  return out.filter((b) => b.lines.length > 0)
}

/** Un testo del regolamento in Markdown. */
export function RuleText({ text }: { text: string }) {
  return (
    <>
      {blocks(text).map((b, i) => {
        if (b.kind === 'ul')
          return (
            <ul key={i} className="r-ul">
              {b.lines.map((l, j) => <li key={j}>{inline(l.replace(/^\s*- /, ''))}</li>)}
            </ul>
          )
        if (b.kind === 'ol') {
          const from = Number(/^\s*(\d+)\./.exec(b.lines[0])?.[1] ?? 1)
          return (
            <ol key={i} className="r-ol" start={from} style={{ counterReset: `r ${from - 1}` }}>
              {b.lines.map((l, j) => <li key={j}>{inline(l.replace(/^\s*\d+\. /, ''))}</li>)}
            </ol>
          )
        }
        if (b.kind === 'table') {
          const [head, ...rest] = b.lines
          return <Table key={i} head={cells(head)} rows={rest.filter((l) => !isSeparator(l)).map(cells)} />
        }
        return <p key={i}>{inline(b.lines[0])}</p>
      })}
    </>
  )
}
