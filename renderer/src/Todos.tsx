import { useContext, useEffect, useMemo, useState } from 'react'
import type { Project, Todo, TodoFilter } from '../../shared/api'
import { RolesContext } from './roles'
import { RoleBot } from '@private/renderer/RoleBot'
import { HueIcon, LOOK, hueStyle, type Look } from './hue'

const api = window.plotter

/**
 * A to-do list (schedule) for a project or a whole company: grouped by when (Overdue, Today, This week, Later, No date,
 * Done) or laid out on a week (seven days; drag a to-do to another day). Each to-do is for you or a role; a role's has
 * Start, which opens a chat with that role with the task typed in. A tick answers at once and is saved after.
 */

const pad = (n: number): string => String(n).padStart(2, '0')
/** A local day as YYYY-MM-DD. */
export const ymd = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const parse = (s: string): Date => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y!, m! - 1, d!)
}
const addDays = (d: Date, n: number): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
/** The Monday of the week a day is in. */
const monday = (d: Date): Date => addDays(d, -((d.getDay() + 6) % 7))

/** "Today", "Tomorrow", "Yesterday", or "Mon 8 Dec" (the year too when it is not this year). */
function dayLabel(s: string, today: Date): string {
  const d = parse(s)
  const diff = Math.round((d.getTime() - today.getTime()) / 86400000)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Tomorrow'
  if (diff === -1) return 'Yesterday'
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', ...(d.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}) })
}

type Group = 'overdue' | 'today' | 'week' | 'later' | 'none' | 'done'
const GROUPS: { key: Group; label: string; look: Look }[] = [
  { key: 'overdue', label: 'Overdue', look: LOOK.overdue },
  { key: 'today', label: 'Today', look: LOOK.today },
  { key: 'week', label: 'This week', look: LOOK.week },
  { key: 'later', label: 'Later', look: LOOK.later },
  { key: 'none', label: 'No date', look: LOOK.nodate },
  { key: 'done', label: 'Done', look: LOOK.done }
]
function groupOf(t: Todo, today: string, weekEnd: string): Group {
  if (t.doneAt) return 'done'
  if (!t.due) return 'none'
  if (t.due < today) return 'overdue'
  if (t.due === today) return 'today'
  return t.due <= weekEnd ? 'week' : 'later'
}
const byWhen = (a: Todo, b: Todo): number => (a.due ?? '9999').localeCompare(b.due ?? '9999') || (a.time ?? '99').localeCompare(b.time ?? '99') || a.createdAt - b.createdAt

