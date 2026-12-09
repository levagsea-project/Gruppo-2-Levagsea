import { onRadioKeyDown } from '../../lib/radioKeys'
import { tx } from '../../lib/i18n'

type Props<T extends string> = { options: T[]; value: T; label: string; onChange: (value: T) => void }

/** Scelta tra poche opzioni (es. Lenta / Normale / Veloce). Una sola tappa del Tab, le frecce cambiano la scelta. */
export default function Segmented<T extends string>({ options, value, label, onChange }: Props<T>) {
  return (
    <div className="pf-seg" role="radiogroup" aria-label={label} onKeyDown={onRadioKeyDown}>
      {options.map((o) => (
        <button key={o} type="button" role="radio" aria-checked={o === value} tabIndex={o === value ? 0 : -1} onClick={() => onChange(o)}>
          {tx(o)}
        </button>
      ))}
    </div>
  )
}
