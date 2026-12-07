import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { byTheme, nextNoteId, type Board, type BoardNote } from '../../shared/board'
import type { BrainTab } from './featureOpen'
import { BoardIcon } from './boardIcons'

/** Each theme keeps one colour (from its name), so a cluster is recognised at a glance. */
const HUES = ['#f59f00', '#2f9e44', '#1c7ed6', '#ae3ec9', '#e8590c', '#0c8599', '#d6336c', '#5c940d']
const hueOf = (theme: string): string => HUES[[...theme.toLowerCase()].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7) % HUES.length]!

type Line = { d: string; a: string; b: string }

/**
 * A brainstorm beside the chat, on two tabs. Notes: the user's brain dump, clustered by theme (in the order the themes came up), lines between
 * related notes. Notes can be added (Theme: idea), changed (double-click), dragged to another cluster, removed, and
 * clicked to show the message they came from; a cluster is renamed by double-clicking its name. Research: what was
 * found about something like it (references, why it works, ideas to take, what it takes to make), drawn by the chat.
 */
export function BoardPanel({ board, fresh, onChange, onJump, next, tab, onTab, research }: { board: Board; fresh: string[]; onChange: (next: Board) => void; onJump: (msgId: string) => void; next?: { label: string; onAct: () => void; busy?: boolean } | undefined; tab: BrainTab; onTab: (t: BrainTab) => void; research: { count: number; view: React.ReactNode } }): React.JSX.Element {
  const [editing, setEditing] = useState<string | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [hover, setHover] = useState<string | null>(null)
  const [dragging, setDragging] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const [lines, setLines] = useState<Line[]>([])
  const wrap = useRef<HTMLDivElement>(null)
  const notes = board.notes
  const groups = byTheme(notes)
  const set = (next: BoardNote[]): void => onChange({ ...board, notes: next })

  // the lines between related notes, drawn from where the notes are (again when the board is laid out anew)
  const linksKey = notes.map((n) => `${n.id}:${n.theme}:${(n.links ?? []).join(',')}`).join(';')
  useLayoutEffect(() => {
    const root = wrap.current
    if (!root) return
    const draw = (): void => {
      const box = root.getBoundingClientRect()
      const at = (id: string): { x: number; y: number } | null => {
        const el = root.querySelector<HTMLElement>(`[data-note="${id}"]`)
        if (!el) return null
        const r = el.getBoundingClientRect()
        return { x: r.left - box.left + r.width / 2 + root.scrollLeft, y: r.top - box.top + r.height / 2 + root.scrollTop }
      }
      const out: Line[] = []
      for (const n of notes)
        for (const l of n.links ?? []) {
          const a = at(n.id)
          const b = at(l)
          if (!a || !b) continue
          const mx = (a.x + b.x) / 2
          const my = (a.y + b.y) / 2 - Math.min(60, Math.abs(a.x - b.x) / 4 + 14)
          out.push({ d: `M ${a.x} ${a.y} Q ${mx} ${my} ${b.x} ${b.y}`, a: n.id, b: l })
        }
      setLines(out)
    }
    draw()
    const ro = new ResizeObserver(draw)
    ro.observe(root)
    const inner = root.querySelector('.board-clusters')
    if (inner) ro.observe(inner)
    return () => ro.disconnect()
  }, [linksKey])

  // a new note scrolls into view
  useEffect(() => {
    const id = fresh[fresh.length - 1]
    if (id) wrap.current?.querySelector(`[data-note="${id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [fresh])

  const add = (): void => {
    const raw = draft.trim()
    if (!raw) return
    const m = /^([^:]{1,40}):\s*(.+)$/.exec(raw)
    set([...notes, { id: nextNoteId(notes), theme: m ? m[1]!.trim() : 'Loose thoughts', text: (m ? m[2]! : raw).slice(0, 160), at: Date.now(), by: 'you' }])
    setDraft('')
  }
  const saveText = (n: BoardNote, text: string): void => {
    setEditing(null)
    const t = text.trim()
    if (t && t !== n.text) set(notes.map((x) => (x.id === n.id ? { ...x, text: t.slice(0, 160), by: 'you' } : x)))
  }
  const renameTheme = (from: string, to: string): void => {
    setRenaming(null)
    const t = to.trim().slice(0, 40)
    if (t && t !== from) set(notes.map((x) => (x.theme === from ? { ...x, theme: t } : x)))
  }
  const remove = (id: string): void => set(notes.filter((x) => x.id !== id).map((x) => (x.links?.includes(id) ? { ...x, links: x.links.filter((l) => l !== id) } : x)))
  const moveTo = (id: string, theme: string): void => set(notes.map((x) => (x.id === id ? { ...x, theme, by: 'you' } : x)))
  const lit = hover ? new Set([hover, ...(notes.find((n) => n.id === hover)?.links ?? []), ...notes.filter((n) => n.links?.includes(hover)).map((n) => n.id)]) : null

  return (
    <aside className="board" aria-label="Brainstorm board">
      <div className="board-head">
        <span className="board-icon">
          <BoardIcon />
        </span>
        <b>Brainstorm</b>
        <span className="board-tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'notes'} className={tab === 'notes' ? 'on' : ''} onClick={() => onTab('notes')}>
            Notes{notes.length > 0 && <small>{notes.length}</small>}
          </button>
          <button role="tab" aria-selected={tab === 'research'} className={tab === 'research' ? 'on' : ''} onClick={() => onTab('research')}>
            Research{research.count > 0 && <small>{research.count}</small>}
          </button>
        </span>
        {tab === 'notes' && (
          <button
            className={`board-switch ${board.on ? 'on' : ''}`}
            role="switch"
            aria-checked={board.on}
            title={board.on ? 'Your messages go on the board: click to stop' : 'Put your messages on the board again'}
            onClick={() => onChange({ ...board, on: !board.on })}
          >
            <i aria-hidden="true" />
            {board.on ? 'Adding my messages' : 'Paused'}
          </button>
        )}
      </div>
      {tab === 'research' ? (
        research.view
      ) : (
        <>
          <div className="board-add">
            <input value={draft} placeholder="Add a note (Theme: idea)" onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
          </div>
          <div className="board-wrap" ref={wrap}>
            <svg className="board-lines" aria-hidden="true">
              {lines.map((l, i) => (
                <path key={i} d={l.d} className={lit && (lit.has(l.a) && lit.has(l.b)) ? 'lit' : lit ? 'dim' : ''} />
              ))}
            </svg>
            {/* empty: a faint bulb, no help text (the message box and the add box say what to do) */}
            {groups.length === 0 && (
              <span className="board-empty" aria-hidden="true">
                <BoardIcon />
              </span>
            )}
            <div className="board-clusters">
              {groups.map((g) => (
                <section
                  key={g.theme}
                  className={`board-cluster ${over === g.theme ? 'over' : ''}`}
                  style={{ ['--hue' as string]: hueOf(g.theme) }}
                  onDragOver={(e) => {
                    if (!dragging) return
                    e.preventDefault()
                    setOver(g.theme)
                  }}
                  onDragLeave={() => setOver((o) => (o === g.theme ? null : o))}
                  onDrop={(e) => {
                    e.preventDefault()
                    if (dragging) moveTo(dragging, g.theme)
                    setDragging(null)
                    setOver(null)
                  }}
                >
                  {renaming === g.theme ? (
                    <input className="board-rename" defaultValue={g.theme} autoFocus onBlur={(e) => renameTheme(g.theme, e.target.value)} onKeyDown={(e) => (e.key === 'Enter' ? (e.target as HTMLInputElement).blur() : e.key === 'Escape' && setRenaming(null))} />
                  ) : (
                    <h4 title="Double-click to rename" onDoubleClick={() => setRenaming(g.theme)}>
                      {g.theme} <em>{g.notes.length}</em>
                    </h4>
                  )}
                  {g.notes.map((n) => (
                    <div
                      key={n.id}
                      data-note={n.id}
                      className={`board-note ${fresh.includes(n.id) ? 'fresh' : ''} ${lit ? (lit.has(n.id) ? 'lit' : 'dim') : ''} ${dragging === n.id ? 'dragging' : ''}`}
                      draggable={editing !== n.id}
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = 'move'
                        setDragging(n.id)
                      }}
                      onDragEnd={() => (setDragging(null), setOver(null))}
                      onPointerEnter={() => setHover(n.id)}
                      onPointerLeave={() => setHover((h) => (h === n.id ? null : h))}
                      onDoubleClick={() => setEditing(n.id)}
                      onClick={() => n.msgId && editing !== n.id && onJump(n.msgId)}
                      title={n.msgId ? 'Click: show where you said it. Double-click: change it. Drag: move it to another cluster.' : 'Double-click: change it. Drag: move it to another cluster.'}
                    >
                      {editing === n.id ? (
                        <textarea
                          defaultValue={n.text}
                          autoFocus
                          rows={2}
                          onClick={(e) => e.stopPropagation()}
                          onBlur={(e) => saveText(n, e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) (e.preventDefault(), saveText(n, (e.target as HTMLTextAreaElement).value))
                            if (e.key === 'Escape') setEditing(null)
                          }}
                        />
                      ) : (
                        n.text
                      )}
                      {editing !== n.id && (
                        <button
                          className="board-del"
                          title="Remove this note"
                          aria-label="Remove this note"
                          onClick={(e) => {
                            e.stopPropagation()
                            remove(n.id)
                          }}
                        >
                          ×
                        </button>
                      )}
                    </div>
                  ))}
                </section>
              ))}
              {dragging && (
                <section
                  className={`board-cluster board-new ${over === '+new' ? 'over' : ''}`}
                  onDragOver={(e) => (e.preventDefault(), setOver('+new'))}
                  onDragLeave={() => setOver((o) => (o === '+new' ? null : o))}
                  onDrop={(e) => {
                    e.preventDefault()
                    const name = (() => {
                      let k = 1
                      while (groups.some((g) => g.theme === (k === 1 ? 'New cluster' : `New cluster ${k}`))) k++
                      return k === 1 ? 'New cluster' : `New cluster ${k}`
                    })()
                    moveTo(dragging, name)
                    setDragging(null)
                    setOver(null)
                    setRenaming(name)
                  }}
                >
                  + Drop here for a new cluster
                </section>
              )}
            </div>
          </div>
        </>
      )}
      {/* where a brainstorm about something to make can go next: a quiet link, never a step it has to take */}
      {next && (
        <div className="board-next">
          <button className="link" disabled={next.busy} onClick={next.onAct}>
            {next.busy ? 'Working…' : `${next.label} ›`}
          </button>
        </div>
      )}
    </aside>
  )
}