export function TodoList({
  filter,
  projectId,
  companyId,
  projects,
  onStart,
  onCount
}: {
  filter: TodoFilter
  /** New to-dos go to this project (a project page) … */
  projectId?: string
  /** … or to this company (a company page: they can also be put in one of its projects). */
  companyId?: string
  /** The company's projects (a company page): each to-do shows its project, and one can be picked. */
  projects?: Project[]
  /** Start on a role's to-do: a chat with that role, the task typed in. */
  onStart?: (roleId: string, text: string, projectId?: string) => void
  /** How many are open, whenever that changes (a tab's count). */
  onCount?: (open: number) => void
}): React.JSX.Element {
  const roles = useContext(RolesContext)
  const [todos, setTodos] = useState<Todo[] | null>(null)
  const [view, setView] = useState<'list' | 'week'>(() => (localStorage.getItem('plotter.todos.view') === 'week' ? 'week' : 'list'))
  const [open, setOpen] = useState<string | null>(null)
  const [showDone, setShowDone] = useState(false)
  // a to-do just ticked stays where it was for a moment (the tick lands, the line is struck), then goes to Done
  const [stay, setStay] = useState<Record<string, Group>>({})
  const [error, setError] = useState('')
  const key = JSON.stringify(filter)
  useEffect(() => {
    let live = true
    const load = (): void => void api.todos.list(filter).then((l) => live && setTodos(l), (e) => live && setError(String(e)))
    load()
    const off = api.todos.onChanged(load)
    return () => {
      live = false
      off()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  const now = new Date()
  const todayD = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const today = ymd(todayD)
  const weekEnd = ymd(addDays(todayD, 6))
  const who = (id?: string): string => (!id ? '' : id === 'you' ? 'You' : (roles.find((r) => r.id === id)?.name ?? 'a role'))
  const projectName = (id?: string): string | undefined => projects?.find((p) => p.id === id)?.name

  /** Saves a change; the list shows it at once and is put back if the save fails. */
  const save = (change: Partial<Todo> & { id?: string; title?: string }): void => {
    // moved out of its project on a company page: it becomes the company's
    const patch = change.projectId === '' && companyId ? { ...change, companyId } : change
    if (patch.id) setTodos((l) => l?.map((t) => (t.id === patch.id ? ({ ...t, ...patch, updatedAt: Date.now() } as Todo) : t)) ?? l)
    void api.todos.save(patch).catch((e) => {
      setError(String(e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
      void api.todos.list(filter).then(setTodos)
    })
  }
  const remove = (id: string): void => {
    setTodos((l) => l?.filter((t) => t.id !== id) ?? l)
    void api.todos.remove(id)
  }
  const pickView = (v: 'list' | 'week'): void => {
    setView(v)
    localStorage.setItem('plotter.todos.view', v)
  }

  const list = todos ?? []
  const openCount = list.filter((t) => !t.doneAt).length
  useEffect(() => {
    if (todos) onCount?.(openCount)
  }, [openCount, todos !== null])
  const overdue = list.filter((t) => !t.doneAt && t.due && t.due < today).length
  const groups = useMemo(() => {
    const m = new Map<Group, Todo[]>()
    for (const t of list) {
      const g = stay[t.id] ?? groupOf(t, today, weekEnd)
      m.set(g, [...(m.get(g) ?? []), t])
    }
    for (const [g, l] of m) l.sort(g === 'done' ? (a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0) : byWhen)
    return m
  }, [list, today, weekEnd, stay])
  const tick = (t: Todo): void => {
    if (!t.doneAt) {
      setStay((s) => ({ ...s, [t.id]: groupOf(t, today, weekEnd) }))
      window.setTimeout(() => setStay(({ [t.id]: _gone, ...rest }) => rest), 900)
    }
    save({ id: t.id, doneAt: t.doneAt ? 0 : Date.now() })
  }

  const row = (t: Todo): React.JSX.Element => (
    <TodoRow
      key={t.id}
      todo={t}
      today={todayD}
      open={open === t.id}
      onOpen={() => setOpen(open === t.id ? null : t.id)}
      who={who}
      project={projectName(t.projectId)}
      projects={projects}
      onSave={save}
      onTick={() => tick(t)}
      onRemove={() => remove(t.id)}
      {...(onStart && t.assignee && t.assignee !== 'you' && !t.doneAt ? { onStart: () => onStart(t.assignee!, t.title + (t.notes ? `\n\n${t.notes}` : ''), t.projectId) } : {})}
    />
  )

  return (
    <div className="todos">
      <div className="todos-bar">
        <span className="todos-count">
          {openCount} to do{overdue > 0 && <b className="todos-overdue"> · {overdue} overdue</b>}
        </span>
        <div className="todos-views" role="tablist" aria-label="How to show them">
          <button role="tab" aria-selected={view === 'list'} className={view === 'list' ? 'on' : ''} onClick={() => pickView('list')}>
            List
          </button>
          <button role="tab" aria-selected={view === 'week'} className={view === 'week' ? 'on' : ''} onClick={() => pickView('week')}>
            Week
          </button>
        </div>
      </div>
      <TodoAdd
        today={today}
        projects={projects}
        onAdd={(t) => save({ ...t, ...(t.projectId ? {} : projectId ? { projectId } : companyId ? { companyId } : {}) })}
      />
      {error && <div className="settings-error">{error}</div>}
      {todos && list.length === 0 && <div className="todos-empty">Nothing to do yet</div>}
      {view === 'list' ? (
        <div className="todos-groups">
          {GROUPS.map(({ key: g, label, look }) => {
            const l = groups.get(g) ?? []
            if (!l.length) return null
            if (g === 'done')
              return (
                <section key={g} className="todos-group done" style={hueStyle(look.hue)}>
                  <button className="todos-group-head link" onClick={() => setShowDone(!showDone)} aria-expanded={showDone}>
                    <HueIcon look={look} size={14} />
                    {label} <span>{l.length}</span> {showDone ? '−' : '+'}
                  </button>
                  {showDone && l.slice(0, 30).map(row)}
                </section>
              )
            return (
              <section key={g} className={`todos-group ${g}`} style={hueStyle(look.hue)}>
                <h4 className="todos-group-head">
                  <HueIcon look={look} size={14} />
                  {label} <span>{l.length}</span>
                </h4>
                {l.map(row)}
              </section>
            )
          })}
        </div>
      ) : (
        <WeekBoard todos={list} today={todayD} who={who} project={projectName} onMove={(id, due) => save({ id, due })} onToggle={(t) => save({ id: t.id, doneAt: t.doneAt ? 0 : Date.now() })} onOpen={(id) => (pickView('list'), setOpen(id))} />
      )}
    </div>
  )
}

/** Who a to-do is for: you, or one of the roles. */
function AssigneeSelect({ value, onChange }: { value: string; onChange: (v: string) => void }): React.JSX.Element {
  const roles = useContext(RolesContext)
  return (
    <select className="setting-select todos-select" value={value} onChange={(e) => onChange(e.target.value)} aria-label="Who does it">
      <option value="">Anyone</option>
      <option value="you">You</option>
      {roles.map((r) => (
        <option key={r.id} value={r.id}>
          {r.name}
        </option>
      ))}
    </select>
  )
}

function ProjectSelect({ value, projects, onChange }: { value: string; projects: Project[]; onChange: (v: string) => void }): React.JSX.Element {
  return (
    <select className="setting-select todos-select" value={value} onChange={(e) => onChange(e.target.value)} aria-label="Which project">
      <option value="">The whole company</option>
      {projects.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
    </select>
  )
}

/** The add row: what, when, who (and which project, on a company page); Enter adds it. */
function TodoAdd({ today, projects, onAdd }: { today: string; projects?: Project[]; onAdd: (t: Partial<Todo> & { title: string }) => void }): React.JSX.Element {
  const [title, setTitle] = useState('')
  const [due, setDue] = useState('')
  const [assignee, setAssignee] = useState('')
  const [project, setProject] = useState('')
  const add = (): void => {
    if (!title.trim()) return
    onAdd({ title: title.trim(), ...(due ? { due } : {}), ...(assignee ? { assignee } : {}), ...(project ? { projectId: project } : {}) })
    setTitle('')
  }
  return (
    <div className="todos-add">
      <span className="todos-add-plus" aria-hidden="true">
        +
      </span>
      <input className="todos-add-title" value={title} placeholder="Add a to-do…" onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
      <input className="todos-date" type="date" value={due} min={undefined} onChange={(e) => setDue(e.target.value)} aria-label="Due day" title={due ? '' : `Due day (today is ${today})`} />
      <AssigneeSelect value={assignee} onChange={setAssignee} />
      {projects && projects.length > 0 && <ProjectSelect value={project} projects={projects} onChange={setProject} />}
      <button className="btn small primary" disabled={!title.trim()} onClick={add}>
        Add
      </button>
    </div>
  )
}

/** The tick: a ring that fills with a check that pops in. */
function Tick({ done, onToggle }: { done: boolean; onToggle: () => void }): React.JSX.Element {
  return (
    <button className={`todo-tick ${done ? 'on' : ''}`} onClick={onToggle} aria-pressed={done} aria-label={done ? 'Not done yet' : 'Done'} title={done ? 'Not done yet' : 'Done'}>
      <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="m5 12.5 4.5 4.5L19 7.5" />
      </svg>
    </button>
  )
}

function Who({ id, who }: { id: string; who: (id?: string) => string }): React.JSX.Element {
  const roles = useContext(RolesContext)
  const r = roles.find((x) => x.id === id)
  return (
    <span className="todo-who" title={`For ${who(id)}`}>
      {r ? <RoleBot identity={r.identity} replies={r.replies} size={16} /> : <span className="todo-you">You</span>}
      {r && r.name}
    </span>
  )
}

function TodoRow({
  todo: t,
  today,
  open,
  onOpen,
  who,
  project,
  projects,
  onSave,
  onTick,
  onRemove,
  onStart
}: {
  todo: Todo
  today: Date
  open: boolean
  onOpen: () => void
  who: (id?: string) => string
  project?: string | undefined
  projects?: Project[] | undefined
  onSave: (patch: Partial<Todo> & { id: string }) => void
  onTick: () => void
  onRemove: () => void
  onStart?: () => void
}): React.JSX.Element {
  const late = !t.doneAt && !!t.due && t.due < ymd(today)
  const [title, setTitle] = useState(t.title)
  const [notes, setNotes] = useState(t.notes ?? '')
  useEffect(() => {
    setTitle(t.title)
    setNotes(t.notes ?? '')
  }, [t.title, t.notes])
  return (
    <div className={`todo ${t.doneAt ? 'done' : ''} ${open ? 'open' : ''}`}>
      <div className="todo-line">
        <Tick done={!!t.doneAt} onToggle={onTick} />
        <button className="todo-title" onClick={onOpen} title="Open to change it">
          {t.title}
        </button>
        <span className="todo-meta">
          {t.due && (
            <span className={`todo-due ${late ? 'late' : ''}`}>
              {dayLabel(t.due, today)}
              {t.time ? ` ${t.time}` : ''}
            </span>
          )}
          {t.assignee && <Who id={t.assignee} who={who} />}
          {project && <span className="todo-project">{project}</span>}
        </span>
        {onStart && (
          <button className="btn small todo-start" onClick={onStart} title={`A chat with ${who(t.assignee)}, the task typed in`}>
            Start
          </button>
        )}
        <button className="row-btn todo-x" title="Remove" aria-label="Remove" onClick={onRemove}>
          ×
        </button>
      </div>
      {open && (
        <div className="todo-edit">
          <input
            className="todo-edit-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => title.trim() && title !== t.title && onSave({ id: t.id, title })}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            aria-label="To-do"
          />
          <textarea rows={2} value={notes} placeholder="Notes" onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== (t.notes ?? '') && onSave({ id: t.id, notes })} />
          <div className="todo-edit-row">
            <input className="todos-date" type="date" value={t.due ?? ''} onChange={(e) => onSave({ id: t.id, due: e.target.value })} aria-label="Due day" />
            <input className="todos-time" type="time" value={t.time ?? ''} onChange={(e) => onSave({ id: t.id, time: e.target.value })} aria-label="Time" />
            <AssigneeSelect value={t.assignee ?? ''} onChange={(v) => onSave({ id: t.id, assignee: v })} />
            {projects && projects.length > 0 && <ProjectSelect value={t.projectId ?? ''} projects={projects} onChange={(v) => onSave({ id: t.id, projectId: v })} />}
          </div>
          {t.by && t.by !== 'You' && <span className="todo-by">Added by {t.by}</span>}
        </div>
      )}
    </div>
  )
}

/**
 * The week: seven day columns (today marked), ‹ › to move a week, Today to come back. To-dos sit on their day; drag
 * one to another day to move it, or from No date onto a day to give it one. A click opens it in the list.
 */
function WeekBoard({
  todos,
  today,
  who,
  project,
  onMove,
  onToggle,
  onOpen
}: {
  todos: Todo[]
  today: Date
  who: (id?: string) => string
  project: (id?: string) => string | undefined
  onMove: (id: string, due: string) => void
  onToggle: (t: Todo) => void
  onOpen: (id: string) => void
}): React.JSX.Element {
  const [offset, setOffset] = useState(0)
  const [over, setOver] = useState<string | null>(null)
  const [landed, setLanded] = useState<string | null>(null)
  const start = addDays(monday(today), offset * 7)
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i))
  const todayS = ymd(today)
  const undated = todos.filter((t) => !t.due && !t.doneAt)
  const drop = (day: string) => (e: React.DragEvent): void => {
    e.preventDefault()
    setOver(null)
    const id = e.dataTransfer.getData('text/todo')
    if (!id) return
    onMove(id, day)
    setLanded(id)
    window.setTimeout(() => setLanded(null), 500)
  }
  const card = (t: Todo): React.JSX.Element => (
    <div
      key={t.id}
      className={`todo-card ${t.doneAt ? 'done' : ''} ${landed === t.id ? 'landed' : ''}`}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/todo', t.id)
        e.dataTransfer.effectAllowed = 'move'
      }}
      title={[t.title, t.assignee ? `for ${who(t.assignee)}` : '', project(t.projectId) ?? ''].filter(Boolean).join(' · ')}
    >
      <Tick done={!!t.doneAt} onToggle={() => onToggle(t)} />
      <button className="todo-card-title" onClick={() => onOpen(t.id)}>
        {t.time && <b>{t.time} </b>}
        {t.title}
      </button>
      {t.assignee && t.assignee !== 'you' && <Who id={t.assignee} who={who} />}
    </div>
  )
  const range = `${days[0]!.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} – ${days[6]!.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`
  return (
    <div className="week">
      <div className="week-nav">
        <button className="row-btn" onClick={() => setOffset(offset - 1)} aria-label="The week before">
          ‹
        </button>
        <span className="week-range">{range}</span>
        <button className="row-btn" onClick={() => setOffset(offset + 1)} aria-label="The week after">
          ›
        </button>
        {offset !== 0 && (
          <button className="link" onClick={() => setOffset(0)}>
            Today
          </button>
        )}
      </div>
      <div className="week-days">
        {days.map((d) => {
          const s = ymd(d)
          const items = todos.filter((t) => t.due === s).sort(byWhen)
          return (
            <div
              key={s}
              className={`week-day ${s === todayS ? 'today' : ''} ${s < todayS ? 'past' : ''} ${over === s ? 'over' : ''}`}
              onDragOver={(e) => {
                e.preventDefault()
                if (over !== s) setOver(s)
              }}
              onDragLeave={() => setOver((o) => (o === s ? null : o))}
              onDrop={drop(s)}
            >
              <div className="week-day-head">
                <span>{d.toLocaleDateString('en-GB', { weekday: 'short' })}</span>
                <b>{d.getDate()}</b>
              </div>
              {items.map(card)}
            </div>
          )
        })}
      </div>
      {undated.length > 0 && (
        <div className="week-undated">
          <span className="week-undated-label">No date: drag onto a day</span>
          {undated.map(card)}
        </div>
      )}
    </div>
  )
}
