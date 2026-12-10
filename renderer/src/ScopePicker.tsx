import { useState } from 'react'
import { SCOPE_ASKS, type ProjectScope } from '../../shared/scope'

type Ask = keyof typeof SCOPE_ASKS

/**
 * Who a project is for, whether money moves, what it keeps, and what is out of scope: each answer a segmented row,
 * saved as it is picked. An answer the AI filled in from the talk shows Guessed until the user confirms it.
 */
export function ScopePicker({ scope, onChange }: { scope: ProjectScope | undefined; onChange: (next: ProjectScope) => void }): React.JSX.Element {
  const s = scope ?? {}
  const [adding, setAdding] = useState('')
  const value = (k: Ask): string | undefined => (k === 'metered' ? (s.metered === undefined ? undefined : s.metered ? 'yes' : 'no') : s[k])
  // a pick is the user's own word: the whole scope stops being a guess
  const pick = (k: Ask, id: string): void => onChange({ ...s, [k]: k === 'metered' ? id === 'yes' : id, guessed: false })
  const out = s.out ?? []
  const add = (): void => {
    const line = adding.trim()
    if (line && !out.includes(line)) onChange({ ...s, out: [...out, line] })
    setAdding('')
  }
  return (
    <div className="scope-picker">
      {(Object.keys(SCOPE_ASKS) as Ask[]).map((k) => (
        <div key={k} className="scope-row">
          <span className="scope-label">{SCOPE_ASKS[k].label}</span>
          <div className="segmented" role="radiogroup" aria-label={SCOPE_ASKS[k].label}>
            {SCOPE_ASKS[k].options.map((o) => (
              <button key={o.id} role="radio" aria-checked={value(k) === o.id} className={value(k) === o.id ? 'on' : ''} onClick={() => pick(k, o.id)}>
                {o.label}
              </button>
            ))}
          </div>
        </div>
      ))}
      <div className="scope-row">
        <span className="scope-label">Out of scope</span>
        <div className="scope-out">
          {out.map((line) => (
            <span key={line} className="scope-out-chip">
              {line}
              <button aria-label={`Put “${line}” back in scope`} title="Put back in scope" onClick={() => onChange({ ...s, out: out.filter((x) => x !== line) })}>
                ×
              </button>
            </span>
          ))}
          <input
            className="scope-out-add"
            value={adding}
            placeholder="Add: a phone version…"
            aria-label="Add something that is out of scope"
            onChange={(e) => setAdding(e.target.value)}
            onKeyDown={(e) => void (e.key === 'Enter' && add())}
            onBlur={add}
          />
        </div>
      </div>
    </div>
  )
}
