import { useEffect, useRef, useState } from 'react'
import { keptPanelWidth, PanelEdge } from './SplitHandle'
import { byTopic, type Decision } from '../../shared/decisions'

/** The Decided panel's icon: a list with ticks. */
export function DecidedIcon(): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m4 6.5 1.6 1.6L8.5 5" />
      <path d="m4 13.5 1.6 1.6 2.9-3.1" />
      <path d="M12 7h8M12 14h8M4 20h16" />
    </svg>
  )
}

const timeOf = (at: number): string => {
  const d = new Date(at)
  const today = new Date().toDateString() === d.toDateString()
  return today ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

/**
 * What the chat has decided, beside it, grouped by topic in the order they came up. A reply notes them (no extra model
 * call); the user can open the message one was decided in, change it, remove it, or add their own (Topic: decision).
 */
export function DecidedPanel({ decisions, fresh, onChange, onJump, onClose }: { decisions: Decision[]; fresh: string[]; onChange: (next: Decision[]) => void; onJump: (msgId: string) => void; onClose: () => void }): React.JSX.Element {
  const [editing, setEditing] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const list = useRef<HTMLDivElement>(null)
  // a new decision scrolls into view
  useEffect(() => {
    const id = fresh[fresh.length - 1]
    if (id) list.current?.querySelector(`[data-dec="${id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [fresh])
  const save = (d: Decision, text: string): void => {
    const t = text.trim()
    setEditing(null)
    if (!t || t === d.text) return
    onChange(decisions.map((x) => (x.id === d.id ? { ...x, text: t.slice(0, 300), was: x.text, by: 'you', at: Date.now() } : x)))
  }
  const add = (): void => {
    const raw = draft.trim()
    if (!raw) return
    const m = /^([^:]{1,40}):\s*(.+)$/.exec(raw)
    const n = decisions.reduce((k, d) => Math.max(k, Number(/^d(\d+)$/.exec(d.id)?.[1] ?? 0)), 0) + 1
    onChange([...decisions, { id: `d${n}`, topic: m ? m[1]!.trim() : 'Other', text: (m ? m[2]! : raw).slice(0, 300), at: Date.now(), by: 'you' }])
    setDraft('')
  }
  const groups = byTopic(decisions)
  return (
    <aside className="decided" aria-label="Decided in this chat" style={keptPanelWidth('decided')}>
      <PanelEdge kind="decided" />
      <div className="decided-head">
        <DecidedIcon />
        <b>Decided</b>
        {decisions.length > 0 && <span className="decided-n">{decisions.length}</span>}
        <button className="decided-x" title="Close (the list stays with the chat)" aria-label="Close the Decided panel" onClick={onClose}>
          ×
        </button>
      </div>
      <div className="decided-add">
        <input value={draft} placeholder="Add one (Topic: what was decided)" onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
      </div>
      <div className="decided-list" ref={list}>
        {/* empty: a faint mark, no help text (the add box says what goes here) */}
        {groups.length === 0 && (
          <span className="decided-empty" aria-hidden="true">
            <DecidedIcon />
          </span>
        )}
        {groups.map((g) => (
          <section key={g.topic} className="decided-group">
            <h4>
              {g.topic} <em>{g.items.length}</em>
            </h4>
            {g.items.map((d) => (
              <div key={d.id} data-dec={d.id} className={`decided-item ${fresh.includes(d.id) ? 'fresh' : ''}`}>
                <i className="decided-tick" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="m5 12.5 4.5 4.5L19 7.5" />
                  </svg>
                </i>
                {editing === d.id ? (
                  <textarea
                    className="decided-edit"
                    defaultValue={d.text}
                    autoFocus
                    rows={2}
                    onBlur={(e) => save(d, e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) (e.preventDefault(), save(d, (e.target as HTMLTextAreaElement).value))
                      if (e.key === 'Escape') setEditing(null)
                    }}
                  />
                ) : (
                  <div className="decided-body">
                    <button className="decided-text" title={d.msgId ? 'Show where it was decided' : undefined} onClick={() => d.msgId && onJump(d.msgId)} disabled={!d.msgId}>
                      {d.text}
                    </button>
                    {d.why && <span className="decided-why">{d.why}</span>}
                    {d.was && <span className="decided-was">was: {d.was}</span>}
                    <span className="decided-meta">
                      {d.by === 'you' ? 'You · ' : ''}
                      {timeOf(d.at)}
                    </span>
                  </div>
                )}
                {editing !== d.id && (
                  <span className="decided-tools">
                    <button title="Change it" aria-label="Change this decision" onClick={() => setEditing(d.id)}>
                      ✎
                    </button>
                    <button title="Remove it" aria-label="Remove this decision" onClick={() => onChange(decisions.filter((x) => x.id !== d.id))}>
                      ×
                    </button>
                  </span>
                )}
              </div>
            ))}
          </section>
        ))}
      </div>
    </aside>
  )
}
