import { useEffect, useRef, useState } from 'react'
import { keptPanelWidth, PanelEdge } from './SplitHandle'
import { byTopic, nextDecisionId, type DecidedScope, type Decision } from '../../shared/decisions'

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

/** The list with one the user typed added ("Topic: what was decided", or just the words under Other). */
export function addTyped(list: Decision[], raw: string, scope: DecidedScope): Decision[] {
  const t = raw.trim()
  if (!t) return list
  const m = /^([^:]{1,40}):\s*(.+)$/.exec(t)
  return [...list, { id: nextDecisionId(list, scope), topic: m ? m[1]!.trim() : 'Other', text: (m ? m[2]! : t).slice(0, 300), at: Date.now(), by: 'you' }]
}

/** One box to add a decision (Topic: what was decided). */
export function DecidedAdd({ placeholder = 'Add one (Topic: what was decided)', onAdd }: { placeholder?: string; onAdd: (raw: string) => void }): React.JSX.Element {
  const [draft, setDraft] = useState('')
  return (
    <div className="decided-add">
      <input
        value={draft}
        placeholder={placeholder}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && draft.trim()) (onAdd(draft), setDraft(''))
        }}
      />
    </div>
  )
}

/**
 * A Decided list grouped by topic in the order they came up: each decision can be opened where it was decided (when
 * that is in this chat), changed or removed.
 */
export function DecidedGroups({ list, fresh = [], onChange, jumpable }: { list: Decision[]; fresh?: string[]; onChange: (next: Decision[]) => void; jumpable?: (d: Decision) => (() => void) | null }): React.JSX.Element {
  const [editing, setEditing] = useState<string | null>(null)
  const save = (d: Decision, text: string): void => {
    const t = text.trim()
    setEditing(null)
    if (!t || t === d.text) return
    onChange(list.map((x) => (x.id === d.id ? { ...x, text: t.slice(0, 300), was: x.text, by: 'you', at: Date.now() } : x)))
  }
  return (
    <>
      {byTopic(list).map((g) => (
        <section key={g.topic} className="decided-group">
          <h4>
            {g.topic} <em>{g.items.length}</em>
          </h4>
          {g.items.map((d) => {
            const jump = jumpable?.(d) ?? null
            return (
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
                    <button className="decided-text" title={jump ? 'Show where it was decided' : undefined} onClick={() => jump?.()} disabled={!jump}>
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
                    <button title="Remove it" aria-label="Remove this decision" onClick={() => onChange(list.filter((x) => x.id !== d.id))}>
                      ×
                    </button>
                  </span>
                )}
              </div>
            )
          })}
        </section>
      ))}
    </>
  )
}

export interface DecidedLists {
  /** About you: lasting facts about the user, which every chat reads (absent when Plotter does not remember the user). */
  you?: Decision[]
  /** The chat's project and its list, which every chat in it shares. */
  project?: { name: string; list: Decision[] }
  /** The chat's own list (outside a project; in one, what it decided before it joined). */
  chat: Decision[]
}

/**
 * What was decided, beside the chat: the project's list (or the chat's own outside a project) first, what the chat
 * decided before it joined the project, then About you. A reply notes them (no extra model call); the user can open
 * the message one was decided in, change it, remove it, or add their own (Topic: decision) to the list on top.
 */
export function DecidedPanel({ lists, fresh, chatId, onChange, onJump }: { lists: DecidedLists; fresh: string[]; chatId?: string; onChange: (scope: DecidedScope, next: Decision[]) => void; onJump: (msgId: string) => void }): React.JSX.Element {
  const body = useRef<HTMLDivElement>(null)
  // a new decision scrolls into view
  useEffect(() => {
    const id = fresh[fresh.length - 1]
    if (id) body.current?.querySelector(`[data-dec="${id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [fresh])
  const main: DecidedScope = lists.project ? 'project' : 'chat'
  const mainList = lists.project ? lists.project.list : lists.chat
  const count = mainList.length + (lists.project ? lists.chat.length : 0)
  const jumpable = (d: Decision): (() => void) | null => (d.msgId && (!d.chatId || d.chatId === chatId) ? () => onJump(d.msgId!) : null)
  const scopes: { scope: DecidedScope; title: string; list: Decision[] }[] = [
    ...(lists.project ? [{ scope: 'project' as const, title: lists.project.name, list: lists.project.list }] : []),
    ...(lists.chat.length || !lists.project ? [{ scope: 'chat' as const, title: 'This chat', list: lists.chat }] : []),
    ...(lists.you?.length ? [{ scope: 'you' as const, title: 'About you', list: lists.you }] : [])
  ]
  const empty = scopes.every((s) => !s.list.length)
  return (
    <aside className="decided" aria-label="Decided" style={keptPanelWidth('decided')}>
      <PanelEdge kind="decided" />
      <div className="decided-head">
        <DecidedIcon />
        <b>Decided</b>
        {count > 0 && <span className="decided-n">{count}</span>}
      </div>
      <DecidedAdd onAdd={(raw) => onChange(main, addTyped(mainList, raw, main))} />
      <div className="decided-list" ref={body}>
        {/* empty: a faint mark, no help text (the add box says what goes here) */}
        {empty && (
          <span className="decided-empty" aria-hidden="true">
            <DecidedIcon />
          </span>
        )}
        {!empty &&
          scopes.map((s) =>
            s.list.length ? (
              <div key={s.scope} className={`decided-scope ${s.scope}`}>
                {scopes.length > 1 && <h3 className="decided-scope-title">{s.title}</h3>}
                <DecidedGroups list={s.list} fresh={fresh} jumpable={jumpable} onChange={(next) => onChange(s.scope, next)} />
              </div>
            ) : null
          )}
      </div>
    </aside>
  )
}
