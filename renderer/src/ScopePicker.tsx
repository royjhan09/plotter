import { useState } from 'react'
import { answerOf, SCOPE_ASKS, type ProjectScope, type ScopeAsk } from '../../shared/scope'

/**
 * Who a project is for, in the questions apps commonly ask: each a segmented row saved as it is picked, a pick again
 * clears it (every answer is optional), then what is out of scope as chips.
 */
export function ScopePicker({ scope, onChange }: { scope: ProjectScope | undefined; onChange: (next: ProjectScope) => void }): React.JSX.Element {
  const s = scope ?? {}
  const [adding, setAdding] = useState('')
  const pick = (k: ScopeAsk, id: string): void => {
    const { [k]: _was, ...rest } = s
    if (answerOf(s, k) === id) return onChange(rest)
    onChange({ ...rest, [k]: k === 'signIn' ? id === 'yes' : id })
  }
  const out = s.out ?? []
  const add = (): void => {
    const line = adding.trim()
    if (line && !out.includes(line)) onChange({ ...s, out: [...out, line] })
    setAdding('')
  }
  return (
    <div className="scope-picker">
      {(Object.keys(SCOPE_ASKS) as ScopeAsk[]).map((k) => (
        <div key={k} className="scope-row">
          <span className="scope-label">{SCOPE_ASKS[k].label}</span>
          <div className="segmented" role="radiogroup" aria-label={SCOPE_ASKS[k].label}>
            {SCOPE_ASKS[k].options.map((o) => {
              const on = answerOf(s, k) === o.id
              return (
                <button key={o.id} role="radio" aria-checked={on} className={on ? 'on' : ''} onClick={() => pick(k, o.id)}>
                  {o.label}
                </button>
              )
            })}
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
